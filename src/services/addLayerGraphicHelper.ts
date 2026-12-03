/**
 * Fast Parallel FeatureLayer, LabelClass & Extent Builder for AddLayer Component.
 * Creates VertiGIS-identifiable FeatureLayers with full WebMap labeling (Boreholes, Utilities Point, etc.)
 * while resolving projected Web Mercator (wkid: 3857) extents in parallel.
 */

import Extent from "@arcgis/core/geometry/Extent";
import FeatureLayer from "@arcgis/core/layers/FeatureLayer";
import ImageryLayer from "@arcgis/core/layers/ImageryLayer";
import ImageryTileLayer from "@arcgis/core/layers/ImageryTileLayer";
import type Layer from "@arcgis/core/layers/Layer";
import MapImageLayer from "@arcgis/core/layers/MapImageLayer";
import TileLayer from "@arcgis/core/layers/TileLayer";
import VectorTileLayer from "@arcgis/core/layers/VectorTileLayer";
import LabelClass from "@arcgis/core/layers/support/LabelClass";
import PopupTemplate from "@arcgis/core/PopupTemplate";
import * as jsonUtils from "@arcgis/core/renderers/support/jsonUtils";

import type { LayerNode, ResolvedLayerSpec } from "../types/addLayer";

function parseWebMapLabelingInfo(rawList?: unknown[]): LabelClass[] {
    if (!Array.isArray(rawList) || rawList.length === 0) return [];
    const result: LabelClass[] = [];

    for (const item of rawList) {
        if (!item || typeof item !== "object") continue;
        try {
            const rawClone: any = JSON.parse(JSON.stringify(item));
            // Ensure high-contrast halo when haloSize is set without haloColor (e.g. yellow Utilities Point elevation labels)
            if (rawClone.symbol && rawClone.symbol.haloSize && !rawClone.symbol.haloColor) {
                rawClone.symbol.haloColor = [30, 30, 30, 230];
            }
            const lc = LabelClass.fromJSON(rawClone);
            if (lc) {
                // Clear restrictive scale thresholds so point labels display at all map zoom levels
                lc.minScale = 0;
                lc.maxScale = 0;
                result.push(lc);
            }
        } catch (err) {
            console.warn("[AddLayer] LabelClass parse fallback:", err);
        }
    }

    return result;
}

export async function fetchLayerCountAndExtent3857(
    url: string,
    whereClause: string,
    token: string
): Promise<{ count: number | null; extent3857: Extent | null }> {
    const encodedWhere = encodeURIComponent(whereClause || "1=1");
    const extRes = await fetch(
        `${url}/query?where=${encodedWhere}&returnExtentOnly=true&outSR=3857&f=json&token=${token}`
    )
        .then(r => r.json())
        .catch((): null => null);

    let extent3857: Extent | null = null;
    const rawExt = extRes?.extent;
    if (
        rawExt &&
        typeof rawExt.xmin === "number" &&
        typeof rawExt.ymin === "number" &&
        typeof rawExt.xmax === "number" &&
        typeof rawExt.ymax === "number" &&
        !Number.isNaN(rawExt.xmin) &&
        !Number.isNaN(rawExt.ymin)
    ) {
        extent3857 = new Extent({
            xmin: rawExt.xmin,
            ymin: rawExt.ymin,
            xmax: rawExt.xmax,
            ymax: rawExt.ymax,
            spatialReference: { wkid: 3857 },
        });
    }

    return { count: null, extent3857 };
}

async function tryCreateNonFeatureLayer(
    node: LayerNode,
    spec: ResolvedLayerSpec,
    token: string
): Promise<Layer | null> {
    const layerType = (spec.layerType || node.layerType || "").toLowerCase();
    const urlLower = (spec.url || "").toLowerCase();
    const baseProps: any = {
        url: spec.url,
        title: spec.title || node.title,
        listMode: "show",
        visible: true,
        minScale: 0,
        maxScale: 0,
        customParameters: token ? { token } : undefined,
    };

    let layer: Layer | null = null;
    if (layerType === "arcgistiledimageservicelayer") {
        layer = new ImageryTileLayer(baseProps);
    } else if (layerType === "arcgisimageservicelayer" || /\/imageserver\/?(\?.*)?$/.test(urlLower)) {
        layer = new ImageryLayer(baseProps);
    } else if (layerType === "arcgistiledmapservicelayer") {
        layer = new TileLayer(baseProps);
    } else if (layerType === "vectortilelayer" || /\/vectortileserver\/?(\?.*)?$/.test(urlLower)) {
        layer = new VectorTileLayer(baseProps);
    } else if (layerType === "arcgismapservicelayer" && !/\/mapserver\/\d+\/?(\?.*)?$/.test(urlLower)) {
        layer = new MapImageLayer(baseProps);
    }
    if (!layer) return null;

    await layer.load();
    (layer as any).__cachedExtent3857 = layer.fullExtent || null;
    (layer as any).__sourceUrl = spec.url;
    return layer;
}

export async function createHybridMapLayer(
    node: LayerNode,
    spec: ResolvedLayerSpec,
    token: string
): Promise<Layer> {
    const nonFeatureLayer = await tryCreateNonFeatureLayer(node, spec, token);
    if (nonFeatureLayer) return nonFeatureLayer;

    const whereClause = spec.layerDefinition?.definitionExpression || "1=1";

    let parsedRenderer: any = null;
    if (spec.layerDefinition?.drawingInfo?.renderer) {
        try {
            parsedRenderer = jsonUtils.fromJSON(spec.layerDefinition.drawingInfo.renderer as any);
        } catch {
            // Fallback to server-defined renderer
        }
    }

    const parsedLabels = parseWebMapLabelingInfo(spec.layerDefinition?.drawingInfo?.labelingInfo);

    let parsedPopup: PopupTemplate | null = null;
    if (spec.popupInfo) {
        try {
            parsedPopup = PopupTemplate.fromJSON
                ? PopupTemplate.fromJSON(spec.popupInfo as any)
                : new PopupTemplate(spec.popupInfo as any);
        } catch {
            // Will auto-generate popupTemplate after layer load
        }
    }

    const layerProps: any = {
        url: spec.url,
        title: spec.title || node.title,
        outFields: ["*"],
        popupEnabled: true,
        labelsVisible: spec.showLabels !== false,
        listMode: "show",
        visible: true,
        minScale: 0,
        maxScale: 0,
        customParameters: { token },
    };

    if (spec.layerDefinition?.definitionExpression) {
        layerProps.definitionExpression = spec.layerDefinition.definitionExpression;
    }
    if (parsedRenderer) {
        layerProps.renderer = parsedRenderer;
    }
    if (parsedLabels.length > 0) {
        layerProps.labelingInfo = parsedLabels;
        layerProps.labelsVisible = true;
    }
    if (parsedPopup) {
        layerProps.popupTemplate = parsedPopup;
    }

    const featureLayer = new FeatureLayer(layerProps);

    // Load FeatureLayer metadata and projected 3857 extent in parallel for maximum speed
    const [, { extent3857 }] = await Promise.all([
        featureLayer.load(),
        fetchLayerCountAndExtent3857(spec.url, whereClause, token),
    ]);

    // Ensure labels remain enabled and unobstructed by scale thresholds after load
    if (parsedLabels.length > 0) {
        featureLayer.labelingInfo = parsedLabels;
        featureLayer.labelsVisible = true;
    } else if (Array.isArray(featureLayer.labelingInfo) && featureLayer.labelingInfo.length > 0) {
        for (const lc of featureLayer.labelingInfo) {
            lc.minScale = 0;
            lc.maxScale = 0;
        }
        featureLayer.labelsVisible = spec.showLabels !== false;
    }

    // Ensure popupTemplate is always populated so VertiGIS tasks.identify opens Result Details
    featureLayer.popupEnabled = true;
    if (!featureLayer.popupTemplate && typeof featureLayer.createPopupTemplate === "function") {
        try {
            featureLayer.popupTemplate = featureLayer.createPopupTemplate();
        } catch {
            // Keep default if creation fails
        }
    }

    (featureLayer as any).__cachedExtent3857 = extent3857;
    (featureLayer as any).__sourceUrl = spec.url;
    (featureLayer as any).__whereClause = whereClause;
    return featureLayer;
}
