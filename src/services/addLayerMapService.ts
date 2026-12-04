/**
 * Map Layer Management Service for AddLayer Component.
 * Integrates directly with VertiGIS MapModel, ArcGIS GroupLayers, and Hybrid Graphic/Feature Layers.
 */

import Extent from "@arcgis/core/geometry/Extent";
import type FeatureLayer from "@arcgis/core/layers/FeatureLayer";
import GroupLayer from "@arcgis/core/layers/GroupLayer";
import type Layer from "@arcgis/core/layers/Layer";
import type { MapModel } from "@vertigis/web/mapping";

import { createHybridMapLayer, fetchLayerCountAndExtent3857 } from "./addLayerGraphicHelper";
import { getPortalToken, resolveLayerSpec } from "./addLayerPortalService";
import { computeGraphicsExtent } from "./addLayerUploadGeometry";
import { projectExtentTo3857 } from "../utils/extentUtils";
import { buildLabelingInfoFromConfig, buildRendererFromSymbology } from "../utils/symbologyUtils";
import { collectActiveLayerState, findLayerOnEsriMap } from "../utils/addLayerActiveState";
import type { ActiveLayerMapState, LayerNode } from "../types/addLayer";
import type { LayerSettingsPatch } from "../types/upload";

export function getEsriMap(mapModel: MapModel): any {
    return (mapModel as any)?.map || mapModel?.view?.map;
}

export function findOrCreateGroupLayer(parent: any, title: string): GroupLayer {
    const layers = parent.layers;
    const normTitle = title.trim().toLowerCase();
    const existing = layers?.find?.(
        (l: Layer) => l.type === "group" && Boolean((l as any).__addLayerManaged) && l.title?.trim().toLowerCase() === normTitle
    );
    if (existing) return existing as GroupLayer;
    const newGroup = new GroupLayer({ title, listMode: "show", visibilityMode: "independent", visible: true });
    (newGroup as any).__addLayerManaged = true;
    if (typeof parent.add === "function") parent.add(newGroup);
    else if (layers?.add) layers.add(newGroup);
    return newGroup;
}

export function findLayerOnMap(mapModel: MapModel, target: LayerNode | string): Layer | null {
    return findLayerOnEsriMap(getEsriMap(mapModel), target);
}

export function normalizeZoomExtent(ext: Extent): Extent {
    const minSpan = 250;
    let { xmin, xmax, ymin, ymax } = ext;
    const spanX = Math.abs(xmax - xmin);
    const spanY = Math.abs(ymax - ymin);
    if (spanX < minSpan) { const d = (minSpan - spanX) / 2; xmin -= d; xmax += d; }
    if (spanY < minSpan) { const d = (minSpan - spanY) / 2; ymin -= d; ymax += d; }
    return new Extent({ xmin, ymin, xmax, ymax, spatialReference: ext.spatialReference || { wkid: 3857 } }).expand(1.25);
}

export async function zoomToExtentSafely(mapModel: any, ext: Extent): Promise<void> {
    if (!ext) return;
    const target = normalizeZoomExtent(ext);
    if (!target) return;
    try { if (mapModel?.view?.goTo) { await (mapModel.view as any).goTo(target, { duration: 750 }); return; } } catch { /* View interrupted */ }
    try { if (typeof mapModel?.zoomTo === "function") await mapModel.zoomTo(target); } catch { /* Fallback */ }
}

async function getLayerExtent3857(layer: Layer, node?: LayerNode): Promise<Extent | null> {
    const cached = (layer as any)?.__cachedExtent3857 as Extent | undefined;
    if (cached) {
        const projCached = await projectExtentTo3857(cached);
        if (projCached) { (layer as any).__cachedExtent3857 = projCached; return projCached; }
        return cached;
    }

    if ((layer as any).source) {
        const src = (layer as any).source;
        const arr = typeof src.toArray === "function" ? src.toArray() : Array.isArray(src) ? src : null;
        if (arr && arr.length > 0) {
            const computed = computeGraphicsExtent(arr);
            if (computed) { (layer as any).__cachedExtent3857 = computed; return computed; }
        }
    }

    const sourceUrl = (layer as any)?.__sourceUrl || (layer as FeatureLayer)?.url;
    const whereClause = (layer as any)?.__whereClause || (layer as FeatureLayer)?.definitionExpression || "1=1";
    if (sourceUrl) {
        try {
            const { extent3857 } = await fetchLayerCountAndExtent3857(sourceUrl, whereClause, await getPortalToken());
            if (extent3857) { (layer as any).__cachedExtent3857 = extent3857; return extent3857; }
        } catch { /* Fallback */ }
    }

    if (node && node.webMapId !== "local-upload") {
        try {
            const [token, spec] = await Promise.all([getPortalToken(), node.spec ? Promise.resolve(node.spec) : resolveLayerSpec(node.webMapId, node.title)]);
            const { extent3857 } = await fetchLayerCountAndExtent3857(spec.url, spec.layerDefinition?.definitionExpression || "1=1", token);
            if (extent3857) { (layer as any).__cachedExtent3857 = extent3857; return extent3857; }
        } catch { /* Fallback */ }
    }

    if (typeof (layer as any).queryExtent === "function") {
        try {
            const res = await (layer as any).queryExtent();
            const proj = await projectExtentTo3857(res?.extent);
            if (proj) { (layer as any).__cachedExtent3857 = proj; return proj; }
        } catch { /* Fallback */ }
    }
    const projFull = await projectExtentTo3857(layer.fullExtent);
    if (projFull) { (layer as any).__cachedExtent3857 = projFull; return projFull; }
    return layer.fullExtent || null;
}

export async function addLayerToMap(mapModel: MapModel, node: LayerNode, token?: string, portalUrl?: string, tokenUrl?: string): Promise<Layer> {
    const map = getEsriMap(mapModel);
    if (!map) throw new Error("Map view is not available.");
    const existing = findLayerOnMap(mapModel, node);
    if (existing) { existing.visible = true; return existing; }

    const [currentToken, spec] = await Promise.all([
        token !== undefined ? Promise.resolve(token) : getPortalToken(false, portalUrl, tokenUrl),
        node.spec ? Promise.resolve(node.spec) : resolveLayerSpec(node.webMapId, node.title, portalUrl),
    ]);
    const hybridLayer = await createHybridMapLayer(node, spec, currentToken);
    (hybridLayer as any).__addLayerNodeId = node.id;
    (hybridLayer as any).__addLayerManaged = true;
    const mainGroup = findOrCreateGroupLayer(map, node.mainGroup);
    mainGroup.visible = true;

    const targetParent = node.subGroup ? findOrCreateGroupLayer(mainGroup, node.subGroup) : mainGroup;
    if ("visible" in targetParent) (targetParent as GroupLayer).visible = true;
    if (typeof targetParent.add === "function") targetParent.add(hybridLayer);
    else if (targetParent.layers?.add) targetParent.layers.add(hybridLayer);
    return hybridLayer;
}

export async function addLayersToMap(
    mapModel: MapModel, nodes: LayerNode[], token?: string,
    onProgress?: (completed: number, total: number) => void, portalUrl?: string, tokenUrl?: string
): Promise<Layer[]> {
    const currentToken = token !== undefined ? token : await getPortalToken(false, portalUrl, tokenUrl);
    let completed = 0;
    const total = nodes.length;

    const results = await Promise.allSettled(
        nodes.map(async node => {
            const layer = await addLayerToMap(mapModel, node, currentToken, portalUrl, tokenUrl);
            completed += 1;
            onProgress?.(completed, total);
            return layer;
        })
    );
    const addedLayers = results.filter((r): r is PromiseFulfilledResult<Layer> => r.status === "fulfilled").map(r => r.value);
    if (addedLayers.length > 0 && mapModel) {
        try {
            const extents = await Promise.all(addedLayers.map((l, idx) => getLayerExtent3857(l, nodes[idx])));
            let combinedExtent: Extent | null = null;
            for (const ext of extents) {
                if (!ext) continue;
                if (!combinedExtent) {
                    combinedExtent = ext.clone();
                } else if (combinedExtent.spatialReference?.wkid === ext.spatialReference?.wkid) {
                    combinedExtent = combinedExtent.union(ext);
                }
            }
            if (combinedExtent) await zoomToExtentSafely(mapModel, combinedExtent);
        } catch { /* Ignore */ }
    }
    return addedLayers;
}

function detachChildLayer(parent: any, child: any): void {
    if (parent && typeof parent.remove === "function") parent.remove(child);
    else if (parent?.layers?.remove) parent.layers.remove(child);
}

function pruneEmptyParentGroups(map: any, parent: any): void {
    if (!parent || parent === map || !parent.__addLayerManaged || (parent.layers?.length ?? 0) > 0) return;
    const grandParent = parent.parent || map;
    detachChildLayer(grandParent, parent);
    if (grandParent !== map) pruneEmptyParentGroups(map, grandParent);
}

export function removeLayerFromMap(mapModel: MapModel, node: LayerNode): boolean {
    const map = getEsriMap(mapModel);
    const layer = map ? findLayerOnMap(mapModel, node) : null;
    if (!map || !layer) return false;
    const parent = layer.parent as any;
    detachChildLayer(parent || map, layer);
    pruneEmptyParentGroups(map, parent);
    return true;
}

export function removeGroupLayerFromMap(mapModel: MapModel, groupTitle: string): boolean {
    const map = getEsriMap(mapModel);
    const normTitle = groupTitle.trim().toLowerCase();
    const group = map?.layers?.find?.(
        (l: Layer) => l.type === "group" && Boolean((l as any).__addLayerManaged) && l.title?.trim().toLowerCase() === normTitle
    );
    if (!group) return false;
    detachChildLayer(map, group);
    return true;
}

export function removeLayersFromMap(mapModel: MapModel, nodes: LayerNode[]): void { for (const node of nodes) removeLayerFromMap(mapModel, node); }

export function toggleLayerVisibility(mapModel: MapModel, node: LayerNode): boolean {
    const layer = findLayerOnMap(mapModel, node);
    if (!layer) return false;
    layer.visible = !layer.visible;
    if (layer.visible) { let p: any = layer.parent; while (p && "visible" in p) { p.visible = true; p = p.parent; } }
    return layer.visible;
}

export async function zoomToLayer(mapModel: MapModel, node: LayerNode): Promise<void> {
    const layer = findLayerOnMap(mapModel, node);
    if (!layer) return;
    try { const ext = await getLayerExtent3857(layer, node); if (ext) await zoomToExtentSafely(mapModel, ext); } catch { /* Ignore */ }
}

export function getActiveLayerState(mapModel: MapModel): ActiveLayerMapState {
    return collectActiveLayerState(mapModel);
}

export function updateUploadedLayerSettings(mapModel: MapModel, node: LayerNode, patch: LayerSettingsPatch): boolean {
    const layer = findLayerOnMap(mapModel, node) as any;
    if (!layer || !node.geometryType) return false;
    if (node.geometryType === "raster" || node.geometryType === "cad") {
        if (patch.symbology) {
            const nextOpacity = Math.max(0, Math.min(1, 1 - patch.symbology.transparency / 100));
            layer.opacity = nextOpacity;
            const els = layer.source?.elements?.toArray ? layer.source.elements.toArray() : layer.source?.elements || [];
            for (const el of els) if (el && "opacity" in el) el.opacity = 1;
            const children = layer.layers?.toArray ? layer.layers.toArray() : layer.layers || [];
            for (const child of children) child.opacity = nextOpacity;
        }
        if (node.geometryType === "cad" && patch.labelConfig && layer.layers) {
            const children = layer.layers.toArray ? layer.layers.toArray() : layer.layers;
            for (const child of children) if (child.geometryType === "point") { child.labelingInfo = buildLabelingInfoFromConfig("cad", patch.labelConfig); child.labelsVisible = Boolean(patch.labelConfig.enabled); }
        }
        return true;
    }
    if (patch.symbology) layer.renderer = buildRendererFromSymbology(node.geometryType, patch.symbology);
    if (patch.labelConfig) { layer.labelingInfo = buildLabelingInfoFromConfig(node.geometryType, patch.labelConfig); layer.labelsVisible = Boolean(patch.labelConfig.enabled); }
    if (patch.displayField !== undefined || patch.identifyTitle !== undefined) {
        const nextField = (patch.displayField ?? node.displayField ?? "OBJECTID").replace(/[^a-zA-Z0-9_]/g, "_");
        layer.displayField = nextField;
        if (layer.popupTemplate) layer.popupTemplate.title = (patch.identifyTitle ?? node.identifyTitle ?? "").trim() || `${layer.title}: {${nextField}}`;
    }
    return true;
}
