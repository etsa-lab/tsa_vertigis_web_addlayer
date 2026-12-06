/**
 * State & business logic hook for AddLayer Catalog.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MapModel } from "@vertigis/web/mapping";

import {
    addLayersToMap, findLayerOnMap, getActiveLayerState,
    removeLayerFromMap, removeLayersFromMap, toggleLayerVisibility, updateUploadedLayerSettings, zoomToLayer,
} from "../services/addLayerMapService";
import { getPortalToken } from "../services/addLayerPortalService";
import { addUploadedLayersToMap } from "../services/addLayerUploadService";
import { formatUserFullName } from "../services/myFilesGroupUsersService";
import { rehydrateMyFileToLayers, rehydrateSessionUploadToLayers } from "../services/myFilesService";
import { useAddLayerLoadingProgress } from "./useAddLayerLoadingProgress";
import { useMyFilesCatalog } from "./useMyFilesCatalog";
import type { ActiveLayerMapState, LayerNode } from "../types/addLayer";
import type { LayerSettingsPatch, ParsedUploadData, UploadOptions } from "../types/upload";
import { activeMapStatesEqual, EMPTY_ACTIVE_MAP_STATE, isNodeActiveOnMap, isNodeHiddenOnMap } from "../utils/addLayerActiveState";
import { filterCatalog } from "../utils/addLayerCatalogUtils";
import {
    applyCatalogOrder, type CatalogOrderState, INITIAL_CATALOG_ORDER,
    moveLayerInOrder, moveMainGroupInOrder, moveSubGroupInOrder, syncMapLayerOrder,
} from "../utils/addLayerReorderUtils";

import type { OverwriteTarget } from "../utils/uploadConflictUtils";

export interface UploadedLayersPayload {
    file: File; parsedData: ParsedUploadData; options: UploadOptions; layers: any[]; overwriteTargets?: OverwriteTarget[];
}

export function useAddLayerCatalog(
    mapModel?: MapModel, catalogWebMapId?: string, portalUrl?: string, tokenUrl?: string,
    onNotifyAdded?: (layerNames: string[]) => void, onNotifyError?: (message: string) => void
) {
    const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());
    const [newlyAddedIds, setNewlyAddedIds] = useState<Set<string>>(() => new Set());
    const [reorderMode, setReorderMode] = useState(false);
    const [catalogOrder, setCatalogOrder] = useState<CatalogOrderState>(INITIAL_CATALOG_ORDER);
    const clearNewlyAddedHighlight = useCallback(() => setNewlyAddedIds(prev => (prev.size > 0 ? new Set() : prev)), []);
    const myFiles = useMyFilesCatalog();
    const [selectedNodes, setSelectedNodes] = useState<Map<string, LayerNode>>(() => new Map());
    const clearSelectionOnLoad = useCallback(() => setSelectedNodes(new Map()), []);
    const { rawCatalog, isCatalogLoading, catalogError, loadingProgress, loadCatalog, resetForExit } = useAddLayerLoadingProgress(
        catalogWebMapId, portalUrl, tokenUrl, myFiles.refreshMyFiles, clearSelectionOnLoad
    );
    const isSyncingOrderRef = useRef(false);

    const unorderedBaseCatalog = useMemo(() => (myFiles.myFilesGroups.length > 0 ? [...myFiles.myFilesGroups, ...rawCatalog] : rawCatalog), [rawCatalog, myFiles.myFilesGroups]);
    const baseCatalog = useMemo(() => applyCatalogOrder(unorderedBaseCatalog, catalogOrder), [unorderedBaseCatalog, catalogOrder]);
    const allFlatNodes = useMemo(() => baseCatalog.flatMap(mg => [...mg.directLayers, ...mg.subGroups.flatMap(sg => [...sg.layers, ...(sg.subGroups?.flatMap(nsg => nsg.layers) || [])])]), [baseCatalog]);

    const [searchQuery, setSearchQuery] = useState("");
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [selectedCategory, setSelectedCategory] = useState<string>("");
    const [selectedSubGroup, setSelectedSubGroup] = useState<string>("");
    const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
    const [selectionFilter, setSelectionFilter] = useState<"all" | "selected" | "unselected">("all");
    const [activeState, setActiveState] = useState<ActiveLayerMapState>(EMPTY_ACTIVE_MAP_STATE);
    const [isAdding, setIsAdding] = useState(false);
    const [addingCount, setAddingCount] = useState(0);
    const [addingProgress, setAddingProgress] = useState(0);

    const syncMapState = useCallback(() => {
        if (!mapModel || isSyncingOrderRef.current) return;
        const next = getActiveLayerState(mapModel);
        setActiveState(prev => (activeMapStatesEqual(prev, next) ? prev : next));
    }, [mapModel]);

    useEffect(() => {
        if (!mapModel) return;
        syncMapState();
        const map = (mapModel as any)?.map || mapModel?.view?.map;
        const handle = map?.layers?.on ? map.layers.on("change", syncMapState) : null;
        return () => handle?.remove?.();
    }, [mapModel, syncMapState]);

    const toggleExpand = useCallback((key: string) => {
        clearNewlyAddedHighlight();
        setExpandedKeys(prev => { const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n; });
    }, [clearNewlyAddedHighlight]);

    const toggleSelectLayer = useCallback((node: LayerNode) => {
        clearNewlyAddedHighlight();
        if (isNodeActiveOnMap(node, activeState)) return;
        setSelectedNodes(prev => { const n = new Map(prev); if (n.has(node.id)) n.delete(node.id); else n.set(node.id, node); return n; });
    }, [activeState, clearNewlyAddedHighlight]);

    const toggleSelectBatch = useCallback((nodes: LayerNode[]) => {
        clearNewlyAddedHighlight();
        const selectable = nodes.filter(n => !isNodeActiveOnMap(n, activeState));
        if (selectable.length === 0) return;
        setSelectedNodes(prev => {
            const next = new Map(prev);
            const allSelected = selectable.every(n => next.has(n.id));
            for (const n of selectable) { if (allSelected) next.delete(n.id); else next.set(n.id, n); }
            return next;
        });
    }, [activeState, clearNewlyAddedHighlight]);

    const clearSelection = useCallback(() => setSelectedNodes(new Map()), []);

    const addNodesToMap = useCallback(async (nodes: LayerNode[], clearAllSelection: boolean) => {
        if (!mapModel || nodes.length === 0) return;
        setAddingCount(nodes.length); setAddingProgress(12); setIsAdding(true);
        const timer = setInterval(() => setAddingProgress(prev => (prev < 88 ? prev + 4 : prev)), 120);
        try {
            const catalogNodes = nodes.filter(n => n.webMapId !== "my-files");
            const myFileNodes = nodes.filter(n => n.webMapId === "my-files");
            let addedCatalogCount = 0;
            if (catalogNodes.length > 0) {
                const currentToken = await getPortalToken(false, portalUrl, tokenUrl);
                setAddingProgress(prev => Math.max(prev, 38));
                const added = await addLayersToMap(
                    mapModel, catalogNodes, currentToken,
                    (done, total) => setAddingProgress(prev => Math.max(prev, 38 + Math.round((done / Math.max(1, total)) * 60))),
                    portalUrl, tokenUrl
                );
                addedCatalogCount = added.length;
            }
            const byRecordId = new Map<string, LayerNode[]>();
            for (const mfNode of myFileNodes) { const k = mfNode.sessionUploadId || mfNode.myFileId; if (k) byRecordId.set(k, [...(byRecordId.get(k) || []), mfNode]); }
            for (const [recId, recNodes] of byRecordId.entries()) {
                const subNames = recNodes.map(n => n.myFileSubName).filter((s): s is string => Boolean(s));
                const sessionEntry = myFiles.sessionUploadsById.get(recId);
                const rec = sessionEntry ? null : myFiles.myFilesRecordsById.get(recId);
                if (!sessionEntry && !rec) continue;
                const { layers, category, categoryIcon } = sessionEntry ? await rehydrateSessionUploadToLayers(sessionEntry, subNames.length > 0 ? subNames : undefined) : await rehydrateMyFileToLayers(rec!, subNames.length > 0 ? subNames : undefined);
                const subGroupName = subNames.length > 0 ? (sessionEntry ? sessionEntry.layerName || sessionEntry.fileName : rec!.layerName || rec!.fileName) : undefined;
                await addUploadedLayersToMap(mapModel, layers, category, categoryIcon, recNodes.map(n => n.id), subGroupName);
            }
            setAddingProgress(100); syncMapState();
            setSelectedNodes(prev => { if (clearAllSelection) return new Map(); const next = new Map(prev); nodes.forEach(n => next.delete(n.id)); return next; });
            if (catalogNodes.length > 0 && addedCatalogCount === 0 && myFileNodes.length === 0) onNotifyError?.("Failed to add the selected layer(s) to the map.");
            else if (addedCatalogCount < catalogNodes.length) onNotifyError?.(`Added ${addedCatalogCount + myFileNodes.length} of ${nodes.length} layers; ${catalogNodes.length - addedCatalogCount} failed.`);
            else onNotifyAdded?.(nodes.map(n => n.title));
        } catch (err) {
            console.error("[AddLayer] Failed adding layer(s):", err);
            onNotifyError?.(err instanceof Error ? err.message : "Failed to add selected layers to the map.");
        } finally { clearInterval(timer); setIsAdding(false); setAddingProgress(0); }
    }, [mapModel, myFiles.myFilesRecordsById, myFiles.sessionUploadsById, onNotifyAdded, onNotifyError, portalUrl, syncMapState, tokenUrl]);

    const handleAddSelectedFiles = useCallback(() => addNodesToMap(Array.from(selectedNodes.values()), true), [addNodesToMap, selectedNodes]);
    const handleAddSingleLayer = useCallback((node: LayerNode) => addNodesToMap([node], false), [addNodesToMap]);

    const handleAddUploadedLayers = useCallback(async ({ file, parsedData, options, layers, overwriteTargets }: UploadedLayersPayload) => {
        if (!mapModel || layers.length === 0) return;
        for (const t of overwriteTargets || []) {
            await myFiles.handleDeleteMyFile(t.subName ? `${t.recordId}::${t.subName}` : t.recordId);
            removeLayerFromMap(mapModel, { id: t.subName ? `myfile::${t.recordId}::${t.subName}` : `myfile::${t.recordId}`, title: t.layerTitle, mainGroup: "My Files", subGroup: t.category, webMapId: "my-files" });
        }
        const cat = (options.targetCategory || "Uploaded Files").trim() || "Uploaded Files";
        const entryId = `mf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const subNames = parsedData.type === "shapefile" ? parsedData.data.items.filter(i => i.selected).map(i => i.name) : [];
        const isMultiOrGdb = subNames.length > 1 || (file.name.toLowerCase().includes(".gdb") && subNames.length >= 1);
        const nodeIds = isMultiOrGdb ? subNames.map(s => `myfile::${entryId}::${s}`) : [`myfile::${entryId}`];
        const subGroupName = isMultiOrGdb ? (options.layerName.trim() || file.name) : undefined;
        await addUploadedLayersToMap(mapModel, layers, cat, options.categoryIcon, nodeIds, subGroupName);
        myFiles.addSessionUpload({
            id: entryId, file, parsedData, options, createdLayers: layers, fileName: file.name, fileSizeBytes: file.size,
            layerName: options.layerName.trim() || file.name, category: cat, categoryIcon: options.categoryIcon || "upload", subNames, createdAt: new Date().toISOString(),
        });
        syncMapState();
        setExpandedKeys(prev => { const next = new Set(prev); next.add("My Files::my-files"); next.add(`My Files::${cat}`); if (isMultiOrGdb) next.add(`My Files::${cat}::${entryId}`); return next; });
        setNewlyAddedIds(new Set(nodeIds));
        onNotifyAdded?.(subNames.length > 0 ? subNames : [options.layerName.trim() || file.name]);
    }, [mapModel, myFiles, onNotifyAdded, syncMapState]);

    const locateExistingMyFile = useCallback((fileId: string) => {
        const rec = myFiles.myFilesRecordsById.get(fileId) || myFiles.sessionUploadsById.get(fileId);
        myFiles.showMyFiles();
        if (!rec) return;
        const cat = rec.category || "Uploaded Files";
        setExpandedKeys(prev => new Set([...prev, "My Files::my-files", `My Files::${cat}`, `My Files::${cat}::${fileId}`]));
        const matchNodes = allFlatNodes.filter(n => (n.myFileId || n.sessionUploadId) === fileId);
        setNewlyAddedIds(new Set(matchNodes.length > 0 ? matchNodes.map(n => n.id) : [`myfile::${fileId}`]));
    }, [allFlatNodes, myFiles]);

    const handleRemoveLayer = useCallback((node: LayerNode) => {
        if (mapModel) { removeLayerFromMap(mapModel, node); syncMapState(); }
        setSelectedNodes(prev => { const n = new Map(prev); n.delete(node.id); return n; });
    }, [mapModel, syncMapState]);

    const handleRemoveBatch = useCallback((nodes: LayerNode[]) => {
        if (mapModel) { removeLayersFromMap(mapModel, nodes); syncMapState(); }
        setSelectedNodes(prev => { const n = new Map(prev); for (const item of nodes) n.delete(item.id); return n; });
    }, [mapModel, syncMapState]);

    const handleToggleLayerVisibility = useCallback((node: LayerNode) => {
        if (mapModel) { toggleLayerVisibility(mapModel, node); syncMapState(); }
    }, [mapModel, syncMapState]);

    const handleToggleBatchVisibility = useCallback((nodes: LayerNode[]) => {
        if (!mapModel || nodes.length === 0) return;
        const anyVisible = nodes.some(n => Boolean(findLayerOnMap(mapModel, n)?.visible));
        for (const n of nodes) { const l = findLayerOnMap(mapModel, n); if (l) l.visible = !anyVisible; }
        syncMapState();
    }, [mapModel, syncMapState]);

    const activeFlatNodes = useMemo(() => allFlatNodes.filter(n => isNodeActiveOnMap(n, activeState)), [allFlatNodes, activeState]);
    const allActiveHidden = useMemo(() => activeFlatNodes.length > 0 && activeFlatNodes.every(n => isNodeHiddenOnMap(n, activeState)), [activeFlatNodes, activeState]);
    const handleToggleAllActiveVisibility = useCallback(() => handleToggleBatchVisibility(activeFlatNodes), [activeFlatNodes, handleToggleBatchVisibility]);
    const handleRemoveAllActive = useCallback(() => handleRemoveBatch(activeFlatNodes), [activeFlatNodes, handleRemoveBatch]);
    const handleZoom = useCallback(async (node: LayerNode) => { if (mapModel) await zoomToLayer(mapModel, node); }, [mapModel]);
    const handleUpdateLayerSettings = useCallback((node: LayerNode, patch: LayerSettingsPatch) => {
        if (mapModel) updateUploadedLayerSettings(mapModel, node, patch);
        const targetId = node.sessionUploadId || node.myFileId;
        if (targetId) myFiles.updateMyFileSettings(targetId, patch, node.myFileSubName || node.title);
    }, [mapModel, myFiles]);

    const allSubGroups = useMemo(() => {
        const set = new Set<string>();
        for (const mg of baseCatalog) if (!selectedCategory || mg.title === selectedCategory) for (const sg of mg.subGroups) set.add(sg.title);
        return Array.from(set);
    }, [baseCatalog, selectedCategory]);

    const filteredCatalog = useMemo(() => filterCatalog(baseCatalog, { searchQuery, selectedCategory, selectedSubGroup, statusFilter, selectionFilter, activeState, selectedNodes, formatOwnerName: formatUserFullName }), [baseCatalog, searchQuery, selectedCategory, selectedSubGroup, statusFilter, selectionFilter, activeState, selectedNodes]);
    const totalMatchingLayers = useMemo(() => filteredCatalog.reduce((acc, mg) => acc + mg.directLayers.length + mg.subGroups.reduce((sAcc, sg) => sAcc + sg.count, 0), 0), [filteredCatalog]);

    useEffect(() => {
        if (!searchQuery.trim() && !selectedCategory && !selectedSubGroup && statusFilter === "all" && selectionFilter === "all") return;
        const keys = new Set<string>();
        for (const mg of filteredCatalog) { keys.add(mg.key); for (const sg of mg.subGroups) { keys.add(sg.key); for (const nsg of sg.subGroups || []) keys.add(nsg.key); } }
        setExpandedKeys(keys);
    }, [searchQuery, selectedCategory, selectedSubGroup, statusFilter, selectionFilter, filteredCatalog]);

    const handleMoveMainGroup = useCallback((k: string, d: "up" | "down") => setCatalogOrder(p => moveMainGroupInOrder(baseCatalog, p, k, d)), [baseCatalog]);
    const handleMoveSubGroup = useCallback((pKey: string, sKey: string, d: "up" | "down") => setCatalogOrder(p => moveSubGroupInOrder(baseCatalog, p, pKey, sKey, d)), [baseCatalog]);
    const handleMoveLayer = useCallback((pKey: string, id: string, d: "up" | "down") => setCatalogOrder(p => moveLayerInOrder(baseCatalog, p, pKey, id, d)), [baseCatalog]);

    useEffect(() => {
        if (!mapModel || activeFlatNodes.length === 0) return;
        isSyncingOrderRef.current = true;
        try { syncMapLayerOrder(mapModel, baseCatalog); } finally { isSyncingOrderRef.current = false; }
    }, [mapModel, baseCatalog, activeFlatNodes.length]);

    return {
        catalog: filteredCatalog, isCatalogLoading, catalogError, loadingProgress,
        refreshCatalog: () => loadCatalog(true), resetLoadingForExit: resetForExit,
        searchQuery, setSearchQuery, filtersOpen, setFiltersOpen, selectedCategory, setSelectedCategory, selectedSubGroup, setSelectedSubGroup,
        statusFilter, setStatusFilter, selectionFilter, setSelectionFilter, expandedKeys, toggleExpand,
        activeState, activeOnMapCount: activeFlatNodes.length, allActiveHidden, selectedNodes, isAdding, addingCount, addingProgress,
        toggleSelectLayer, toggleSelectBatch, clearSelection, handleAddSelectedFiles, handleAddSingleLayer, handleAddUploadedLayers, locateExistingMyFile,
        handleRemoveLayer, handleRemoveBatch, handleToggleLayerVisibility, handleToggleBatchVisibility, handleToggleAllActiveVisibility,
        handleRemoveAllActive, handleZoom, handleUpdateLayerSettings, totalLayers: totalMatchingLayers,
        allCategories: baseCatalog.map(b => b.title), uploadCategories: myFiles.ownedCategories, allSubGroups, myFiles,
        newlyAddedIds, clearNewlyAddedHighlight, reorderMode, setReorderMode, handleMoveMainGroup, handleMoveSubGroup, handleMoveLayer,
    };
}
