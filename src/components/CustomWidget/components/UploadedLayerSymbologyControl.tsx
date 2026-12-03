import { IconButton } from "@geosynk/vsw-ui";
import * as React from "react";

import type { LayerNode } from "../../../types/addLayer";
import type { LayerSettingsPatch } from "../../../types/upload";
import { LayerSettingsPopover } from "./upload/LayerSettingsPopover";

interface Props {
    node: LayerNode;
    onOpenSymbology?: (node: LayerNode) => Promise<boolean>;
    onUpdateSettings?: (node: LayerNode, patch: LayerSettingsPatch) => void;
}

export function UploadedLayerSymbologyControl({
    node,
    onOpenSymbology,
    onUpdateSettings,
}: Props): React.ReactElement | null {
    const [anchorEl, setAnchorEl] = React.useState<HTMLElement | null>(null);
    const canOpenInline = Boolean(node.geometryType && node.symbology && onUpdateSettings);
    const canOpenExternal = Boolean(onOpenSymbology && node.geometryType !== "raster");
    if (!canOpenExternal && !canOpenInline) return null;

    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        const target = e.currentTarget;
        if (canOpenExternal && onOpenSymbology) {
            void onOpenSymbology(node).then(opened => {
                if (!opened && canOpenInline) {
                    setAnchorEl(target);
                }
            });
            return;
        }
        if (canOpenInline) {
            setAnchorEl(target);
        }
    };

    return (
        <>
            <IconButton
                size="sm"
                icon="settings"
                selected={Boolean(node.labelConfig?.enabled)}
                label={`Settings for ${node.title}`}
                onClick={handleClick}
            />
            {canOpenInline && node.geometryType && node.symbology && onUpdateSettings && (
                <LayerSettingsPopover
                    anchorEl={anchorEl}
                    geometryType={node.geometryType}
                    layerName={node.title}
                    availableFields={node.availableFields || []}
                    displayField={node.displayField}
                    identifyTitle={node.identifyTitle}
                    symbology={node.symbology}
                    labelConfig={node.labelConfig}
                    allowRename={false}
                    onChange={patch => onUpdateSettings(node, patch)}
                    onClose={() => setAnchorEl(null)}
                />
            )}
        </>
    );
}
