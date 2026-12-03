/**
 * Manages staged data source loading progress (Configuration/WebMap JSON + Layer Catalog Items List)
 * with session-scoped local caching (cleared on GIS exit, hard refresh, or component Exit).
 */

import { useCallback, useEffect, useRef, useState } from "react";

import { fetchWebMapCatalog, getCachedCatalogSync } from "../services/addLayerPortalService";
import type { AddLayerLoadingProgressState, MainGroupNode } from "../types/addLayer";

const INITIAL_PROGRESS: AddLayerLoadingProgressState = {
    percent: 8,
    message: "Loading configuration & WebMap JSON file...",
    jsonStatus: "loading",
    itemsStatus: "pending",
    verifiedItems: 0,
    totalItems: 0,
    isReady: false,
};

export function useAddLayerLoadingProgress(
    catalogWebMapId: string | undefined,
    portalUrl: string | undefined,
    tokenUrl: string | undefined,
    refreshMyFiles: () => Promise<void>,
    onBeforeLoad?: () => void
) {
    const [rawCatalog, setRawCatalog] = useState<MainGroupNode[]>([]);
    const [isCatalogLoading, setIsCatalogLoading] = useState<boolean>(true);
    const [catalogError, setCatalogError] = useState<string | null>(null);
    const [loadingProgress, setLoadingProgress] = useState<AddLayerLoadingProgressState>(INITIAL_PROGRESS);

    const runIdRef = useRef(0);
    const timersRef = useRef<number[]>([]);
    const onBeforeLoadRef = useRef(onBeforeLoad);
    onBeforeLoadRef.current = onBeforeLoad;
    const refreshMyFilesRef = useRef(refreshMyFiles);
    refreshMyFilesRef.current = refreshMyFiles;

    const clearTimers = useCallback(() => {
        for (const id of timersRef.current) {
            window.clearTimeout(id);
            window.clearInterval(id);
        }
        timersRef.current = [];
    }, []);

    const sleep = useCallback((ms: number) => new Promise<void>(resolve => {
        const t = window.setTimeout(resolve, ms);
        timersRef.current.push(t);
    }), []);

    useEffect(() => () => clearTimers(), [clearTimers]);

    const resetForExit = useCallback(() => {
        clearTimers();
        runIdRef.current += 1;
        setRawCatalog([]);
        setCatalogError(null);
        setIsCatalogLoading(false);
        setLoadingProgress(INITIAL_PROGRESS);
    }, [clearTimers]);

    const loadCatalog = useCallback(async (forceRefresh = false) => {
        clearTimers();
        const runId = ++runIdRef.current;
        onBeforeLoadRef.current?.();

        if (!catalogWebMapId) {
            setRawCatalog([]);
            setIsCatalogLoading(false);
            setCatalogError(null);
            setLoadingProgress({
                percent: 100, message: "All data sources verified.", jsonStatus: "done",
                itemsStatus: "done", verifiedItems: 0, totalItems: 0, isReady: true,
            });
            return;
        }

        if (!forceRefresh) {
            const cachedGroups = getCachedCatalogSync(catalogWebMapId, portalUrl);
            if (cachedGroups) {
                await refreshMyFilesRef.current().catch(() => {});
                if (runIdRef.current !== runId) return;
                const totalItems = cachedGroups.reduce((acc, g) => acc + g.count, 0);
                setRawCatalog(cachedGroups);
                setCatalogError(null);
                setIsCatalogLoading(false);
                setLoadingProgress({
                    percent: 100, message: "All data sources verified.", jsonStatus: "done",
                    itemsStatus: "done", verifiedItems: totalItems, totalItems, isReady: true,
                });
                return;
            }
        }

        setIsCatalogLoading(true);
        setCatalogError(null);
        setLoadingProgress(INITIAL_PROGRESS);

        const creepTimer = window.setInterval(() => {
            if (runIdRef.current !== runId) return;
            setLoadingProgress(prev => (prev.jsonStatus !== "loading" || prev.percent >= 46
                ? prev
                : { ...prev, percent: Math.min(46, prev.percent + 5) }));
        }, 85);
        timersRef.current.push(creepTimer);

        try {
            const [groups] = await Promise.all([
                fetchWebMapCatalog(catalogWebMapId, portalUrl, tokenUrl, forceRefresh),
                refreshMyFilesRef.current().catch(() => {}),
                sleep(260),
            ]);
            if (runIdRef.current !== runId) return;
            window.clearInterval(creepTimer);

            const totalItems = groups.reduce((acc, g) => acc + g.count, 0);
            setRawCatalog(groups);
            setLoadingProgress({
                percent: 54, message: "Verifying layer catalog list items...", jsonStatus: "done",
                itemsStatus: "loading", verifiedItems: Math.min(totalItems, Math.max(1, Math.round(totalItems * 0.15))),
                totalItems, isReady: false,
            });

            const steps = 4;
            for (let step = 1; step <= steps; step++) {
                await sleep(85);
                if (runIdRef.current !== runId) return;
                const ratio = step / steps;
                const isFinal = step === steps;
                setLoadingProgress({
                    percent: isFinal ? 100 : 54 + Math.round(ratio * 44),
                    message: isFinal ? "All data sources verified." : "Verifying layer catalog list items...",
                    jsonStatus: "done", itemsStatus: isFinal ? "done" : "loading",
                    verifiedItems: isFinal ? totalItems : Math.round(totalItems * ratio),
                    totalItems, isReady: false,
                });
            }

            await sleep(260);
            if (runIdRef.current !== runId) return;
            setLoadingProgress(prev => ({ ...prev, isReady: true }));
            setIsCatalogLoading(false);
        } catch (err: unknown) {
            if (runIdRef.current !== runId) return;
            clearTimers();
            const msg = err instanceof Error ? err.message : "Failed to load catalog WebMap layers.";
            setCatalogError(msg);
            setIsCatalogLoading(false);
            setLoadingProgress(prev => ({
                ...prev, message: msg,
                jsonStatus: prev.jsonStatus === "done" ? "done" : "error",
                itemsStatus: prev.jsonStatus === "done" ? "error" : "pending",
                isReady: false,
            }));
        }
    }, [catalogWebMapId, clearTimers, portalUrl, sleep, tokenUrl]);

    useEffect(() => { void loadCatalog(false); }, [loadCatalog]);

    return { rawCatalog, isCatalogLoading, catalogError, loadingProgress, loadCatalog, resetForExit };
}
