import { Button, Icon, IconButton, SPACE } from "@geosynk/vsw-ui";
import { Stack, Tooltip } from "@mui/material";
import { CircleCheck, CircleDashed, LayersMinus } from "lucide-react";
import * as React from "react";

import type { LayerNode } from "../../../types/addLayer";
import type { MyFileSharePermissions, MyFileShareScope } from "../../../types/myFiles";
import { AddLayerReorderControls } from "./AddLayerReorderControls";
import { MyFileDeleteControl } from "./myFiles/MyFileDeleteControl";
import { MyFileSaveControl } from "./myFiles/MyFileSaveControl";
import { MyFileShareControl } from "./myFiles/MyFileShareControl";

interface Props {
    groupTitle: string;
    allLayers: LayerNode[];
    activeLayers: LayerNode[];
    isUploadedGroup: boolean;
    allHidden: boolean;
    selectedCount: number;
    unsavedSessionIds: string[];
    savingSessionIds?: Set<string>;
    onSaveSessionUploads?: (sessionIds: string[]) => Promise<void>;
    recordNode?: LayerNode;
    allowCategoryDelete?: boolean;
    onUpdateMyFileShare?: (recordId: string, scope: MyFileShareScope, sharedWith: string[], permissions?: MyFileSharePermissions) => Promise<void>;
    onDeleteMyFile?: (recordId: string) => Promise<void>;
    onToggleSelectBatch: (nodes: LayerNode[]) => void;
    onToggleBatchVisibility: (nodes: LayerNode[]) => void;
    onRemoveBatch: (nodes: LayerNode[]) => void;
    reorderMode?: boolean;
    canMoveUp?: boolean;
    canMoveDown?: boolean;
    onMove?: (direction: "up" | "down") => void;
}

export function AddLayerGroupActions({
    groupTitle,
    allLayers,
    activeLayers,
    isUploadedGroup,
    allHidden,
    selectedCount,
    unsavedSessionIds,
    savingSessionIds,
    onSaveSessionUploads,
    recordNode,
    allowCategoryDelete = false,
    onUpdateMyFileShare,
    onDeleteMyFile,
    onToggleSelectBatch,
    onToggleBatchVisibility,
    onRemoveBatch,
    reorderMode = false,
    canMoveUp = false,
    canMoveDown = false,
    onMove,
}: Props): React.ReactElement {
    const activeCount = isUploadedGroup
        ? Math.max(activeLayers.length, allLayers.length)
        : activeLayers.length;

    const deletableRecordIds = React.useMemo(() => {
        if (!allowCategoryDelete || recordNode) return [];
        const ids = new Set<string>();
        for (const layer of allLayers) {
            if (layer.myFileId && (layer.canDelete ?? (layer.isOwner || layer.isUnsavedUpload))) {
                ids.add(layer.myFileId);
            }
        }
        return Array.from(ids);
    }, [allLayers, allowCategoryDelete, recordNode]);

    return (
        <Stack direction="row" alignItems="center" spacing={SPACE.xs} onClick={e => e.stopPropagation()}>
            {reorderMode && onMove && (
                <AddLayerReorderControls
                    canMoveUp={canMoveUp}
                    canMoveDown={canMoveDown}
                    onMoveUp={() => onMove("up")}
                    onMoveDown={() => onMove("down")}
                />
            )}

            {unsavedSessionIds.length > 0 && (
                <MyFileSaveControl
                    sessionIds={unsavedSessionIds}
                    savingSessionIds={savingSessionIds}
                    onSaveSessionUploads={onSaveSessionUploads}
                    label={groupTitle}
                />
            )}

            {recordNode && onUpdateMyFileShare && (
                <MyFileShareControl node={recordNode} onUpdateShare={onUpdateMyFileShare} />
            )}

            {recordNode && activeLayers.length === 0 && (
                <MyFileDeleteControl node={recordNode} onDeleteMyFile={onDeleteMyFile} />
            )}

            {!recordNode && deletableRecordIds.length > 0 && (
                <MyFileDeleteControl
                    recordIds={deletableRecordIds}
                    groupTitle={groupTitle}
                    onDeleteMyFile={onDeleteMyFile}
                />
            )}

            {activeCount > 0 && (
                <>
                    <Tooltip
                        title={allHidden ? `Show ${groupTitle} layers on map` : `Hide ${groupTitle} layers on map`}
                    >
                        <Button
                            size="sm"
                            variant="ghost"
                            className={!allHidden ? "addlayer-eye-visible" : undefined}
                            icon={<Icon name={allHidden ? "hide" : "show"} size="sm" />}
                            onClick={e => {
                                e.stopPropagation();
                                onToggleBatchVisibility(activeLayers.length > 0 ? activeLayers : allLayers);
                            }}
                        >
                            {activeCount}
                        </Button>
                    </Tooltip>
                    <IconButton
                        size="sm"
                        variant="ghost-danger"
                        icon={<LayersMinus size={16} />}
                        label="Remove from map"
                        onClick={e => {
                            e.stopPropagation();
                            onRemoveBatch(isUploadedGroup ? allLayers : activeLayers);
                        }}
                    />
                </>
            )}

            {allLayers.length > 0 &&
                (selectedCount > 0 ? (
                    <Tooltip title={`${selectedCount} selected in ${groupTitle} (click to toggle)`}>
                        <Button
                            size="sm"
                            variant="secondary"
                            icon={<CircleCheck size={14} />}
                            onClick={e => {
                                e.stopPropagation();
                                onToggleSelectBatch(allLayers);
                            }}
                        >
                            {selectedCount}
                        </Button>
                    </Tooltip>
                ) : (
                    <IconButton
                        size="sm"
                        icon={<CircleDashed size={16} />}
                        label={`Select all in ${groupTitle}`}
                        onClick={e => {
                            e.stopPropagation();
                            onToggleSelectBatch(allLayers);
                        }}
                    />
                ))}
        </Stack>
    );
}
