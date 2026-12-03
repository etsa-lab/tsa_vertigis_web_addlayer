/**
 * Fetches and caches ArcGIS Portal Group members for the configurable primary_group_id
 * using the Power Automate token, exposing user Full Names (FirstName LastName) for sharing.
 */

import addLayerConfigJson from "../config/addLayerConfig.json";
import type { AddLayerRawConfig } from "../types/addLayer";
import { registerCacheClearer } from "../utils/addLayerLocalCache";
import { DEFAULT_PORTAL_URL, getPowerAutomateToken } from "./addLayerPortalService";

const rawConfig = addLayerConfigJson as AddLayerRawConfig;

export const DEFAULT_PRIMARY_GROUP_ID =
    rawConfig.primary_group_id || rawConfig.primaryGroupId || "cd2c406157604a15b8f21310521c0cd4";

export interface PortalGroupUser {
    username: string;
    fullName: string;
}

let activeGroupId: string = DEFAULT_PRIMARY_GROUP_ID;
let activePortalUrl: string = DEFAULT_PORTAL_URL;
let activeTokenUrl: string | undefined;

const groupUsersCache = new Map<string, Promise<PortalGroupUser[]>>();
const userFullNameMap = new Map<string, string>();

registerCacheClearer(() => {
    groupUsersCache.clear();
});

export function extractGroupId(input?: string): string {
    const raw = (input || "").trim();
    if (!raw) return DEFAULT_PRIMARY_GROUP_ID;
    const match = raw.match(/[?&]id=([a-f0-9]{32})/i) || raw.match(/\b([a-f0-9]{32})\b/i);
    return match ? match[1] : raw;
}

export function configurePrimaryGroup(groupId?: string, portalUrl?: string, tokenUrl?: string): void {
    if (groupId !== undefined) activeGroupId = extractGroupId(groupId);
    if (portalUrl !== undefined && portalUrl.trim()) activePortalUrl = portalUrl.trim().replace(/\/+$/, "");
    if (tokenUrl !== undefined) activeTokenUrl = tokenUrl;
}

function deriveFallbackFullName(username: string): string {
    const localPart = username.split("@")[0] || username;
    return localPart
        .split(/[._-]+/)
        .filter(Boolean)
        .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
        .join(" ");
}

export function formatUserFullName(username?: string): string {
    const clean = (username || "").trim();
    if (!clean) return "";
    return userFullNameMap.get(clean.toLowerCase()) || deriveFallbackFullName(clean);
}

export async function fetchPrimaryGroupUsers(
    forceRefresh = false,
    groupIdOverride?: string,
    portalUrlOverride?: string,
    tokenUrlOverride?: string
): Promise<PortalGroupUser[]> {
    const cleanPortal = (portalUrlOverride || activePortalUrl || DEFAULT_PORTAL_URL).replace(/\/+$/, "");
    const cleanGroupId = extractGroupId(groupIdOverride || activeGroupId);
    const cacheKey = `${cleanPortal}::${cleanGroupId}`;

    if (!forceRefresh && groupUsersCache.has(cacheKey)) {
        return groupUsersCache.get(cacheKey)!;
    }

    const req = (async () => {
        const token = await getPowerAutomateToken(forceRefresh, cleanPortal, tokenUrlOverride ?? activeTokenUrl);
        const byUsername = new Map<string, PortalGroupUser>();
        let start = 1;

        while (start > 0) {
            const params = new URLSearchParams({
                f: "json",
                num: "100",
                start: String(start),
            });
            if (token) params.set("token", token);

            const url = `${cleanPortal}/sharing/rest/community/groups/${encodeURIComponent(cleanGroupId)}/userList?${params.toString()}`;
            const res = await fetch(url);
            if (!res.ok) throw new Error(`Failed to fetch group users (HTTP ${res.status})`);
            const data = (await res.json()) as {
                users?: { username?: string; fullName?: string }[];
                nextStart?: number;
                error?: { message?: string };
            };
            if (data.error) throw new Error(data.error.message || "Unable to read Portal group members.");

            for (const u of data.users || []) {
                const uname = (u.username || "").trim();
                if (!uname || uname.toLowerCase() === "tas_automation") continue;
                const fullName = (u.fullName || "").trim() || deriveFallbackFullName(uname);
                byUsername.set(uname.toLowerCase(), { username: uname, fullName });
                userFullNameMap.set(uname.toLowerCase(), fullName);
            }

            start = typeof data.nextStart === "number" && data.nextStart > start ? data.nextStart : -1;
        }

        return Array.from(byUsername.values()).sort((a, b) => a.fullName.localeCompare(b.fullName));
    })().catch(err => {
        groupUsersCache.delete(cacheKey);
        throw err;
    });

    groupUsersCache.set(cacheKey, req);
    return req;
}
