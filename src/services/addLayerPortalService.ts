/**
 * Portal & Token Service for AddLayer Component.
 * Fetches dynamic Portal tokens, caches WebMap structure in memory + sessionStorage,
 * and supports any configurable Portal URL / WebMap ID across projects.
 */

import esriConfig from "@arcgis/core/config";
import esriId from "@arcgis/core/identity/IdentityManager";
import addLayerConfigJson from "../config/addLayerConfig.json";
import type { AddLayerRawConfig, MainGroupNode, ResolvedLayerSpec } from "../types/addLayer";
import { buildCatalogFromWebMapData } from "../utils/addLayerCatalogUtils";
import { readLocalCatalogCache, registerCacheClearer, writeLocalCatalogCache } from "../utils/addLayerLocalCache";

const config: AddLayerRawConfig = addLayerConfigJson as AddLayerRawConfig;

export function normalizeServerUrl(input?: string): string {
    const raw = (input || "").trim().replace(/\/+$/, "");
    if (!raw) return "https://gis-prod.cimic.com.au";
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try { return new URL(withProto).origin; } catch { return withProto.replace(/\/(portal|server)(\/.*)?$/i, ""); }
}

export function normalizePortalUrl(portalInput?: string, serverInput?: string): string {
    const raw = (portalInput || "").trim().replace(/\/+$/, "");
    if (raw) {
        const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
        try {
            const u = new URL(withProto);
            return (!u.pathname || u.pathname === "/") ? `${u.origin}/portal` : withProto;
        } catch { return withProto; }
    }
    if (serverInput && serverInput.trim()) return `${normalizeServerUrl(serverInput)}/portal`;
    return "https://gis-prod.cimic.com.au/portal";
}

export const DEFAULT_SERVER_URL = normalizeServerUrl(config.serverUrl || config.server_url || config.portalUrl);
export const DEFAULT_PORTAL_URL = normalizePortalUrl(config.portalUrl || config.portal_url, DEFAULT_SERVER_URL);
export const DEFAULT_CATALOG_WEBMAP_ID = config.defaultWebMapId || "46d8231a0c3a45f2887917676c73c690";

let activeServerUrl = DEFAULT_SERVER_URL;
let activePortalUrl = DEFAULT_PORTAL_URL;
let activeTokenUrl = config.getTokenURL || config.getTokenUrl || "";

export function configurePortalEndpoints(params: { serverUrl?: string; portalUrl?: string; tokenUrl?: string }): void {
    if (params.serverUrl !== undefined || params.portalUrl !== undefined) {
        activeServerUrl = normalizeServerUrl(params.serverUrl || params.portalUrl || DEFAULT_SERVER_URL);
        activePortalUrl = normalizePortalUrl(params.portalUrl, activeServerUrl);
    }
    if (params.tokenUrl !== undefined && params.tokenUrl.trim()) {
        activeTokenUrl = params.tokenUrl.trim();
    }
}

export function getActiveServerUrl(): string { return activeServerUrl; }
export function getActivePortalUrl(): string { return activePortalUrl; }

const webMapDataCache = new Map<string, Promise<any>>();
const catalogMemoryCache = new Map<string, MainGroupNode[]>();

let cachedToken: { token: string; expires: number; endpoint: string } | null = null;
let activeToken = "";
let capturedHumanPortalUser: string | null = null;
const registeredHosts = new Set<string>();
export function getCapturedPortalUser(): string | null { return capturedHumanPortalUser; }

registerCacheClearer(() => {
    catalogMemoryCache.clear();
    webMapDataCache.clear();
});

export function getCachedCatalogSync(webMapId: string, portalUrlOverride?: string): MainGroupNode[] | null {
    const cleanPortal = (portalUrlOverride || activePortalUrl || DEFAULT_PORTAL_URL).replace(/\/+$/, "");
    const cleanId = extractWebMapId(webMapId);
    const memKey = `${cleanPortal}::${cleanId}`;
    const memHit = catalogMemoryCache.get(memKey);
    if (memHit) return memHit;
    const localHit = readLocalCatalogCache(cleanPortal, cleanId);
    if (localHit) {
        catalogMemoryCache.set(memKey, localHit);
        return localHit;
    }
    return null;
}

export function extractWebMapId(input?: string): string {
    const raw = (input || "").trim();
    if (!raw) return DEFAULT_CATALOG_WEBMAP_ID;
    const match = raw.match(/[?&](?:webmap|id)=([a-f0-9]{32})/i) || raw.match(/\b([a-f0-9]{32})\b/i);
    return match ? match[1] : raw;
}

function normalize(str: string): string {
    return (str || "").trim().toLowerCase().replace(/[\u2010-\u2015\u2212\s_]/g, "");
}

function setupEsriSecurity(portalUrl: string, token: string, expires: number): void {
    if (!token) return;
    if (!capturedHumanPortalUser) {
        const creds = ((esriId as any).credentials as { userId?: string; token?: string }[] | undefined) || [];
        const human = creds.find(c => c.userId && c.userId !== "TAS_Automation" && c.token !== token);
        if (human?.userId) capturedHumanPortalUser = human.userId;
    }
    activeToken = token;
    try {
        const parsed = new URL(portalUrl);
        const portalOrigin = parsed.origin;
        esriConfig.request.trustedServers = esriConfig.request.trustedServers || [];
        for (const host of [portalOrigin, parsed.hostname, portalUrl]) {
            if (!esriConfig.request.trustedServers.includes(host)) esriConfig.request.trustedServers.push(host);
        }
        const servers = [`${portalOrigin}/portal/sharing/rest`, `${portalOrigin}/server/rest/services`, `${portalOrigin}/server`, `${portalOrigin}/image/rest/services`, `${portalOrigin}/image`, `${portalOrigin}/portal`, portalUrl, portalOrigin];
        for (const server of servers) esriId.registerToken({ server, token, expires, ssl: parsed.protocol === "https:" });
        if (!registeredHosts.has(parsed.hostname)) {
            registeredHosts.add(parsed.hostname);
            const escaped = parsed.hostname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            esriConfig.request.interceptors = esriConfig.request.interceptors || [];
            esriConfig.request.interceptors.push({
                urls: new RegExp(escaped, "i"),
                before: (params: any) => {
                    if (activeToken) {
                        params.requestOptions = params.requestOptions || {};
                        params.requestOptions.query = params.requestOptions.query || {};
                        if (!params.requestOptions.query.token) params.requestOptions.query.token = activeToken;
                    }
                },
            });
        }
    } catch (err) {
        console.warn("[AddLayer] setupEsriSecurity warning:", err);
    }
}

export function getLastPowerAutomateToken(): string {
    return cachedToken?.token || "";
}

export async function getPowerAutomateToken(forceRefresh = false, portalUrlOverride?: string, tokenUrlOverride?: string): Promise<string> {
    const cleanPortal = (portalUrlOverride || activePortalUrl || DEFAULT_PORTAL_URL).replace(/\/+$/, "");
    const tokenUrl = tokenUrlOverride || activeTokenUrl || config.getTokenURL || config.getTokenUrl || "";
    const now = Date.now();
    if (!forceRefresh && cachedToken && cachedToken.endpoint === tokenUrl && cachedToken.expires - now > 5 * 60 * 1000) {
        return cachedToken.token;
    }
    if (!tokenUrl) return "";

    try {
        const response = await fetch(tokenUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        if (!response.ok) return "";
        const data = await response.json();
        if (!data.token) return "";
        const expires = typeof data.expires === "number" ? (data.expires > 1e11 ? data.expires : data.expires * 1000) : now + 3600 * 1000;
        cachedToken = { token: data.token, expires, endpoint: tokenUrl };
        setupEsriSecurity(cleanPortal, cachedToken.token, cachedToken.expires);
        return cachedToken.token;
    } catch {
        return "";
    }
}

export async function getPortalToken(forceRefresh = false, portalUrlOverride?: string, tokenUrlOverride?: string): Promise<string> {
    const cleanPortal = (portalUrlOverride || activePortalUrl || DEFAULT_PORTAL_URL).replace(/\/+$/, "");
    const paToken = await getPowerAutomateToken(forceRefresh, cleanPortal, tokenUrlOverride);
    if (paToken) return paToken;

    const existingCred = (esriId as any).findCredential?.(`${cleanPortal}/sharing/rest`) || (esriId as any).findCredential?.(cleanPortal);
    if (!forceRefresh && existingCred?.token) {
        setupEsriSecurity(cleanPortal, existingCred.token, existingCred.expires || Date.now() + 1800 * 1000);
        return existingCred.token;
    }
    return "";
}

export async function fetchWebMapData(webMapId: string, portalUrlOverride?: string, tokenUrlOverride?: string, forceRefresh = false): Promise<any> {
    const cleanPortal = (portalUrlOverride || DEFAULT_PORTAL_URL).replace(/\/+$/, "");
    const cleanId = extractWebMapId(webMapId);
    const cacheKey = `${cleanPortal}::${cleanId}`;
    if (!forceRefresh && webMapDataCache.has(cacheKey)) return webMapDataCache.get(cacheKey)!;

    const req = (async () => {
        const token = await getPortalToken(forceRefresh, cleanPortal, tokenUrlOverride);
        const tokenParam = token ? `&token=${encodeURIComponent(token)}` : "";
        const url = `${cleanPortal}/sharing/rest/content/items/${cleanId}/data?f=json${tokenParam}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Failed to load WebMap ${cleanId}: HTTP ${res.status}`);
        const json = await res.json();
        if (json.error) throw new Error(json.error.message || `WebMap ${cleanId} access error`);
        return json;
    })().catch(err => {
        webMapDataCache.delete(cacheKey);
        throw err;
    });

    webMapDataCache.set(cacheKey, req);
    return req;
}

export async function fetchWebMapCatalog(
    webMapId: string,
    portalUrlOverride?: string,
    tokenUrlOverride?: string,
    forceRefresh = false
): Promise<MainGroupNode[]> {
    const cleanPortal = (portalUrlOverride || DEFAULT_PORTAL_URL).replace(/\/+$/, "");
    const cleanId = extractWebMapId(webMapId);
    const memKey = `${cleanPortal}::${cleanId}`;

    if (!forceRefresh) {
        const cached = getCachedCatalogSync(cleanId, cleanPortal);
        if (cached) return cached;
    } else {
        catalogMemoryCache.delete(memKey);
        webMapDataCache.delete(memKey);
    }

    const data = await fetchWebMapData(cleanId, cleanPortal, tokenUrlOverride, forceRefresh);
    const catalog = buildCatalogFromWebMapData(cleanId, data);
    catalogMemoryCache.set(memKey, catalog);
    writeLocalCatalogCache(cleanPortal, cleanId, catalog);
    return catalog;
}

function findLayerInWebMapData(mapData: any, targetNorm: string): ResolvedLayerSpec | null {
    const walk = (layers: any[], parent?: any): ResolvedLayerSpec | null => {
        for (const item of layers || []) {
            const title = item.title || item.name;
            if (normalize(title) === targetNorm && item.url) {
                return { url: item.url, title, itemId: item.itemId || parent?.itemId, layerType: item.layerType || parent?.layerType, showLabels: item.showLabels ?? parent?.showLabels, layerDefinition: item.layerDefinition, popupInfo: item.popupInfo };
            }
            if (Array.isArray(item.layers)) {
                const found = walk(item.layers, item);
                if (found) return found;
            }
        }
        return null;
    };
    return walk(mapData?.operationalLayers);
}

export async function resolveLayerSpec(webMapId: string, layerTitle: string, portalUrlOverride?: string): Promise<ResolvedLayerSpec> {
    const mapData = await fetchWebMapData(webMapId, portalUrlOverride);
    const spec = findLayerInWebMapData(mapData, normalize(layerTitle));
    if (spec) return spec;
    throw new Error(`Layer "${layerTitle}" not found in WebMap ${webMapId}`);
}
