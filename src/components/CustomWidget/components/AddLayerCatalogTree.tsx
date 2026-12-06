import { COLOR, GroupTree, ListRow, SPACE, StatusBadge, type TreeGroup } from "@geosynk/vsw-ui";
import { Box, Divider, Stack } from "@mui/material";
import * as React from "react";

import { useAutoExpandTreePaths } from "../../../hooks/useAutoExpandTreePaths";
import { usePersistedTreeExpansion } from "../../../hooks/usePersistedTreeExpansion";

import { formatUserFullName } from "../../../services/myFilesGroupUsersService";
import type { ActiveLayerMapState, LayerNode, MainGroupNode, SubGroupNode } from "../../../types/addLayer";
import type { MyFileSharePermissions, MyFileShareScope } from "../../../types/myFiles";
import type { LayerSettingsPatch } from "../../../types/upload";
import { isNodeActiveOnMap, isNodeHiddenOnMap } from "../../../utils/addLayerActiveState";
import { AddLayerGroupActions } from "./AddLayerGroupActions";
import { resolveGroupIcon } from "./AddLayerGroupIcon";
import { AddLayerLeafActions } from "./AddLayerLeafActions";
import { findEditableMyFileGroup, MyFileGroupEditDialog, type EditableMyFileGroup } from "./myFiles/MyFileGroupEditDialog";
import { renderCompactFileFormatIcon } from "./upload/FileTypeIcon";

interface Props {
    catalog: MainGroupNode[];
    autoExpandAll: boolean;
    activeState: ActiveLayerMapState;
    selectedNodes: Map<string, LayerNode>;
    onSelectLayer: (node: LayerNode) => void;
    onAddLayer?: (node: LayerNode) => void;
    onToggleSelectBatch: (nodes: LayerNode[]) => void;
    onZoomLayer: (node: LayerNode) => void;
    onToggleLayerVisibility: (node: LayerNode) => void;
    onToggleBatchVisibility: (nodes: LayerNode[]) => void;
    onRemoveLayer: (node: LayerNode) => void;
    onRemoveBatch: (nodes: LayerNode[]) => void;
    onOpenSymbology?: (node: LayerNode) => Promise<boolean>;
    onUpdateLayerSettings?: (node: LayerNode, patch: LayerSettingsPatch) => void;
    dirtyStyleNodeIds?: Set<string>;
    onSaveLayerStyle?: (node: LayerNode) => Promise<void>;
    onUpdateMyFileShare?: (recordId: string, scope: MyFileShareScope, sharedWith: string[], permissions?: MyFileSharePermissions) => Promise<void>;
    onDeleteMyFile?: (recordId: string) => Promise<void>;
    onRenameMyFileLayer?: (node: LayerNode, nextTitle: string) => Promise<void>;
    onEditMyFileGroup?: (target: EditableMyFileGroup, nextName: string, nextIconKey?: string) => Promise<void>;
    savingSessionIds?: Set<string>;
    onSaveSessionUploads?: (sessionIds: string[]) => Promise<void>;
    newlyAddedIds?: Set<string>;
    onClearHighlight?: () => void;
    reorderMode?: boolean;
    onMoveMainGroup?: (groupKey: string, direction: "up" | "down") => void;
    onMoveSubGroup?: (parentKey: string, subKey: string, direction: "up" | "down") => void;
    onMoveLayer?: (parentKey: string, layerId: string, direction: "up" | "down") => void;
}

const collectSubGroupLayers = (sub: SubGroupNode): LayerNode[] => [
    ...sub.layers,
    ...(sub.subGroups?.flatMap(collectSubGroupLayers) || []),
];
const collectGroupLayers = (group: MainGroupNode): LayerNode[] => [
    ...group.directLayers,
    ...group.subGroups.flatMap(collectSubGroupLayers),
];

export function AddLayerCatalogTree({
    catalog, autoExpandAll, activeState, selectedNodes, onSelectLayer, onAddLayer,
    onToggleSelectBatch, onZoomLayer, onToggleLayerVisibility, onToggleBatchVisibility,
    onRemoveLayer, onRemoveBatch, onOpenSymbology, onUpdateLayerSettings, dirtyStyleNodeIds, onSaveLayerStyle, onUpdateMyFileShare, onDeleteMyFile,
    onRenameMyFileLayer, onEditMyFileGroup,
    savingSessionIds, onSaveSessionUploads, newlyAddedIds, onClearHighlight,
    reorderMode = false, onMoveMainGroup, onMoveSubGroup, onMoveLayer,
}: Props): React.ReactElement {
    const layerParentMeta = React.useMemo(() => {
        const meta = new Map<string, { parentKey: string; canMoveUp: boolean; canMoveDown: boolean }>();
        const registerParent = (parentKey: string, subGroups: SubGroupNode[], layers: LayerNode[], childOrder?: string[]) => {
            const order = childOrder?.length ? childOrder : [...subGroups.map(s => s.key), ...layers.map(l => l.id)];
            const idxMap = new Map(order.map((k, idx) => [k, idx] as const));
            const total = order.length;
            layers.forEach((l, fallbackIdx) => {
                const pos = idxMap.get(l.id) ?? fallbackIdx;
                meta.set(l.id, { parentKey, canMoveUp: pos > 0, canMoveDown: pos < total - 1 });
            });
            subGroups.forEach((s, fallbackIdx) => {
                const pos = idxMap.get(s.key) ?? fallbackIdx;
                meta.set(s.key, { parentKey, canMoveUp: pos > 0, canMoveDown: pos < total - 1 });
            });
        };
        const walkSub = (sub: SubGroupNode) => {
            registerParent(sub.key, sub.subGroups || [], sub.layers, sub.childOrder);
            sub.subGroups?.forEach(walkSub);
        };
        catalog.forEach(g => {
            registerParent(g.key, g.subGroups, g.directLayers, g.childOrder);
            g.subGroups.forEach(walkSub);
        });
        return meta;
    }, [catalog]);

    const buildNodeActions = React.useCallback(
        (
            title: string, allLayers: LayerNode[], isUploaded: boolean,
            canUp: boolean, canDown: boolean, onMove?: (dir: "up" | "down") => void,
            recordNode?: LayerNode, allowCategoryDelete?: boolean
        ) => {
            const activeLayers = allLayers.filter(l => isNodeActiveOnMap(l, activeState));
            const allHidden = activeLayers.length > 0 && activeLayers.every(l => isNodeHiddenOnMap(l, activeState));
            const selectedCount = allLayers.filter(l => selectedNodes.has(l.id)).length;
            const unsavedIds = Array.from(new Set(allLayers.filter(l => l.isUnsavedUpload && l.sessionUploadId).map(l => l.sessionUploadId!)));
            return (
                <AddLayerGroupActions
                    groupTitle={title} allLayers={allLayers} activeLayers={activeLayers}
                    isUploadedGroup={isUploaded} allHidden={allHidden} selectedCount={selectedCount}
                    unsavedSessionIds={unsavedIds} savingSessionIds={savingSessionIds}
                    onSaveSessionUploads={onSaveSessionUploads} recordNode={recordNode}
                    allowCategoryDelete={allowCategoryDelete}
                    onUpdateMyFileShare={onUpdateMyFileShare} onDeleteMyFile={onDeleteMyFile}
                    onToggleSelectBatch={onToggleSelectBatch} onToggleBatchVisibility={onToggleBatchVisibility}
                    onRemoveBatch={onRemoveBatch} reorderMode={reorderMode}
                    canMoveUp={canUp} canMoveDown={canDown} onMove={onMove}
                />
            );
        },
        [activeState, onDeleteMyFile, onRemoveBatch, onSaveSessionUploads, onToggleBatchVisibility, onToggleSelectBatch, onUpdateMyFileShare, reorderMode, savingSessionIds, selectedNodes]
    );

    const buildSubTreeGroup = React.useCallback(
        (sub: SubGroupNode, parentKey: string, idx: number, total: number): TreeGroup<LayerNode> => {
            const subMeta = layerParentMeta.get(sub.key);
            return {
                id: sub.key,
                label: sub.title,
                icon: resolveGroupIcon(sub.title, 1, sub.iconKey),
                count: sub.count,
                actions: buildNodeActions(
                    sub.title, collectSubGroupLayers(sub), sub.webMapId === "local-upload" || sub.mainGroup === "Uploaded Files",
                    subMeta ? subMeta.canMoveUp : idx > 0,
                    subMeta ? subMeta.canMoveDown : idx < total - 1,
                    onMoveSubGroup ? dir => onMoveSubGroup(parentKey, sub.key, dir) : undefined,
                    sub.myFileRecordNode, sub.mainGroup === "My Files" && !sub.myFileRecordNode
                ),
                groups: sub.subGroups?.map((nested, nIdx) => buildSubTreeGroup(nested, sub.key, nIdx, sub.subGroups?.length || 0)),
                items: sub.layers,
            };
        },
        [buildNodeActions, layerParentMeta, onMoveSubGroup]
    );

    const { myFilesTreeGroups, standardTreeGroups } = React.useMemo(() => {
        const myFilesList: TreeGroup<LayerNode>[] = [];
        const standardList: TreeGroup<LayerNode>[] = [];
        catalog.forEach((group, gIdx) => {
            const tg: TreeGroup<LayerNode> = {
                id: group.key,
                label: group.title,
                icon: resolveGroupIcon(group.title, 0, group.iconKey),
                count: group.count,
                actions: buildNodeActions(
                    group.title, collectGroupLayers(group), group.webMapId === "local-upload" || group.title === "Uploaded Files",
                    gIdx > 0, gIdx < catalog.length - 1, onMoveMainGroup ? dir => onMoveMainGroup(group.key, dir) : undefined
                ),
                groups: group.subGroups.map((sub, sIdx) => buildSubTreeGroup(sub, group.key, sIdx, group.subGroups.length)),
                items: group.directLayers,
            };
            if (group.webMapId === "my-files") myFilesList.push(tg);
            else standardList.push(tg);
        });
        return { myFilesTreeGroups: myFilesList, standardTreeGroups: standardList };
    }, [buildNodeActions, buildSubTreeGroup, catalog, onMoveMainGroup]);

    const treeContainerRef = React.useRef<HTMLDivElement>(null);
    const [editingLayerId, setEditingLayerId] = React.useState<string | null>(null);
    const [editingGroup, setEditingGroup] = React.useState<EditableMyFileGroup | null>(null);
    usePersistedTreeExpansion(treeContainerRef, catalog, autoExpandAll);
    useAutoExpandTreePaths(treeContainerRef, catalog, newlyAddedIds);
    const treeKey = autoExpandAll ? "open" : "closed";

    const handleMyFilesGroupDoubleClick = React.useCallback((e: React.MouseEvent<HTMLElement>) => {
        if (!onEditMyFileGroup) return;
        const header = (e.target as HTMLElement | null)?.closest(".vsui-tree-header[data-branched='true']");
        const label = header?.querySelector(".vsui-tree-label")?.textContent?.trim();
        const found = label ? findEditableMyFileGroup(catalog, label) : null;
        if (found) { e.stopPropagation(); setEditingGroup(found); }
    }, [catalog, onEditMyFileGroup]);

    const renderLeafRow = React.useCallback((node: LayerNode) => {
        const isSelected = selectedNodes.has(node.id);
        const isOnMap = isNodeActiveOnMap(node, activeState);
        const isHiddenOnMap = isNodeHiddenOnMap(node, activeState);
        const isNewlyAdded = Boolean(newlyAddedIds?.has(node.id));
        const canRename = Boolean(onRenameMyFileLayer && node.myFileId && node.isOwner !== false);
        const moveMeta = layerParentMeta.get(node.id);
        return (
            <ListRow
                size="sm" title={node.title} icon={node.fileFormat ? renderCompactFileFormatIcon(node.fileFormat) : undefined}
                selected={isOnMap || (isSelected && !isOnMap) || isNewlyAdded}
                editing={canRename && editingLayerId === node.id}
                onClick={isOnMap && !isNewlyAdded ? undefined : () => { onClearHighlight?.(); if (!isOnMap) onSelectLayer(node); }}
                onDoubleClick={canRename ? e => { e.stopPropagation(); setEditingLayerId(node.id); } : undefined}
                onRename={canRename ? next => { if (next.trim()) void onRenameMyFileLayer?.(node, next.trim()); } : undefined}
                onEditEnd={canRename ? () => setEditingLayerId(null) : undefined}
                badges={node.mainGroup === "Shared With Me" && node.owner && !node.canShare ? <StatusBadge label={formatUserFullName(node.owner)} tone="neutral" size="sm" /> : undefined}
                actions={
                    <AddLayerLeafActions
                        node={node} isSelected={isSelected} isOnMap={isOnMap} isHiddenOnMap={isHiddenOnMap}
                        reorderMode={reorderMode} canMoveUp={Boolean(moveMeta?.canMoveUp)} canMoveDown={Boolean(moveMeta?.canMoveDown)}
                        onMove={moveMeta && onMoveLayer ? dir => onMoveLayer(moveMeta.parentKey, node.id, dir) : undefined}
                        savingSessionIds={savingSessionIds} onSaveSessionUploads={onSaveSessionUploads}
                        onUpdateMyFileShare={onUpdateMyFileShare} onDeleteMyFile={onDeleteMyFile}
                        onOpenSymbology={onOpenSymbology} onUpdateLayerSettings={onUpdateLayerSettings}
                        isStyleDirty={Boolean(dirtyStyleNodeIds?.has(node.id))} onSaveLayerStyle={onSaveLayerStyle}
                        onAddLayer={onAddLayer} onZoomLayer={onZoomLayer} onToggleLayerVisibility={onToggleLayerVisibility} onRemoveLayer={onRemoveLayer}
                    />
                }
            />
        );
    }, [activeState, dirtyStyleNodeIds, editingLayerId, layerParentMeta, newlyAddedIds, onAddLayer, onClearHighlight, onDeleteMyFile, onMoveLayer, onOpenSymbology, onRemoveLayer, onRenameMyFileLayer, onSaveLayerStyle, onSaveSessionUploads, onSelectLayer, onToggleLayerVisibility, onUpdateLayerSettings, onUpdateMyFileShare, onZoomLayer, reorderMode, savingSessionIds, selectedNodes]);

    return (
        <Box
            ref={treeContainerRef}
            sx={{
                "& .vsui-tree-header > .MuiStack-root": { paddingRight: 0 }, "& .vsui-tree-end": { paddingLeft: 0, gap: 0.5 }, "& .vsui-tree-count": { minWidth: "auto", paddingLeft: 0.5 },
                "& .vsui-tree-header .MuiIconButton-root.vsui-size-sm, & .vsui-list-row .MuiIconButton-root.vsui-size-sm": { width: 22, height: 22, p: 0, "& svg": { width: 14, height: 14 } },
                "& .vsui-tree-header .MuiButton-root.vsui-size-sm": { minWidth: 0, height: 22, px: 0.5, py: 0, gap: 0.5, display: "inline-flex", alignItems: "center", "& .MuiButton-startIcon": { m: 0, display: "inline-flex", alignItems: "center" }, "& svg": { width: 14, height: 14 } },
                "& .addlayer-myfiles-section .vsui-tree-category .vsui-tree-header[data-top='true']": {
                    // vertigis-rule-disable NO_COSMETIC_SX -- user-requested distinct tinted highlight for My Files and Shared With Me main group headers
                    backgroundColor: `color-mix(in srgb, ${COLOR.status.info.solid} 16%, ${COLOR.surface.primary})`, border: `1px solid ${COLOR.status.info.border}`,
                    // vertigis-rule-disable NO_COSMETIC_SX -- distinct hover tint for My Files and Shared With Me headers
                    "&:hover": { backgroundColor: `color-mix(in srgb, ${COLOR.status.info.solid} 24%, ${COLOR.surface.primary})` },
                },
            }}
        >
            <Stack spacing={SPACE.xs}>
                {myFilesTreeGroups.length > 0 && (
                    <>
                        <Box className="addlayer-myfiles-section" onDoubleClick={handleMyFilesGroupDoubleClick}>
                            <GroupTree<LayerNode> key={`mf-${treeKey}`} variant="category" label="My Files and Shared layers" defaultOpen={autoExpandAll ? "all" : "none"} groups={myFilesTreeGroups} itemKey={item => item.id} renderItem={renderLeafRow} />
                        </Box>
                        {standardTreeGroups.length > 0 && <Divider />}
                    </>
                )}
                {standardTreeGroups.length > 0 && (
                    <GroupTree<LayerNode> key={treeKey} variant="category" label="AddLayer catalog tree view" defaultOpen={autoExpandAll ? "all" : "none"} groups={standardTreeGroups} itemKey={item => item.id} renderItem={renderLeafRow} />
                )}
            </Stack>
            {onEditMyFileGroup && <MyFileGroupEditDialog target={editingGroup} onClose={() => setEditingGroup(null)} onSave={onEditMyFileGroup} />}
        </Box>
    );
}
