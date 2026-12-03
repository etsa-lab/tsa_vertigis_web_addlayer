/**
 * Session-scoped local browser cache for AddLayer catalog & My Files metadata.
 * Persists across tab switches / widget re-renders while inside GIS, and clears
 * automatically on GIS exit (pagehide/beforeunload), hard refresh (reload), or Exit click.
 */

import type { MainGroupNode } from "../types/addLayer";
import type { MyFileRecord } from "../types/myFiles";

const LOCAL_CATALOG_PREFIX = "etsa_addlayer_local_catalog_v1::";
const LOCAL_MYFILES_PREFIX = "etsa_addlayer_local_myfiles_v1::";
const SESSION_CATALOG_PREFIX = "etsa_addlayer_catalog_v1_";

type CacheClearer = () => void;
const memoryClearers = new Set<CacheClearer>();

export function registerCacheClearer(fn: CacheClearer): void {
    memoryClearers.add(fn);
}

function removeKeysByPrefixes(storage: Storage | undefined, prefixes: string[]): void {
    if (!storage) return;
    try {
        for (let i = storage.length - 1; i >= 0; i--) {
            const key = storage.key(i);
            if (key && prefixes.some(p => key.startsWith(p))) {
                storage.removeItem(key);
            }
        }
    } catch {
        /* Ignore storage access restrictions */
    }
}

export function clearAddLayerStorageKeys(): void {
    if (typeof window === "undefined") return;
    removeKeysByPrefixes(window.localStorage, [LOCAL_CATALOG_PREFIX, LOCAL_MYFILES_PREFIX]);
    removeKeysByPrefixes(window.sessionStorage, [SESSION_CATALOG_PREFIX]);
}

export function clearAllAddLayerLocalCaches(): void {
    clearAddLayerStorageKeys();
    for (const fn of memoryClearers) {
        try {
            fn();
        } catch {
            /* Ignore */
        }
    }
}

let lifecycleBound = false;
(function initCacheLifecycle() {
    if (lifecycleBound || typeof window === "undefined") return;
    lifecycleBound = true;

    try {
        const nav = performance?.getEntriesByType?.("navigation")?.[0] as PerformanceNavigationTiming | undefined;
        if (nav?.type === "reload") {
            clearAddLayerStorageKeys();
        }
    } catch {
        /* Ignore */
    }

    const handleExitOrRefresh = () => {
        clearAddLayerStorageKeys();
    };
    window.addEventListener("pagehide", handleExitOrRefresh);
    window.addEventListener("beforeunload", handleExitOrRefresh);
})();

function catalogStorageKey(portalUrl: string, webMapId: string): string {
    return `${LOCAL_CATALOG_PREFIX}${portalUrl.replace(/\/+$/, "").toLowerCase()}::${webMapId}`;
}

function myFilesStorageKey(user: string): string {
    return `${LOCAL_MYFILES_PREFIX}${user.trim().toLowerCase()}`;
}

export function readLocalCatalogCache(portalUrl: string, webMapId: string): MainGroupNode[] | null {
    if (typeof window === "undefined" || !webMapId) return null;
    try {
        const key = catalogStorageKey(portalUrl, webMapId);
        const raw = window.localStorage?.getItem(key) || window.sessionStorage?.getItem(`${SESSION_CATALOG_PREFIX}${portalUrl.replace(/\/+$/, "")}_${webMapId}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as MainGroupNode[];
        return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
    } catch {
        return null;
    }
}

export function writeLocalCatalogCache(portalUrl: string, webMapId: string, catalog: MainGroupNode[]): void {
    if (typeof window === "undefined" || !webMapId || catalog.length === 0) return;
    const serialized = JSON.stringify(catalog);
    try {
        window.localStorage?.setItem(catalogStorageKey(portalUrl, webMapId), serialized);
    } catch {
        /* Quota ignored */
    }
    try {
        window.sessionStorage?.setItem(`${SESSION_CATALOG_PREFIX}${portalUrl.replace(/\/+$/, "")}_${webMapId}`, serialized);
    } catch {
        /* Quota ignored */
    }
}

export function readLocalMyFilesCache(user: string): MyFileRecord[] | null {
    if (typeof window === "undefined" || !user) return null;
    try {
        const raw = window.localStorage?.getItem(myFilesStorageKey(user));
        if (!raw) return null;
        const parsed = JSON.parse(raw) as MyFileRecord[];
        return Array.isArray(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

export function writeLocalMyFilesCache(user: string, records: MyFileRecord[]): void {
    if (typeof window === "undefined" || !user) return;
    try {
        const slimRecords = records.map(r =>
            r.payload.kind === "raw-file"
                ? { ...r, payload: { ...r.payload, base64: "" } }
                : r.payload.kind === "cad-cached"
                  ? { ...r, payload: { kind: "cad-cached" as const, gpResults: null, symbology: r.payload.symbology, labelConfig: r.payload.labelConfig } }
                  : r
        );
        window.localStorage?.setItem(myFilesStorageKey(user), JSON.stringify(slimRecords));
    } catch {
        /* Quota ignored */
    }
}
