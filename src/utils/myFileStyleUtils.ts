import LabelClass from "@arcgis/core/layers/support/LabelClass";
import { fromJSON as rendererFromJSON } from "@arcgis/core/renderers/support/jsonUtils";

import type { MyFileRecord, SavedLayerStyle } from "../types/myFiles";

export function extractLiveLayerStyle(layer: any): SavedLayerStyle | null {
    if (!layer) return null;
    const style: SavedLayerStyle = {};
    if (typeof layer.renderer?.toJSON === "function") {
        style.rendererJson = layer.renderer.toJSON();
    }
    if (typeof layer.opacity === "number") {
        style.opacity = layer.opacity;
    }
    if (typeof layer.labelsVisible === "boolean") {
        style.labelsVisible = layer.labelsVisible;
    }
    if (Array.isArray(layer.labelingInfo) && layer.labelingInfo.length > 0) {
        const list = layer.labelingInfo
            .map((lc: any) => (typeof lc?.toJSON === "function" ? lc.toJSON() : null))
            .filter(Boolean);
        if (list.length > 0) style.labelingInfoJson = list;
    }
    if (
        !style.rendererJson &&
        style.opacity === undefined &&
        style.labelsVisible === undefined &&
        !style.labelingInfoJson
    ) {
        return null;
    }
    return style;
}

export function applySavedStyleToLayer(layer: any, style?: SavedLayerStyle): void {
    if (!layer || !style) return;
    if (style.rendererJson) {
        try {
            const renderer = rendererFromJSON(style.rendererJson);
            if (renderer) layer.renderer = renderer;
        } catch { /* keep default renderer */ }
    }
    if (typeof style.opacity === "number") {
        layer.opacity = Math.max(0, Math.min(1, style.opacity));
    }
    if (typeof style.labelsVisible === "boolean") {
        layer.labelsVisible = style.labelsVisible;
    }
    if (Array.isArray(style.labelingInfoJson) && style.labelingInfoJson.length > 0) {
        try {
            layer.labelingInfo = style.labelingInfoJson.map(j => LabelClass.fromJSON(j));
        } catch { /* keep default labels */ }
    }
}

export function applySavedStylesToRehydratedLayers(layers: any[], record: MyFileRecord): void {
    const itemConfigs = record.payload.kind !== "cad-cached" ? record.payload.itemConfigs : undefined;
    const firstConfigStyle = itemConfigs ? Object.values(itemConfigs)[0]?.savedStyle : undefined;
    for (const layer of layers) {
        const subCfg = layer?.title ? itemConfigs?.[layer.title] : undefined;
        const resolved = subCfg?.savedStyle || record.payload.savedStyle || (layers.length === 1 ? firstConfigStyle : undefined);
        applySavedStyleToLayer(layer, resolved);
        if (subCfg?.displayName?.trim()) layer.title = subCfg.displayName.trim();
    }
}
