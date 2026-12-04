import { Icon, IconButton, SPACE } from "@geosynk/vsw-ui";
import { Stack } from "@mui/material";
import { LayersMinus } from "lucide-react";
import * as React from "react";

import type { LayerNode } from "../../../types/addLayer";
import type { MyFileShareScope } from "../../../types/myFiles";
import type { LayerSettingsPatch } from "../../../types/upload";
import { AddLayerReorderControls } from "./AddLayerReorderControls";
import { UploadedLayerSymbologyControl } from "./UploadedLayerSymbologyControl";
import { MyFileDeleteControl } from "./myFiles/MyFileDeleteControl";
import { MyFileSaveControl } from "./myFiles/MyFileSaveControl";
import { MyFileShareControl } from "./myFiles/MyFileShareControl";

interface Props {
    node: LayerNode;
    isSelected: boolean;
    isOnMap: boolean;
    isHiddenOnMap: boolean;
    reorderMode: boolean;
    canMoveUp: boolean;
    canMoveDown: boolean;
    onMove?: (direction: "up" | "down") => void;
    savingSessionIds?: Set<string>;
    onSaveSessionUploads?: (sessionIds: string[]) => Promise<void>;
    onUpdateMyFileShare?: (recordId: string, scope: MyFileShareScope, sharedWith: string[]) => Promise<void>;
    onDeleteMyFile?: (recordId: string) => Promise<void>;
    onOpenSymbology?: (node: LayerNode) => Promise<boolean>;
    onUpdateLayerSettings?: (node: LayerNode, patch: LayerSettingsPatch) => void;
    onZoomLayer: (node: LayerNode) => void;
    onToggleLayerVisibility: (node: LayerNode) => void;
    onRemoveLayer: (node: LayerNode) => void;
}

export function AddLayerLeafActions({
    node,
    isSelected,
    isOnMap,
    isHiddenOnMap,
    reorderMode,
    canMoveUp,
    canMoveDown,
    onMove,
    savingSessionIds,
    onSaveSessionUploads,
    onUpdateMyFileShare,
    onDeleteMyFile,
    onOpenSymbology,
    onUpdateLayerSettings,
    onZoomLayer,
    onToggleLayerVisibility,
    onRemoveLayer,
}: Props): React.ReactElement {
    return (
        <Stack direction="row" spacing={SPACE.none} alignItems="center">
            {reorderMode && onMove && (
                <AddLayerReorderControls
                    canMoveUp={canMoveUp}
                    canMoveDown={canMoveDown}
                    onMoveUp={() => onMove("up")}
                    onMoveDown={() => onMove("down")}
                />
            )}
            {node.isUnsavedUpload && node.sessionUploadId && (
                <MyFileSaveControl
                    sessionIds={[node.sessionUploadId]}
                    savingSessionIds={savingSessionIds}
                    onSaveSessionUploads={onSaveSessionUploads}
                    label={node.title}
                />
            )}
            {onUpdateMyFileShare && (
                <MyFileShareControl node={node} onUpdateShare={onUpdateMyFileShare} />
            )}
            {!isOnMap && <MyFileDeleteControl node={node} onDeleteMyFile={onDeleteMyFile} />}
            {isOnMap && (
                <UploadedLayerSymbologyControl
                    node={node}
                    onOpenSymbology={onOpenSymbology}
                    onUpdateSettings={onUpdateLayerSettings}
                />
            )}
            {isSelected && !isOnMap && (
                <Icon name="check" size="sm" title="Selected" />
            )}
            {isOnMap && (
                <>
                    <IconButton
                        size="sm"
                        icon="zoomTo"
                        label={`Zoom to ${node.title}`}
                        onClick={() => onZoomLayer(node)}
                    />
                    <IconButton
                        size="sm"
                        className={!isHiddenOnMap ? "addlayer-eye-visible" : undefined}
                        icon={isHiddenOnMap ? "hide" : "show"}
                        label={
                            isHiddenOnMap
                                ? `Show ${node.title} on map`
                                : `Hide ${node.title} on map`
                        }
                        onClick={() => onToggleLayerVisibility(node)}
                    />
                    <IconButton
                        size="sm"
                        variant="ghost-danger"
                        icon={<LayersMinus size={16} />}
                        label="Remove from map"
                        onClick={() => onRemoveLayer(node)}
                    />
                </>
            )}
        </Stack>
    );
}
