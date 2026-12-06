/**
 * High-level My Files facade: serializes uploads (raw files & cached CAD results),
 * manages sharing/user identity, and rehydrates saved records directly onto the ArcGIS Map.
 */

import esriId from "@arcgis/core/identity/IdentityManager";

import type { MyFileRecord, MyFileSaveConfig, MyFileShareScope, MyFileSubItemConfig, SessionUploadEntry } from "../types/myFiles";
import type { ParsedUploadData, UploadOptions } from "../types/upload";
import { applySavedStylesToRehydratedLayers } from "../utils/myFileStyleUtils";
import { buildCompositeCadGroupFromResults } from "./addLayerCadLayerService";
import { DEFAULT_PORTAL_URL, getCapturedPortalUser, getLastPowerAutomateToken } from "./addLayerPortalService";
import { parseUploadedFile } from "./addLayerUploadService";
import { normalizeParsedUpload, submitParsedUpload } from "./addLayerUploadSubmit";
import { directAttachmentBlobs, pendingEnterpriseSaves, upsertMyFileInMemory } from "./myFilesEndpointService";
import { downloadRemoteMyFileAttachment, featureServiceMyFilesProvider } from "./myFilesFeatureServiceProvider";
import { getActiveMyFilesUser, setActiveMyFilesUser } from "./myFilesLocalJsonProvider";
import { loadRemoteStyleAttachment, mergeStyleBundleIntoRecord } from "./myFilesStyleAttachmentService";

export const activeMyFilesProvider = featureServiceMyFilesProvider;
const parsedUploadMemoryCache = new Map<string, ParsedUploadData>();
const cadGpResultsMemoryCache = new Map<string, any>();

let cachedHumanPortalUser: string | null = null;

function rememberHumanUser(user: string): string {
    cachedHumanPortalUser = user;
    setActiveMyFilesUser(user);
    return user;
}

export function resolveCurrentMyFilesUser(): string {
    const paToken = getLastPowerAutomateToken();
    const creds = ((esriId as any).credentials as { userId?: string; token?: string }[] | undefined) || [];
    const humanCred = creds.find(c => c.userId && c.userId !== "TAS_Automation" && (!paToken || c.token !== paToken));
    if (humanCred?.userId) return rememberHumanUser(humanCred.userId);
    if (cachedHumanPortalUser) return cachedHumanPortalUser;
    const captured = getCapturedPortalUser();
    if (captured) return rememberHumanUser(captured);
    const portalCred = (esriId as any).findCredential?.(`${DEFAULT_PORTAL_URL}/sharing/rest`);
    const portalUser = portalCred?.userId as string | undefined;
    if (portalUser && portalUser !== "TAS_Automation" && (!paToken || portalCred?.token !== paToken)) return rememberHumanUser(portalUser);
    return getActiveMyFilesUser("dmolaei");
}

export { setActiveMyFilesUser };

export function base64ToFile(base64: string, fileName: string, mimeType = "application/octet-stream"): File {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], fileName, { type: mimeType });
}

export function buildMyFileRecordForSave(params: {
    recordId?: string;
    file: File;
    parsedData: ParsedUploadData;
    options: UploadOptions;
    createdLayers: any[];
    saveConfig: MyFileSaveConfig;
    ownerOverride?: string;
}): MyFileRecord {
    const { recordId, file, parsedData, options, createdLayers, saveConfig, ownerOverride } = params;
    const owner = ownerOverride?.trim() || resolveCurrentMyFilesUser();
    const now = new Date().toISOString();
    const ext = file.name.split(".").pop()?.toLowerCase() || "dat";
    const layerName = options.layerName.trim() || file.name;

    let payload: MyFileRecord["payload"];
    if (parsedData.type === "cad") {
        const gpResults = (createdLayers[0] as any)?.__cadGpResults;
        if (!gpResults) throw new Error("Missing CAD conversion output for caching.");
        const meta = (createdLayers[0] as any)?.__layerMeta || {};
        payload = { kind: "cad-cached", gpResults, symbology: meta.sym, labelConfig: meta.labelConfig };
    } else if (parsedData.type === "tabular") {
        payload = {
            kind: "raw-file",
            base64: "",
            mimeType: file.type || "text/csv",
            tabularConfig: {
                xField: options.xField, yField: options.yField, zField: options.zField,
                symbology: options.symbology, displayField: options.displayField,
                identifyTitle: options.identifyTitle, labelConfig: options.labelConfig,
            },
        };
    } else {
        const selectedItems = parsedData.data.items.filter(i => i.selected);
        const selectedSubNames = selectedItems.map(i => i.name);
        const itemConfigs: Record<string, MyFileSubItemConfig> = {};
        selectedItems.forEach(i => {
            itemConfigs[i.name] = {
                name: i.name, geometryType: i.geometryType,
                availableFields: Object.keys(i.rawGeoJson?.features?.[0]?.properties || {}).slice(0, 25),
                selectedCrs: i.selectedCrs, symbology: i.symbology, displayField: i.displayField,
                identifyTitle: i.identifyTitle, labelConfig: i.labelConfig,
            };
        });
        payload = { kind: "raw-file", base64: "", mimeType: file.type || "application/octet-stream", selectedSubNames, itemConfigs };
    }

    const record: MyFileRecord = {
        id: recordId || `mf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        fileName: file.name, fileExt: ext, fileSizeBytes: file.size, layerName,
        category: options.targetCategory.trim() || "Uploaded Files",
        categoryIcon: options.categoryIcon || "upload",
        crs: options.crs, owner, shareScope: saveConfig.shareScope, sharedWith: saveConfig.sharedWith,
        createdAt: now, updatedAt: now, payload,
    };

    if (parsedData.type === "cad") {
        const gpResults = (createdLayers[0] as any)?.__cadGpResults;
        if (gpResults) cadGpResultsMemoryCache.set(record.id, { gpResults, symbology: (createdLayers[0] as any)?.__layerMeta?.sym });
    } else {
        parsedUploadMemoryCache.set(record.id, parsedData);
        directAttachmentBlobs.set(record.id, file);
    }
    upsertMyFileInMemory(record);
    return record;
}

export async function persistPreparedMyFileRecord(record: MyFileRecord): Promise<void> {
    const task = activeMyFilesProvider.saveRecord(record).finally(() => {
        if (pendingEnterpriseSaves.get(record.id) === task) pendingEnterpriseSaves.delete(record.id);
    });
    pendingEnterpriseSaves.set(record.id, task);
    await task;
}

export async function saveUploadToMyFiles(params: {
    recordId?: string;
    file: File;
    parsedData: ParsedUploadData;
    options: UploadOptions;
    createdLayers: any[];
    saveConfig: MyFileSaveConfig;
    ownerOverride?: string;
}): Promise<MyFileRecord> {
    const record = buildMyFileRecordForSave(params);
    await persistPreparedMyFileRecord(record);
    return record;
}

export async function rehydrateSessionUploadToLayers(entry: SessionUploadEntry, onlySubNames?: string[]) {
    if (entry.parsedData.type === "cad") {
        const gpResults = (entry.createdLayers[0] as any)?.__cadGpResults;
        if (gpResults) return { layers: buildCompositeCadGroupFromResults(gpResults, entry.fileName, entry.layerName, entry.options.crs), category: entry.category, categoryIcon: entry.categoryIcon };
    }
    const targetData: ParsedUploadData = entry.parsedData.type === "shapefile" && onlySubNames?.length
        ? { type: "shapefile", data: { ...entry.parsedData.data, items: entry.parsedData.data.items.map(it => ({ ...it, selected: onlySubNames.includes(it.name) })) } }
        : entry.parsedData;
    return { layers: await submitParsedUpload(targetData, entry.options), category: entry.category, categoryIcon: entry.categoryIcon };
}

async function buildLayersFromRawFile(
    file: File | null,
    record: MyFileRecord,
    cfg: { selectedSubNames?: string[]; itemConfigs?: Record<string, MyFileSubItemConfig>; tabularConfig?: MyFileRecord["payload"] extends infer _ ? any : never },
    onlySubNames?: string[]
): Promise<{ layers: any[]; category: string; categoryIcon: string }> {
    let parsed = parsedUploadMemoryCache.get(record.id);
    if (!parsed) {
        if (!file) throw new Error("Missing file payload for layer hydration.");
        parsed = normalizeParsedUpload(await parseUploadedFile(file));
        parsedUploadMemoryCache.set(record.id, parsed);
    }
    const tab = cfg.tabularConfig;
    const itemCfgMap = cfg.itemConfigs || {};
    const activeSubNames = onlySubNames && onlySubNames.length > 0 ? onlySubNames : cfg.selectedSubNames;
    const selectedSet = activeSubNames ? new Set(activeSubNames) : null;

    const hydrated: ParsedUploadData = parsed.type === "shapefile"
        ? {
              type: "shapefile",
              data: {
                  ...parsed.data,
                  items: parsed.data.items.map(it => {
                      const c = itemCfgMap[it.name];
                      return {
                          ...it,
                          selected: selectedSet ? selectedSet.has(it.name) : it.selected,
                          ...(c ? { selectedCrs: c.selectedCrs ?? it.selectedCrs, symbology: c.symbology ?? it.symbology, displayField: c.displayField ?? it.displayField, identifyTitle: c.identifyTitle ?? it.identifyTitle, labelConfig: c.labelConfig ?? it.labelConfig } : {}),
                      };
                  }),
              },
          }
        : parsed;

    const options: UploadOptions = {
        layerName: record.layerName,
        targetCategory: record.category || "Uploaded Files",
        categoryIcon: record.categoryIcon || "upload",
        crs: record.crs,
        ...(tab || {}),
    };
    const layers = await submitParsedUpload(hydrated, options);
    const totalSubCount = cfg.selectedSubNames?.length || Object.keys(itemCfgMap).length;
    if (layers.length === 1 && totalSubCount <= 1 && !record.fileName.toLowerCase().includes(".gdb") && record.layerName) {
        layers[0].title = record.layerName;
    }
    applySavedStylesToRehydratedLayers(layers, record);
    return { layers, category: record.category || "Uploaded Files", categoryIcon: record.categoryIcon || "upload" };
}

function buildCadRehydrateResult(gpResults: any, record: MyFileRecord, symOverride?: any) {
    const layers = buildCompositeCadGroupFromResults(gpResults, record.fileName, record.layerName || record.fileName, record.crs);
    if (layers[0] && symOverride) {
        layers[0].opacity = Math.max(0, Math.min(1, 1 - symOverride.transparency / 100));
        (layers[0] as any).__layerMeta.sym = symOverride;
    }
    applySavedStylesToRehydratedLayers(layers, record);
    return { layers, category: record.category || "Uploaded Files", categoryIcon: record.categoryIcon || "upload" };
}

export async function rehydrateMyFileToLayers(
    record: MyFileRecord,
    onlySubNames?: string[]
): Promise<{ layers: any[]; category: string; categoryIcon: string }> {
    if (parsedUploadMemoryCache.has(record.id) && record.payload.kind !== "cad-cached") {
        const eff = record.payload.kind === "remote-attachment" ? mergeStyleBundleIntoRecord(record, await loadRemoteStyleAttachment(record.payload.objectId)) : record;
        if (eff.payload.kind !== "cad-cached") return buildLayersFromRawFile(null, eff, eff.payload, onlySubNames);
    }
    if (cadGpResultsMemoryCache.has(record.id)) {
        const cached = cadGpResultsMemoryCache.get(record.id)!;
        const eff = record.payload.kind === "remote-attachment" ? mergeStyleBundleIntoRecord(record, await loadRemoteStyleAttachment(record.payload.objectId)) : record;
        return buildCadRehydrateResult(cached.gpResults, eff, (eff.payload.kind !== "raw-file" ? eff.payload.symbology : undefined) || cached.symbology);
    }
    if (record.payload.kind === "remote-attachment") {
        const { blob, styleBundle } = await downloadRemoteMyFileAttachment(record.payload.objectId);
        const eff = mergeStyleBundleIntoRecord(record, styleBundle);
        const remotePayload = eff.payload.kind === "remote-attachment" ? eff.payload : record.payload;
        if (remotePayload.subKind === "cad-cached") {
            const parsed = JSON.parse(await blob.text());
            cadGpResultsMemoryCache.set(eff.id, parsed);
            return buildCadRehydrateResult(parsed.gpResults, eff, remotePayload.symbology || parsed.symbology);
        }
        const file = new File([blob], eff.fileName, { type: blob.type || "application/octet-stream" });
        return buildLayersFromRawFile(file, eff, remotePayload, onlySubNames);
    }
    if (record.payload.kind === "cad-cached") return buildCadRehydrateResult(record.payload.gpResults, record, record.payload.symbology);
    const file = base64ToFile(record.payload.base64, record.fileName, record.payload.mimeType);
    return buildLayersFromRawFile(file, record, record.payload, onlySubNames);
}

export async function updateMyFileSharing(recordId: string, shareScope: MyFileShareScope, sharedWith: string[]): Promise<MyFileRecord | null> {
    return activeMyFilesProvider.updateSharing(recordId, shareScope, sharedWith);
}
