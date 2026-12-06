/**
 * Stores and loads oversized My Files style JSON (> 3900 chars, e.g. UniqueValueRenderer
 * with many CAD classes) as a dedicated `__myfiles_styles__.json` attachment on the same
 * ArcGIS Hosted Feature Service record so `settings_json` never exceeds VARCHAR(4000).
 */

import type { MyFileRecord, SavedLayerStyle } from "../types/myFiles";
import { getPowerAutomateToken } from "./addLayerPortalService";
import { resolveMyFilesTableUrl } from "./myFilesEndpointService";

export const STYLE_ATTACHMENT_NAME = "__myfiles_styles__.json";

export interface StoredStyleBundle {
    savedStyle?: SavedLayerStyle;
    subStyles?: Record<string, SavedLayerStyle>;
}

const memoryStyleBundleByOid = new Map<number, StoredStyleBundle | null>();

export function clearMemoryStyleAttachment(objectId: number): void {
    memoryStyleBundleByOid.delete(objectId);
}

export function extractStyleBundle(record: MyFileRecord): StoredStyleBundle | null {
    const bundle: StoredStyleBundle = {};
    if (record.payload.savedStyle) bundle.savedStyle = record.payload.savedStyle;
    if (record.payload.kind !== "cad-cached" && record.payload.itemConfigs) {
        const subStyles: Record<string, SavedLayerStyle> = {};
        for (const [k, cfg] of Object.entries(record.payload.itemConfigs)) {
            if (cfg?.savedStyle) subStyles[k] = cfg.savedStyle;
        }
        if (Object.keys(subStyles).length > 0) bundle.subStyles = subStyles;
    }
    return bundle.savedStyle || bundle.subStyles ? bundle : null;
}

export function mergeStyleBundleIntoRecord(record: MyFileRecord, bundle: StoredStyleBundle | null): MyFileRecord {
    if (!bundle) return record;
    if (record.payload.kind === "cad-cached") {
        return { ...record, payload: { ...record.payload, savedStyle: record.payload.savedStyle ?? bundle.savedStyle } };
    }
    const nextConfigs = { ...(record.payload.itemConfigs || {}) };
    if (bundle.subStyles) {
        for (const [k, style] of Object.entries(bundle.subStyles)) {
            nextConfigs[k] = { ...(nextConfigs[k] || { name: k }), savedStyle: nextConfigs[k]?.savedStyle ?? style };
        }
    }
    return {
        ...record,
        payload: {
            ...record.payload,
            savedStyle: record.payload.savedStyle ?? bundle.savedStyle,
            itemConfigs: Object.keys(nextConfigs).length > 0 ? nextConfigs : record.payload.itemConfigs,
        },
    };
}

export function extractSettingsJson(record: MyFileRecord): { settingsJson: string; overflowStyles: StoredStyleBundle | null } {
    const { payload } = record;
    const keepAttachmentFlag = payload.kind === "remote-attachment" && payload.styleAttachment ? { styleAttachment: true } : {};
    const perms = { ...(record.allowReshare ? { allowReshare: true } : {}), ...(record.allowDelete ? { allowDelete: true } : {}), ...keepAttachmentFlag };
    const obj = payload.kind === "cad-cached"
        ? { symbology: payload.symbology, savedStyle: payload.savedStyle, labelConfig: payload.labelConfig, ...perms }
        : payload.kind === "raw-file"
          ? { selectedSubNames: payload.selectedSubNames, itemConfigs: payload.itemConfigs, tabularConfig: payload.tabularConfig, savedStyle: payload.savedStyle, ...perms }
          : { selectedSubNames: payload.selectedSubNames, itemConfigs: payload.itemConfigs, tabularConfig: payload.tabularConfig, symbology: payload.symbology, savedStyle: payload.savedStyle, labelConfig: payload.labelConfig, ...perms };
    const text = JSON.stringify(obj);
    if (text.length <= 3900) return { settingsJson: text, overflowStyles: null };
    const overflowStyles = extractStyleBundle(record);
    const styleFlag = overflowStyles ? { styleAttachment: true } : {};
    if ("selectedSubNames" in obj && obj.selectedSubNames) {
        const slim = (withStyle: boolean) => {
            const out: Record<string, any> = {};
            for (const name of obj.selectedSubNames!) {
                const c = obj.itemConfigs?.[name];
                if (c) out[name] = { name: c.name, displayName: c.displayName, geometryType: c.geometryType, selectedCrs: c.selectedCrs, symbology: c.symbology, ...(withStyle ? { savedStyle: c.savedStyle } : {}), shareScope: c.shareScope, sharedWith: c.sharedWith, allowReshare: c.allowReshare, allowDelete: c.allowDelete };
            }
            return out;
        };
        const slimWithStyle = JSON.stringify({ selectedSubNames: obj.selectedSubNames, itemConfigs: slim(true), savedStyle: payload.savedStyle, ...perms });
        if (slimWithStyle.length <= 3900) return { settingsJson: slimWithStyle, overflowStyles: null };
        const slimNoStyle = JSON.stringify({ selectedSubNames: obj.selectedSubNames, itemConfigs: slim(false), ...styleFlag, ...perms });
        if (slimNoStyle.length <= 3900) return { settingsJson: slimNoStyle, overflowStyles };
        const minimal = JSON.stringify({ selectedSubNames: obj.selectedSubNames, ...styleFlag, ...perms });
        return { settingsJson: minimal.length <= 3900 ? minimal : JSON.stringify({ ...styleFlag, ...perms }), overflowStyles };
    }
    const single = JSON.stringify({ savedStyle: payload.savedStyle, ...perms });
    if (single.length <= 3900) return { settingsJson: single, overflowStyles: null };
    return { settingsJson: JSON.stringify({ ...styleFlag, ...perms }), overflowStyles };
}

export async function saveRemoteStyleAttachment(objectId: number, bundle: StoredStyleBundle): Promise<void> {
    const tableUrl = await resolveMyFilesTableUrl();
    const token = await getPowerAutomateToken();
    const infoRes = await fetch(`${tableUrl}/${objectId}/attachments?f=json&token=${encodeURIComponent(token)}`);
    if (infoRes.ok) {
        const info = (await infoRes.json()) as { attachmentInfos?: { id: number; name?: string }[] };
        const oldIds = (info.attachmentInfos || []).filter(a => a.name === STYLE_ATTACHMENT_NAME).map(a => a.id);
        if (oldIds.length > 0) {
            const delParams = new URLSearchParams({ f: "json", token, attachmentIds: oldIds.join(",") });
            await fetch(`${tableUrl}/${objectId}/deleteAttachments`, { method: "POST", body: delParams });
        }
    }
    const form = new FormData();
    form.append("f", "json");
    form.append("token", token);
    form.append("attachment", new Blob([JSON.stringify(bundle)], { type: "application/json" }), STYLE_ATTACHMENT_NAME);
    const addRes = await fetch(`${tableUrl}/${objectId}/addAttachment`, { method: "POST", body: form });
    if (!addRes.ok) throw new Error(`Failed to save layer style attachment (HTTP ${addRes.status}).`);
    const json = (await addRes.json()) as { addAttachmentResult?: { success: boolean; error?: { description?: string } } };
    if (json.addAttachmentResult && !json.addAttachmentResult.success) {
        throw new Error(json.addAttachmentResult.error?.description || "Failed to save layer style attachment.");
    }
    memoryStyleBundleByOid.set(objectId, bundle);
}

export function getCachedStyleAttachment(objectId: number): { hit: boolean; bundle: StoredStyleBundle | null } {
    return memoryStyleBundleByOid.has(objectId)
        ? { hit: true, bundle: memoryStyleBundleByOid.get(objectId) ?? null }
        : { hit: false, bundle: null };
}

export async function fetchStyleAttachmentById(
    objectId: number,
    attId: number | undefined,
    tableUrl: string,
    token: string
): Promise<StoredStyleBundle | null> {
    if (memoryStyleBundleByOid.has(objectId)) return memoryStyleBundleByOid.get(objectId) ?? null;
    if (attId === undefined) {
        memoryStyleBundleByOid.set(objectId, null);
        return null;
    }
    const fileRes = await fetch(`${tableUrl}/${objectId}/attachments/${attId}?token=${encodeURIComponent(token)}`);
    if (!fileRes.ok) return null;
    const bundle = (await fileRes.json()) as StoredStyleBundle;
    memoryStyleBundleByOid.set(objectId, bundle);
    return bundle;
}

export async function loadRemoteStyleAttachment(objectId: number): Promise<StoredStyleBundle | null> {
    if (memoryStyleBundleByOid.has(objectId)) return memoryStyleBundleByOid.get(objectId) ?? null;
    const tableUrl = await resolveMyFilesTableUrl();
    const token = await getPowerAutomateToken();
    const infoRes = await fetch(`${tableUrl}/${objectId}/attachments?f=json&token=${encodeURIComponent(token)}`);
    if (!infoRes.ok) return null;
    const info = (await infoRes.json()) as { attachmentInfos?: { id: number; name?: string }[] };
    const att = (info.attachmentInfos || []).find(a => a.name === STYLE_ATTACHMENT_NAME);
    return fetchStyleAttachmentById(objectId, att?.id, tableUrl, token);
}
