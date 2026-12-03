/**
 * Endpoint resolution & in-memory cache state for the My Files Hosted Feature Service.
 * Supports configuring the target FeatureServer via REST URL, Portal Item ID, or GIS Server domain.
 */

import addLayerConfigJson from "../config/addLayerConfig.json";
import type { AddLayerRawConfig } from "../types/addLayer";
import type { MyFileRecord } from "../types/myFiles";
import { registerCacheClearer, writeLocalMyFilesCache } from "../utils/addLayerLocalCache";
import { getActivePortalUrl, getActiveServerUrl, getPowerAutomateToken } from "./addLayerPortalService";

const rawCfg = addLayerConfigJson as AddLayerRawConfig;
export const DEFAULT_MY_FILES_SERVICE_URL =
    rawCfg.myFilesServiceUrl || rawCfg.my_files_service_url
    || "https://gis-prod.cimic.com.au/server/rest/services/Hosted/ETSA_FILE_2026112110_AddLayer/FeatureServer/0";
export const DEFAULT_MY_FILES_ITEM_ID =
    rawCfg.myFilesItemId || rawCfg.my_files_item_id || "e0f903ca702247eb818c3da7d2948be9";

let configuredServiceUrl = DEFAULT_MY_FILES_SERVICE_URL;
let configuredItemId = DEFAULT_MY_FILES_ITEM_ID;
let resolvedTableUrlCache = "";
const resolvedItemUrls = new Map<string, string>();

export const memoryRecordsByUser = new Map<string, MyFileRecord[]>();
export const memoryAttachmentBlobs = new Map<number, Blob>();
export const memoryObjectIdByRecordId = new Map<string, number>();
export const directAttachmentBlobs = new Map<string, Blob>();
export const pendingEnterpriseSaves = new Map<string, Promise<void>>();

registerCacheClearer(() => {
    memoryRecordsByUser.clear();
});

export function extractPortalItemId(input?: string): string {
    const raw = (input || "").trim();
    if (!raw) return "";
    const match = raw.match(/[?&]id=([a-f0-9]{32})/i) || raw.match(/^([a-f0-9]{32})$/i);
    return match ? match[1] : "";
}

function normalizeFeatureLayerUrl(url: string, serverOrigin?: string): string {
    let clean = url.trim().replace(/\/+$/, "");
    if (!/^https?:\/\//i.test(clean) && serverOrigin) clean = `${serverOrigin}/${clean.replace(/^\/+/, "")}`;
    if (/\/FeatureServer$/i.test(clean)) clean = `${clean}/0`;
    return clean;
}

export function configureMyFilesService(params: { serviceUrl?: string; itemId?: string }): boolean {
    const rawService = (params.serviceUrl || "").trim();
    const itemFromService = extractPortalItemId(rawService);
    const nextItemId = extractPortalItemId(params.itemId) || itemFromService || (params.itemId || "").trim() || DEFAULT_MY_FILES_ITEM_ID;
    const nextServiceUrl = (!itemFromService && rawService) ? rawService : (rawService ? "" : DEFAULT_MY_FILES_SERVICE_URL);
    const changed = nextServiceUrl !== configuredServiceUrl || nextItemId !== configuredItemId;
    if (changed) {
        configuredServiceUrl = nextServiceUrl;
        configuredItemId = nextItemId;
        resolvedTableUrlCache = "";
        memoryRecordsByUser.clear();
    }
    return changed;
}

export async function resolveMyFilesTableUrl(): Promise<string> {
    if (resolvedTableUrlCache) return resolvedTableUrlCache;
    const serverOrigin = getActiveServerUrl();
    const portalUrl = getActivePortalUrl();
    const isCustomItemId = Boolean(configuredItemId && configuredItemId !== DEFAULT_MY_FILES_ITEM_ID);
    const isDirectRestUrl = Boolean(configuredServiceUrl && /\/FeatureServer(\/\d+)?$/i.test(configuredServiceUrl));

    if (isDirectRestUrl && (!isCustomItemId || configuredServiceUrl !== DEFAULT_MY_FILES_SERVICE_URL)) {
        let finalUrl = normalizeFeatureLayerUrl(configuredServiceUrl, serverOrigin);
        if (configuredServiceUrl === DEFAULT_MY_FILES_SERVICE_URL && serverOrigin) {
            try { finalUrl = finalUrl.replace(new URL(finalUrl).origin, serverOrigin); } catch { /* keep */ }
        }
        resolvedTableUrlCache = finalUrl;
        return finalUrl;
    }

    if (configuredItemId) {
        const cacheKey = `${portalUrl}::${configuredItemId}`;
        if (resolvedItemUrls.has(cacheKey)) {
            resolvedTableUrlCache = resolvedItemUrls.get(cacheKey)!;
            return resolvedTableUrlCache;
        }
        try {
            const token = await getPowerAutomateToken();
            const res = await fetch(`${portalUrl}/sharing/rest/content/items/${configuredItemId}?f=json${token ? `&token=${encodeURIComponent(token)}` : ""}`);
            const json = (await res.json()) as { url?: string };
            if (json?.url) {
                const resolved = normalizeFeatureLayerUrl(json.url, serverOrigin);
                resolvedItemUrls.set(cacheKey, resolved);
                resolvedTableUrlCache = resolved;
                return resolved;
            }
        } catch { /* fallback to default service URL */ }
    }

    resolvedTableUrlCache = normalizeFeatureLayerUrl(configuredServiceUrl || DEFAULT_MY_FILES_SERVICE_URL, serverOrigin);
    return resolvedTableUrlCache;
}

export function upsertMyFileInMemory(record: MyFileRecord): void {
    for (const [userKey, list] of memoryRecordsByUser.entries()) {
        const idx = list.findIndex(r => r.id === record.id);
        const next = idx >= 0 ? list.map((r, i) => (i === idx ? record : r)) : [record, ...list];
        memoryRecordsByUser.set(userKey, next);
        writeLocalMyFilesCache(userKey, next);
    }
}

export function removeMyFileFromMemory(recordId: string): void {
    for (const [userKey, list] of memoryRecordsByUser.entries()) {
        const next = list.filter(r => r.id !== recordId);
        memoryRecordsByUser.set(userKey, next);
        writeLocalMyFilesCache(userKey, next);
    }
}
