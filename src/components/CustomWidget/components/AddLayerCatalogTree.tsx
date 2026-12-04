import { COLOR, GroupTree, ListRow, SPACE, StatusBadge, useIsDarkTheme, type TreeGroup } from "@geosynk/vsw-ui";
import { Box, Stack } from "@mui/material";
import * as React from "react";

import { useAutoExpandTreePaths } from "../../../hooks/useAutoExpandTreePaths";
import { usePersistedTreeExpansion } from "../../../hooks/usePersistedTreeExpansion";

import { formatUserFullName } from "../../../services/myFilesGroupUsersService";
import type { ActiveLayerMapState, LayerNode, MainGroupNode, SubGroupNode } from "../../../types/addLayer";
import type { MyFileShareScope } from "../../../types/myFiles";
import type { LayerSettingsPatch } from "../../../types/upload";
import { isNodeActiveOnMap, isNodeHiddenOnMap } from "../../../utils/addLayerActiveState";
import { AddLayerGroupActions } from "./AddLayerGroupActions";
import { resolveGroupIcon } from "./AddLayerGroupIcon";
import { AddLayerLeafActions } from "./AddLayerLeafActions";
import { renderCompactFileFormatIcon } from "./upload/FileTypeIcon";

interface Props {
    catalog: MainGroupNode[];
    autoExpandAll: boolean;
    activeState: ActiveLayerMapState;
    selectedNodes: Map<string, LayerNode>;
    onSelectLayer: (node: LayerNode) => void;
    onToggleSelectBatch: (nodes: LayerNode[]) => void;
    onZoomLayer: (node: LayerNode) => void;
    onToggleLayerVisibility: (node: LayerNode) => void;
    onToggleBatchVisibility: (nodes: LayerNode[]) => void;
    onRemoveLayer: (node: LayerNode) => void;
    onRemoveBatch: (nodes: LayerNode[]) => void;
    onOpenSymbology?: (node: LayerNode) => Promise<boolean>;
    onUpdateLayerSettings?: (node: LayerNode, patch: LayerSettingsPatch) => void;
    onUpdateMyFileShare?: (recordId: string, scope: MyFileShareScope, sharedWith: string[]) => Promise<void>;
    onDeleteMyFile?: (recordId: string) => Promise<void>;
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
    catalog, autoExpandAll, activeState, selectedNodes, onSelectLayer,
    onToggleSelectBatch, onZoomLayer, onToggleLayerVisibility, onToggleBatchVisibility,
    onRemoveLayer, onRemoveBatch, onOpenSymbology, onUpdateLayerSettings, onUpdateMyFileShare, onDeleteMyFile,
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

    const treeGroups = React.useMemo<TreeGroup<LayerNode>[]>(
        () => catalog.map((group, gIdx) => ({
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
        })),
        [buildNodeActions, buildSubTreeGroup, catalog, onMoveMainGroup]
    );

    const isDark = useIsDarkTheme();
    const treeContainerRef = React.useRef<HTMLDivElement>(null);
    usePersistedTreeExpansion(treeContainerRef, catalog, autoExpandAll);
    useAutoExpandTreePaths(treeContainerRef, catalog, newlyAddedIds);
    const treeKey = autoExpandAll ? "open" : "closed";

    return (
        <Box
            ref={treeContainerRef}
            sx={{
                // vertigis-rule-disable NO_COSMETIC_SX -- user-requested hierarchical compact treeview typography (main > sub > layer)
                "& .vsui-tree-header[data-top='true'] .vsui-tree-label": { fontSize: "12px" },
                // vertigis-rule-disable NO_COSMETIC_SX -- subgroup label stepped smaller than main group
                "& .vsui-tree-header[data-branched='true'] .vsui-tree-label": { fontSize: "11px" },
                // vertigis-rule-disable NO_COSMETIC_SX -- leaf layer name stepped smaller than subgroup
                "& .vsui-list-row .MuiTypography-body2": { fontSize: "10.5px" },
                ...(isDark
                    ? {
                          "& .vsui-tree-header[data-top='true'] .vsui-panel-icon.MuiPaper-root": {
                              // vertigis-rule-disable NO_COSMETIC_SX -- user-requested dark-mode brand yellow main group icon tile
                              backgroundColor: COLOR.brand.banner, color: COLOR.brand.bannerText,
                          },
                          "& .vsui-tree-header[data-branched='true'] .vsui-panel-icon.MuiPaper-root": {
                              // vertigis-rule-disable NO_COSMETIC_SX -- user-requested dark-mode brand-tinted subgroup icon tile
                              backgroundColor: `color-mix(in srgb, ${COLOR.brand.banner} 18%, ${COLOR.surface.primary})`, color: COLOR.text.primary,
                          },
                      }
                    : {}),
                "& .vsui-tree-header .MuiIconButton-root.vsui-size-sm, & .vsui-list-row .MuiIconButton-root.vsui-size-sm": { width: 22, height: 24 },
                "& .vsui-tree-header .MuiButton-root.vsui-size-sm": {
                    height: 24, paddingInline: "3px",
                    // vertigis-rule-disable NO_COSMETIC_SX -- user-requested smaller counter number and lighter weight in tree rows
                    fontSize: "11px", fontWeight: 500,
                    "& .MuiButton-startIcon": { marginInlineEnd: "2px" },
                },
                "& .vsui-tree-header .MuiBadge-badge": {
                    // vertigis-rule-disable NO_COSMETIC_SX -- user-requested smaller selected item badge counter
                    fontSize: "10px", minWidth: 14, height: 14, paddingInline: "3px",
                },
                "& .vsui-tree-header > .MuiStack-root": { paddingRight: 0 },
                "& .vsui-tree-end": { paddingLeft: 0, gap: 0.5 },
                // vertigis-rule-disable NO_COSMETIC_SX -- match compact 11px counter size
                "& .vsui-tree-count": { minWidth: "auto", paddingLeft: 0.5, fontSize: "11px" },
            }}
        >
            <GroupTree<LayerNode>
                key={treeKey} variant="category" label="AddLayer catalog tree view"
                defaultOpen={autoExpandAll ? "all" : "none"}
                groups={treeGroups} itemKey={item => item.id}
            renderItem={node => {
                const isSelected = selectedNodes.has(node.id);
                const isOnMap = isNodeActiveOnMap(node, activeState);
                const isHiddenOnMap = isNodeHiddenOnMap(node, activeState);
                const isNewlyAdded = Boolean(newlyAddedIds?.has(node.id));
                const effectiveSelected = isSelected && !isOnMap;
                const moveMeta = layerParentMeta.get(node.id);

                return (
                    <ListRow
                        size="sm" title={node.title} icon={node.fileFormat ? renderCompactFileFormatIcon(node.fileFormat) : undefined}
                        selected={isOnMap || effectiveSelected || isNewlyAdded}
                        onClick={isOnMap && !isNewlyAdded ? undefined : () => { onClearHighlight?.(); if (!isOnMap) onSelectLayer(node); }}
                        badges={
                            node.mainGroup === "Shared With Me" && node.owner && !node.canShare ? (
                                <Stack direction="row" spacing={SPACE.xs} alignItems="center">
                                    <StatusBadge label={formatUserFullName(node.owner)} tone="neutral" size="sm" />
                                </Stack>
                            ) : undefined
                        }
                        actions={
                            <AddLayerLeafActions
                                node={node} isSelected={isSelected} isOnMap={isOnMap}
                                isHiddenOnMap={isHiddenOnMap}
                                reorderMode={reorderMode}
                                canMoveUp={Boolean(moveMeta?.canMoveUp)}
                                canMoveDown={Boolean(moveMeta?.canMoveDown)}
                                onMove={moveMeta && onMoveLayer ? dir => onMoveLayer(moveMeta.parentKey, node.id, dir) : undefined}
                                savingSessionIds={savingSessionIds} onSaveSessionUploads={onSaveSessionUploads}
                                onUpdateMyFileShare={onUpdateMyFileShare} onDeleteMyFile={onDeleteMyFile}
                                onOpenSymbology={onOpenSymbology}
                                onUpdateLayerSettings={onUpdateLayerSettings} onZoomLayer={onZoomLayer}
                                onToggleLayerVisibility={onToggleLayerVisibility} onRemoveLayer={onRemoveLayer}
                            />
                        }
                    />
                );
            }}
            />
        </Box>
    );
}
