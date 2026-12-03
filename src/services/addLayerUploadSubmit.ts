/**
 * Orchestrates normalization of parsed local uploads and layer creation across all formats
 * (Tabular CSV/Excel, Shapefile/FGDB/GeoJSON/KML, GeoPDF, and GPServer CAD .dgn/.dwg/.dxf).
 */

import type { ParsedUploadData, UploadOptions } from "../types/upload";
import { extractAttributeFields, getDefaultLabelConfig, getDefaultSymbology } from "../utils/symbologyUtils";
import {
    createFeatureLayerFromShapefileItem,
    createFeatureLayerFromTabular,
    createMediaLayerFromGeoPdfItem,
    importCadFileToFeatureLayers,
} from "./addLayerUploadService";

export function normalizeParsedUpload(result: ParsedUploadData): ParsedUploadData {
    if (result.type !== "shapefile") return result;
    return {
        type: "shapefile",
        data: {
            ...result.data,
            items: result.data.items.map((it, idx) => {
                const fields = extractAttributeFields(it.rawGeoJson?.features?.[0]?.properties);
                return {
                    ...it,
                    symbology: it.symbology || getDefaultSymbology(it.geometryType, idx),
                    displayField: it.displayField || fields[0] || "OBJECTID",
                    labelConfig: it.labelConfig || getDefaultLabelConfig(fields),
                };
            }),
        },
    };
}

export async function submitParsedUpload(
    parsedData: ParsedUploadData,
    options: UploadOptions,
    onProgress?: (message: string, percent?: number) => void
): Promise<any[]> {
    if (parsedData.type === "tabular") {
        onProgress?.("Creating tabular layer...", 60);
        return [createFeatureLayerFromTabular(parsedData.data, options)];
    }

    if (parsedData.type === "cad") {
        const baseName = options.layerName.trim() || parsedData.data.fileName;
        return importCadFileToFeatureLayers(parsedData.data, baseName, options.crs, onProgress);
    }

    const selectedItems = parsedData.data.items.filter(i => i.selected);
    if (selectedItems.length === 0) throw new Error("Please select at least one layer to upload.");
    const singleCustom = parsedData.data.items.length === 1 ? options.layerName.trim() : "";

    const layers: any[] = [];
    for (let idx = 0; idx < selectedItems.length; idx++) {
        const item = selectedItems[idx];
        const pct = Math.max(10, Math.round(((idx + 0.5) / selectedItems.length) * 85));
        onProgress?.(`Processing ${item.name} (${idx + 1}/${selectedItems.length})...`, pct);
        const itemCrs = item.detectedCrs || (item.detectedPrjName ? "EPSG:4326" : item.selectedCrs || options.crs);
        const target = singleCustom ? { ...item, name: singleCustom } : item;
        layers.push(
            target.geometryType === "raster"
                ? await createMediaLayerFromGeoPdfItem(target, itemCrs)
                : createFeatureLayerFromShapefileItem(target, itemCrs, idx)
        );
    }
    return layers;
}
