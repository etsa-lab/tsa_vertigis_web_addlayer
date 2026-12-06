import { BusyOverlay, COLOR, ErrorBoundary, SidebarPanel, VsuiThemeProvider } from "@geosynk/vsw-ui";
import { Box } from "@mui/material";
import type { LayoutElementProperties } from "@vertigis/web/components";
import { LayoutElement } from "@vertigis/web/components";
import { UIContext, useWatchAndRerender } from "@vertigis/web/ui";
import * as React from "react";

import { useAddLayerCatalog } from "../../hooks/useAddLayerCatalog";
import { useAddLayerPanelActions } from "../../hooks/useAddLayerPanelActions";
import { type CustomWidgetEndpointProps, useCustomWidgetEndpoints } from "../../hooks/useCustomWidgetEndpoints";
import { useDirtyMyFileStyles } from "../../hooks/useDirtyMyFileStyles";
import { findLayerOnMap } from "../../services/addLayerMapService";
import type { LayerNode } from "../../types/addLayer";
import { extractLiveLayerStyle } from "../../utils/myFileStyleUtils";
import type { CustomWidgetModel } from "./CustomWidgetModel";
import { AddLayerBannerIcon } from "./components/AddLayerBannerIcon";
import { AddLayerCatalogTree } from "./components/AddLayerCatalogTree";
import { AddLayerFooter } from "./components/AddLayerFooter";
import { AddLayerLoadingProgress } from "./components/AddLayerLoadingProgress";
import { AddLayerOverlays, buildLayerAddedToast, buildLayerErrorToast, type LayerAddedToast } from "./components/AddLayerOverlays";
import { AddLayerSearchToolbar } from "./components/AddLayerSearchToolbar";
import { EmbeddedSymbologyPanel } from "./components/EmbeddedSymbologyPanel";
import type { EditableMyFileGroup } from "./components/myFiles/MyFileGroupEditDialog";

export interface CustomWidgetProps extends LayoutElementProperties<CustomWidgetModel>, CustomWidgetEndpointProps {}

function CustomWidgetView(props: CustomWidgetProps): React.ReactElement {
    const { model } = props;
    useWatchAndRerender(model, [
        "title", "map", "webMapId", "primaryGroupId", "primary_group_id",
        "serverUrl", "server_url", "portalUrl", "portal_url",
        "myFilesServiceUrl", "my_files_service_url", "myFilesItemId", "my_files_item_id", "symbologyLayoutId", "getTokenUrl",
    ]);

    const refreshMyFilesRef = React.useRef<() => Promise<void>>(async () => {});
    const triggerRefreshMyFiles = React.useCallback(() => refreshMyFilesRef.current(), []);
    const { effectiveWebMapId, effectivePortalUrl } = useCustomWidgetEndpoints(props, model, triggerRefreshMyFiles);

    const [toast, setToast] = React.useState<LayerAddedToast | null>(null);
    const handleNotifyAdded = React.useCallback((names: string[]) => setToast(prev => buildLayerAddedToast(names) ?? prev), []);
    const handleNotifyError = React.useCallback((msg: string) => setToast(buildLayerErrorToast(msg)), []);

    const {
        catalog, isCatalogLoading, catalogError, loadingProgress, refreshCatalog, resetLoadingForExit,
        searchQuery, setSearchQuery, filtersOpen, setFiltersOpen,
        selectedCategory, setSelectedCategory, selectedSubGroup, setSelectedSubGroup,
        statusFilter, setStatusFilter, selectionFilter, setSelectionFilter,
        activeState, activeOnMapCount, allActiveHidden, selectedNodes, isAdding, addingCount, addingProgress,
        toggleSelectLayer, toggleSelectBatch, clearSelection, handleAddSelectedFiles, handleAddSingleLayer,
        handleAddUploadedLayers, locateExistingMyFile, handleRemoveLayer, handleRemoveBatch,
        handleToggleLayerVisibility, handleToggleBatchVisibility, handleToggleAllActiveVisibility,
        handleRemoveAllActive, handleZoom, handleUpdateLayerSettings,
        allCategories, uploadCategories, allSubGroups, myFiles, newlyAddedIds, clearNewlyAddedHighlight,
        reorderMode, setReorderMode, handleMoveMainGroup, handleMoveSubGroup, handleMoveLayer,
    } = useAddLayerCatalog(model.map, effectiveWebMapId, effectivePortalUrl, model.getTokenUrl, handleNotifyAdded, handleNotifyError);

    refreshMyFilesRef.current = myFiles.refreshMyFiles;

    const totalLayerCount = React.useMemo(() => catalog.reduce((sum, g) => sum + g.count, 0), [catalog]);
    const activeFilterCount =
        (selectedCategory ? 1 : 0) +
        (selectedSubGroup ? 1 : 0) +
        (statusFilter !== "all" ? 1 : 0) +
        (selectionFilter !== "all" ? 1 : 0);
    const [uploadOpen, setUploadOpen] = React.useState(false);
    const [symbologyLayerId, setSymbologyLayerId] = React.useState<string | null>(null);

    const handleResetFilters = React.useCallback(() => {
        setSelectedCategory(""); setSelectedSubGroup(""); setStatusFilter("all"); setSelectionFilter("all");
    }, [setSelectedCategory, setSelectedSubGroup, setSelectionFilter, setStatusFilter]);

    const handleOpenSymbology = React.useCallback(
        async (node: LayerNode): Promise<boolean> => {
            if (!model.map) return false;
            const layer = findLayerOnMap(model.map, node);
            if (!layer?.id) return false;
            const symId = (props.symbologyLayoutId ?? props["symbology-layout-id"] ?? model.symbologyLayoutId)?.trim();
            const openedByHost = await model.openLayerStyler(layer.id, layer, symId);
            if (openedByHost || symId) return openedByHost;
            setSymbologyLayerId(layer.id);
            return true;
        },
        [model, props]
    );

    const [savingStyleLabel, setSavingStyleLabel] = React.useState<string | null>(null);
    const { dirtyStyleNodeIds, markStyleSaved } = useDirtyMyFileStyles(model.map, catalog, activeState);
    const handleSaveLayerStyle = React.useCallback(async (node: LayerNode) => {
        if (!model.map || !node.myFileId) return;
        const style = extractLiveLayerStyle(findLayerOnMap(model.map, node));
        if (!style) { handleNotifyError(`No editable style found on "${node.title}".`); return; }
        setSavingStyleLabel(node.title);
        try {
            await myFiles.saveMyFileStyle(node.myFileId, style, node.myFileSubName || node.title);
            markStyleSaved(node.id, style);
            setToast({ tone: "success", title: "Style Saved", message: `"${node.title}" style has been saved to My Files.` });
        } catch (err) { handleNotifyError(err instanceof Error ? err.message : "Failed to save layer style."); }
        finally { setSavingStyleLabel(null); }
    }, [handleNotifyError, markStyleSaved, model.map, myFiles]);

    const handleRenameMyFileLayer = React.useCallback(async (node: LayerNode, nextTitle: string) => {
        if (!node.myFileId) return;
        const clean = nextTitle.trim();
        if (!clean || clean === node.title) return;
        await myFiles.renameMyFileLayer(node.myFileId, clean, node.myFileSubName);
        if (model.map) { const live = findLayerOnMap(model.map, node); if (live) live.title = clean; }
    }, [model.map, myFiles]);

    const handleEditMyFileGroup = React.useCallback(async (target: EditableMyFileGroup, nextName: string, nextIconKey?: string) => {
        await myFiles.editMyFileGroup(target, nextName, nextIconKey);
        model.map?.map?.layers?.forEach((l: any) => {
            if (!l?.__addLayerManaged) return;
            if (target.kind === "category" && l.title === target.oldName) l.title = nextName;
            if (target.kind === "subgroup" && l.title === target.category) l.layers?.forEach((c: any) => { if (c?.__addLayerManaged && c.title === target.oldName) c.title = nextName; });
        });
    }, [model.map, myFiles]);

    const { handleDeleteMyFileAndLayers, handleExit } = useAddLayerPanelActions({
        model, propsId: props.id, isPanelActive: props.active !== false,
        myFiles, clearSelection, setFiltersOpen, resetLoadingForExit, refreshCatalog, handleRemoveBatch,
    });

    const panelState =
        isCatalogLoading && catalog.length === 0
            ? "loading"
            : catalogError && catalog.length === 0
              ? "error"
              : catalog.length === 0
                ? "empty"
                : "ready";

    const uiContext = React.useContext(UIContext);
    const rawTitle = model.title || "Add Layer";
    const translatedTitle = uiContext?.translate ? uiContext.translate(rawTitle) : rawTitle;
    const panelTitle = translatedTitle && !translatedTitle.startsWith("language-") ? translatedTitle : "Add Layer";
    const autoExpandAll = Boolean(searchQuery.trim() || activeFilterCount > 0);

    return (
        <LayoutElement
            {...props} title={undefined} stretch
            style={{ width: "100%", height: "100%", minWidth: 0, ...(typeof props.style === "object" ? props.style : {}) }}
        >
            <Box
                sx={{
                    position: "relative", width: "100%", height: "100%", minHeight: 0,
                    // vertigis-rule-disable NO_COSMETIC_SX -- user-requested green add (+) button with solid green hover
                    "& .addlayer-add-btn.MuiButtonBase-root": { color: COLOR.status.success.solid },
                    // vertigis-rule-disable NO_COSMETIC_SX -- solid green hover fill and white foreground for add (+) button
                    "& .addlayer-add-btn.MuiButtonBase-root:hover": { backgroundColor: COLOR.status.success.solid, color: COLOR.status.success.onSolid },
                    // vertigis-rule-disable NO_COSMETIC_SX -- user-requested green eye icon with border when visible on map
                    "& .addlayer-eye-visible.MuiButtonBase-root": { color: COLOR.status.success.solid, border: `1px solid ${COLOR.status.success.border}` },
                    // vertigis-rule-disable NO_COSMETIC_SX -- solid green hover fill and white foreground for visible eye button
                    "& .addlayer-eye-visible.MuiButtonBase-root:hover": { backgroundColor: COLOR.status.success.solid, color: COLOR.status.success.onSolid, borderColor: COLOR.status.success.solid },
                }}
            >
                {!loadingProgress.isReady ? (
                    <SidebarPanel headerVariant="banner" title={panelTitle} icon={<AddLayerBannerIcon />} content="form">
                        <AddLayerLoadingProgress
                            progress={loadingProgress} error={catalogError}
                            onRetry={() => void refreshCatalog()} onExit={() => void handleExit()}
                        />
                    </SidebarPanel>
                ) : (
                    <SidebarPanel
                        headerVariant="banner" title={panelTitle} icon={<AddLayerBannerIcon />}
                        content="list" state={panelState} loadingLabel="Loading WebMap layer structure..."
                        empty={{ icon: "search", title: "No layers match", description: "Try clearing the search text or active filters." }}
                        error={{ title: "Unable to load layer catalog", description: catalogError || "Failed to retrieve WebMap layers.", onRetry: () => void refreshCatalog() }}
                        toolbar={
                            <AddLayerSearchToolbar
                                searchQuery={searchQuery} onSearchChange={setSearchQuery} activeFilterCount={activeFilterCount}
                                selectedCategory={selectedCategory} selectedSubGroup={selectedSubGroup} statusFilter={statusFilter} selectionFilter={selectionFilter}
                                onClearCategory={() => setSelectedCategory("")} onClearSubGroup={() => setSelectedSubGroup("")}
                                onClearStatusFilter={() => setStatusFilter("all")} onClearSelectionFilter={() => setSelectionFilter("all")}
                                onResetFilters={handleResetFilters} onToggleFilters={() => setFiltersOpen(prev => !prev)} onOpenUpload={() => setUploadOpen(true)}
                                onToggleMyFiles={myFiles.toggleMyFilesVisible} myFilesVisible={myFiles.myFilesVisible} myFilesCount={myFiles.myFilesCount}
                                reorderMode={reorderMode} onToggleReorderMode={() => setReorderMode(prev => !prev)}
                                onRefreshCatalog={() => void refreshCatalog()} isRefreshing={isCatalogLoading}
                                totalLayerCount={totalLayerCount} selectedCount={selectedNodes.size}
                                activeOnMapCount={activeOnMapCount} allActiveHidden={allActiveHidden}
                                onStatusFilterChange={setStatusFilter} onToggleAllActiveVisibility={handleToggleAllActiveVisibility}
                                onRemoveAllActive={handleRemoveAllActive} onClearSelection={clearSelection}
                            />
                        }
                        footer={
                            <AddLayerFooter
                                selectedCount={selectedNodes.size} isAdding={isAdding}
                                onAddFiles={() => void handleAddSelectedFiles()} onExit={() => void handleExit()}
                            />
                        }
                    >
                        <AddLayerCatalogTree
                            catalog={catalog} autoExpandAll={autoExpandAll} activeState={activeState} selectedNodes={selectedNodes}
                            onSelectLayer={toggleSelectLayer} onToggleSelectBatch={toggleSelectBatch} onAddLayer={node => void handleAddSingleLayer(node)}
                            onZoomLayer={handleZoom} onToggleLayerVisibility={handleToggleLayerVisibility} onToggleBatchVisibility={handleToggleBatchVisibility}
                            onRemoveLayer={handleRemoveLayer} onRemoveBatch={handleRemoveBatch}
                            onOpenSymbology={handleOpenSymbology} onUpdateLayerSettings={handleUpdateLayerSettings}
                            dirtyStyleNodeIds={dirtyStyleNodeIds} onSaveLayerStyle={handleSaveLayerStyle}
                            onUpdateMyFileShare={myFiles.handleUpdateMyFileShare} onDeleteMyFile={handleDeleteMyFileAndLayers}
                            onRenameMyFileLayer={handleRenameMyFileLayer} onEditMyFileGroup={handleEditMyFileGroup}
                            savingSessionIds={myFiles.savingSessionIds} onSaveSessionUploads={myFiles.saveSessionUploadsBatch}
                            newlyAddedIds={newlyAddedIds} onClearHighlight={clearNewlyAddedHighlight} reorderMode={reorderMode}
                            onMoveMainGroup={handleMoveMainGroup} onMoveSubGroup={handleMoveSubGroup} onMoveLayer={handleMoveLayer}
                        />
                    </SidebarPanel>
                )}

                <BusyOverlay
                    open={isAdding || Boolean(savingStyleLabel) || myFiles.savingSessionIds.size > 0}
                    icon={savingStyleLabel || myFiles.savingSessionIds.size > 0 ? "save" : "layers"}
                    label={savingStyleLabel ? "Saving Style…" : myFiles.savingSessionIds.size > 0 ? "Saving to My Files…" : "Adding layers to map…"}
                    description={savingStyleLabel ? `Saving "${savingStyleLabel}" style to My Files` : myFiles.savingSessionIds.size > 0 ? "Persisting layer data to My Files" : `Adding ${addingCount || selectedNodes.size || 1} ${(addingCount || selectedNodes.size || 1) === 1 ? "layer" : "layers"}`}
                    progress={savingStyleLabel || myFiles.savingSessionIds.size > 0 ? undefined : Math.min(100, Math.max(8, Math.round(addingProgress)))}
                />
                <EmbeddedSymbologyPanel
                    open={Boolean(symbologyLayerId)} layerId={symbologyLayerId}
                    parentModel={model} onClose={() => setSymbologyLayerId(null)}
                />

                <AddLayerOverlays
                    filtersOpen={filtersOpen} allCategories={allCategories} allSubGroups={allSubGroups}
                    selectedCategory={selectedCategory} selectedSubGroup={selectedSubGroup}
                    statusFilter={statusFilter} selectionFilter={selectionFilter}
                    onCategoryChange={cat => { setSelectedCategory(cat); setSelectedSubGroup(""); }}
                    onSubGroupChange={setSelectedSubGroup}
                    onStatusFilterChange={setStatusFilter} onSelectionFilterChange={setSelectionFilter}
                    onResetFilters={handleResetFilters} onCloseFilters={() => setFiltersOpen(false)}
                    uploadOpen={uploadOpen} onCloseUpload={() => setUploadOpen(false)}
                    uploadCategories={uploadCategories} existingFiles={myFiles.existingFileSummaries}
                    onLocateExistingFile={locateExistingMyFile} onLayersAdded={handleAddUploadedLayers}
                    onUploadError={handleNotifyError} toast={toast} onCloseToast={() => setToast(null)}
                />
            </Box>
        </LayoutElement>
    );
}

export default function CustomWidget(props: CustomWidgetProps): React.ReactElement {
    return (
        <VsuiThemeProvider textScale="compact">
            <ErrorBoundary
                title="Add Layer failed to load"
                description="An unexpected error occurred while rendering the Add Layer panel."
            >
                <CustomWidgetView {...props} />
            </ErrorBoundary>
        </VsuiThemeProvider>
    );
}
