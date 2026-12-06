/**
 * ArcGIS Enterprise Hosted Feature Service storage provider for My Files.
 * Configurable via FeatureServer URL, Portal Item ID, and GIS Server/Portal URL across projects.
 */

import type { MyFileRecord, MyFileShareScope, MyFilesStorageProvider } from "../types/myFiles";
import type { SupportedCrs } from "../types/upload";
import { readLocalMyFilesCache, writeLocalMyFilesCache } from "../utils/addLayerLocalCache";
import { getPowerAutomateToken } from "./addLayerPortalService";
import {
    configureMyFilesService, DEFAULT_MY_FILES_ITEM_ID, DEFAULT_MY_FILES_SERVICE_URL, directAttachmentBlobs,
    extractPortalItemId, memoryAttachmentBlobs, memoryObjectIdByRecordId, memoryRecordsByUser,
    pendingEnterpriseSaves, removeMyFileFromMemory, resolveMyFilesTableUrl, upsertMyFileInMemory,
} from "./myFilesEndpointService";
import { localJsonMyFilesProvider, readLibraryDocument } from "./myFilesLocalJsonProvider";
import {
    clearMemoryStyleAttachment, extractSettingsJson, fetchStyleAttachmentById, getCachedStyleAttachment,
    saveRemoteStyleAttachment, STYLE_ATTACHMENT_NAME, type StoredStyleBundle,
} from "./myFilesStyleAttachmentService";

export {
    configureMyFilesService,
    DEFAULT_MY_FILES_ITEM_ID,
    DEFAULT_MY_FILES_SERVICE_URL,
    extractPortalItemId,
    removeMyFileFromMemory,
    upsertMyFileInMemory,
};

const MIGRATED_STORAGE_KEY = "etsa_addlayer_myfiles_migrated_v1";
let migrationCompleted = typeof window !== "undefined" && window.localStorage?.getItem(MIGRATED_STORAGE_KEY) === "1";

function escSql(val: string): string { return val.replace(/'/g, "''"); }
function encodeSharedWith(users: string[]): string {
    const clean = users.map(u => u.trim()).filter(Boolean);
    return clean.length > 0 ? `|${clean.join("|")}|` : "";
}
function decodeSharedWith(raw?: string | null): string[] {
    return raw ? raw.split(/[|,;]+/).map(s => s.trim()).filter(Boolean) : [];
}

async function fetchJsonWithToken<T>(run: (token: string, tableUrl: string) => Promise<Response>): Promise<T> {
    const tableUrl = await resolveMyFilesTableUrl();
    let token = await getPowerAutomateToken();
    let res = await run(token, tableUrl);
    if (res.status === 498 || res.status === 499) { token = await getPowerAutomateToken(true); res = await run(token, tableUrl); }
    if (!res.ok) throw new Error(`ArcGIS Feature Service HTTP ${res.status}`);
    let json = (await res.json()) as T & { error?: { code?: number; message?: string } };
    if (json?.error?.code === 498 || json?.error?.code === 499) {
        token = await getPowerAutomateToken(true);
        const retry = await run(token, tableUrl);
        if (!retry.ok) throw new Error(`ArcGIS Feature Service HTTP ${retry.status}`);
        json = (await retry.json()) as T & { error?: { code?: number; message?: string } };
    }
    if (json?.error) throw new Error(json.error.message || "ArcGIS Feature Service error.");
    return json;
}

function featureToRecord(feat: { attributes?: Record<string, any> }): MyFileRecord {
    const a = feat.attributes || {};
    let cfg: Record<string, any> = {};
    try { if (a.settings_json) cfg = JSON.parse(a.settings_json); } catch { /* ignore */ }
    const oid = Number(a.objectid);
    const id = String(a.file_record_id || `oid_${oid}`);
    if (!Number.isNaN(oid)) memoryObjectIdByRecordId.set(id, oid);
    return {
        id, fileName: String(a.file_name || "file"), fileExt: String(a.file_ext || "dat"),
        fileSizeBytes: Number(a.file_size_bytes || 0), layerName: String(a.layer_name || a.file_name || "Layer"),
        category: String(a.category || "Uploaded Files"), categoryIcon: String(a.category_icon || "upload"),
        crs: (a.crs_code || "EPSG:28355") as SupportedCrs, owner: String(a.owner_user || ""),
        shareScope: (a.share_scope || "private") as MyFileShareScope, sharedWith: decodeSharedWith(a.shared_with),
        allowReshare: Boolean(cfg.allowReshare), allowDelete: Boolean(cfg.allowDelete),
        createdAt: String(a.created_at || new Date().toISOString()), updatedAt: String(a.updated_at || new Date().toISOString()),
        payload: {
            kind: "remote-attachment", objectId: oid, subKind: a.payload_kind === "cad-cached" ? "cad-cached" : "raw-file",
            selectedSubNames: cfg.selectedSubNames, itemConfigs: cfg.itemConfigs,
            tabularConfig: cfg.tabularConfig, symbology: cfg.symbology, savedStyle: cfg.savedStyle, styleAttachment: Boolean(cfg.styleAttachment), labelConfig: cfg.labelConfig,
        },
    };
}

function buildAttachmentBlob(record: MyFileRecord): { blob: Blob; attachmentName: string } {
    const direct = directAttachmentBlobs.get(record.id);
    if (direct) return { blob: direct, attachmentName: record.fileName };
    if (record.payload.kind === "cad-cached") {
        const json = JSON.stringify({ gpResults: record.payload.gpResults, symbology: record.payload.symbology, labelConfig: record.payload.labelConfig });
        return { blob: new Blob([json], { type: "application/json" }), attachmentName: `${record.fileName}.cadcache.json` };
    }
    if (record.payload.kind === "raw-file" && record.payload.base64) {
        const bin = atob(record.payload.base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return { blob: new Blob([bytes], { type: record.payload.mimeType || "application/octet-stream" }), attachmentName: record.fileName };
    }
    throw new Error("Cannot upload deferred remote attachment without binary payload.");
}

async function findObjectIdByRecordId(recordId: string): Promise<number | null> {
    const cached = memoryObjectIdByRecordId.get(recordId);
    if (typeof cached === "number") return cached;
    const res = await fetchJsonWithToken<{ features?: { attributes?: { objectid?: number } }[] }>((token, tableUrl) => {
        const params = new URLSearchParams({ f: "json", token, where: `file_record_id = '${escSql(recordId)}'`, outFields: "objectid", returnGeometry: "false" });
        return fetch(`${tableUrl}/query?${params.toString()}`);
    });
    const oid = res.features?.[0]?.attributes?.objectid;
    if (typeof oid === "number") { memoryObjectIdByRecordId.set(recordId, oid); return oid; }
    return null;
}

export async function downloadRemoteMyFileAttachment(objectId: number): Promise<{ blob: Blob; styleBundle: StoredStyleBundle | null }> {
    const cachedBlob = memoryAttachmentBlobs.get(objectId);
    const cachedStyle = getCachedStyleAttachment(objectId);
    if (cachedBlob && cachedStyle.hit) return { blob: cachedBlob, styleBundle: cachedStyle.bundle };
    const tableUrl = await resolveMyFilesTableUrl();
    const infoRes = await fetchJsonWithToken<{ attachmentInfos?: { id: number; name?: string }[] }>((token, url) =>
        fetch(`${url}/${objectId}/attachments?f=json&token=${encodeURIComponent(token)}`)
    );
    const infos = infoRes.attachmentInfos || [];
    const attId = infos.find(a => a.name !== STYLE_ATTACHMENT_NAME)?.id;
    const styleAttId = infos.find(a => a.name === STYLE_ATTACHMENT_NAME)?.id;
    if (!cachedBlob && attId === undefined) throw new Error(`Missing stored file attachment for record ${objectId}.`);
    const token = await getPowerAutomateToken();
    const blobPromise = cachedBlob
        ? Promise.resolve(cachedBlob)
        : fetch(`${tableUrl}/${objectId}/attachments/${attId}?token=${encodeURIComponent(token)}`).then(async res => {
              if (!res.ok) throw new Error(`Failed to download saved file (HTTP ${res.status}).`);
              const b = await res.blob();
              memoryAttachmentBlobs.set(objectId, b);
              return b;
          });
    const stylePromise = cachedStyle.hit
        ? Promise.resolve(cachedStyle.bundle)
        : fetchStyleAttachmentById(objectId, styleAttId, tableUrl, token);
    const [blob, styleBundle] = await Promise.all([blobPromise, stylePromise]);
    return { blob, styleBundle };
}

export const featureServiceMyFilesProvider: MyFilesStorageProvider = {
    async listAccessibleRecords(currentUser: string, forceRefresh = false): Promise<MyFileRecord[]> {
        const me = escSql(currentUser.trim().toLowerCase());
        if (!forceRefresh) {
            const cached = memoryRecordsByUser.get(me);
            if (cached) return cached;
            const localHit = readLocalMyFilesCache(me);
            if (localHit) { memoryRecordsByUser.set(me, localHit); return localHit; }
        }
        if (!migrationCompleted) {
            migrationCompleted = true;
            try {
                const localDoc = await readLibraryDocument();
                for (const rec of localDoc.records) {
                    if (rec.payload.kind !== "remote-attachment" && (await findObjectIdByRecordId(rec.id)) === null) {
                        await featureServiceMyFilesProvider.saveRecord(rec);
                    }
                    await localJsonMyFilesProvider.deleteRecord(rec.id);
                }
                window.localStorage?.setItem(MIGRATED_STORAGE_KEY, "1");
            } catch { /* ignore */ }
        }
        const where = `LOWER(owner_user) = '${me}' OR share_scope = 'project' OR LOWER(shared_with) LIKE '%|${me}|%'`;
        const data = await fetchJsonWithToken<{ features?: { attributes?: Record<string, any> }[] }>((token, tableUrl) => {
            const params = new URLSearchParams({ f: "json", token, where, outFields: "*", orderByFields: "updated_at DESC", returnGeometry: "false" });
            return fetch(`${tableUrl}/query?${params.toString()}`);
        });
        const list = (data.features || []).map(featureToRecord);
        memoryRecordsByUser.set(me, list);
        writeLocalMyFilesCache(me, list);
        return list;
    },

    async saveRecord(record: MyFileRecord): Promise<void> {
        upsertMyFileInMemory(record);
        const inflight = pendingEnterpriseSaves.get(record.id);
        if (inflight) await inflight.catch(() => {});
        const { settingsJson, overflowStyles } = extractSettingsJson(record);
        const existingOid = record.payload.kind === "remote-attachment"
            ? record.payload.objectId
            : memoryObjectIdByRecordId.get(record.id) ?? (record.id.startsWith("mf_") ? null : await findObjectIdByRecordId(record.id));
        if (typeof existingOid === "number") {
            if (overflowStyles) await saveRemoteStyleAttachment(existingOid, overflowStyles);
            const updRes = await fetchJsonWithToken<{ updateResults?: { success: boolean; error?: { description?: string } }[] }>((token, tableUrl) => {
                const params = new URLSearchParams({
                    f: "json", token,
                    features: JSON.stringify([{ attributes: { objectid: existingOid, layer_name: record.layerName, category: record.category, category_icon: record.categoryIcon, share_scope: record.shareScope, shared_with: encodeSharedWith(record.sharedWith), settings_json: settingsJson, updated_at: record.updatedAt } }]),
                });
                return fetch(`${tableUrl}/updateFeatures`, { method: "POST", body: params });
            });
            const updFirst = updRes.updateResults?.[0];
            if (updFirst && !updFirst.success) throw new Error(updFirst.error?.description || "Failed to update My Files record in Feature Service.");
            return;
        }
        const attrs = {
            file_record_id: record.id, file_name: record.fileName, file_ext: record.fileExt, file_size_bytes: record.fileSizeBytes,
            layer_name: record.layerName, category: record.category, category_icon: record.categoryIcon, crs_code: record.crs,
            owner_user: record.owner, share_scope: record.shareScope, shared_with: encodeSharedWith(record.sharedWith),
            payload_kind: record.payload.kind, settings_json: settingsJson, created_at: record.createdAt, updated_at: record.updatedAt,
        };
        const addRes = await fetchJsonWithToken<{ addResults?: { success: boolean; objectId?: number; error?: { description?: string } }[] }>((token, tableUrl) => {
            const params = new URLSearchParams({ f: "json", token, features: JSON.stringify([{ attributes: attrs }]) });
            return fetch(`${tableUrl}/addFeatures`, { method: "POST", body: params });
        });
        const first = addRes.addResults?.[0];
        if (!first?.success || typeof first.objectId !== "number") throw new Error(first?.error?.description || "Failed to save file metadata to Feature Service.");
        memoryObjectIdByRecordId.set(record.id, first.objectId);
        const { blob, attachmentName } = buildAttachmentBlob(record);
        memoryAttachmentBlobs.set(first.objectId, blob);
        directAttachmentBlobs.delete(record.id);
        await fetchJsonWithToken((token, tableUrl) => {
            const form = new FormData();
            form.append("f", "json"); form.append("token", token); form.append("attachment", blob, attachmentName);
            return fetch(`${tableUrl}/${first.objectId}/addAttachment`, { method: "POST", body: form });
        });
        if (overflowStyles) await saveRemoteStyleAttachment(first.objectId, overflowStyles);
    },

    async updateSharing(recordId: string, shareScope: MyFileShareScope, sharedWith: string[]): Promise<MyFileRecord | null> {
        const inflight = pendingEnterpriseSaves.get(recordId);
        if (inflight) await inflight.catch(() => {});
        const oid = await findObjectIdByRecordId(recordId);
        if (oid === null) return null;
        await fetchJsonWithToken((token, tableUrl) => {
            const params = new URLSearchParams({
                f: "json", token,
                features: JSON.stringify([{ attributes: { objectid: oid, share_scope: shareScope, shared_with: encodeSharedWith(sharedWith), updated_at: new Date().toISOString() } }]),
            });
            return fetch(`${tableUrl}/updateFeatures`, { method: "POST", body: params });
        });
        return null;
    },

    async deleteRecord(recordId: string): Promise<void> {
        removeMyFileFromMemory(recordId);
        const inflight = pendingEnterpriseSaves.get(recordId);
        if (inflight) await inflight.catch(() => {});
        const oid = await findObjectIdByRecordId(recordId);
        if (oid === null) return;
        memoryObjectIdByRecordId.delete(recordId);
        memoryAttachmentBlobs.delete(oid);
        clearMemoryStyleAttachment(oid);
        await fetchJsonWithToken((token, tableUrl) => {
            const params = new URLSearchParams({ f: "json", token, objectIds: String(oid) });
            return fetch(`${tableUrl}/deleteFeatures`, { method: "POST", body: params });
        });
    },
};
