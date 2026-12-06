/**
 * High-performance parser and layer builder for local engineering and GIS files.
 * Supports CSV, TXT, XLS, XLSX, Shapefiles (.shp), and multi-shapefile ZIPs.
 */

import FeatureLayer from "@arcgis/core/layers/FeatureLayer";
import Field from "@arcgis/core/layers/support/Field";
import PopupTemplate from "@arcgis/core/PopupTemplate";
import type Extent from "@arcgis/core/geometry/Extent";
import * as XLSX from "xlsx";

import type { LayerNode } from "../types/addLayer";
import type {
    ParsedShapefileData, ParsedTabularData, ParsedUploadData, ShapefileSubItem, SupportedCrs, UploadOptions,
} from "../types/upload";
import { buildGeoJsonGraphic, buildPointGraphic, computeGraphicsExtent } from "./addLayerUploadGeometry";
import {
    buildLabelingInfoFromConfig, buildRendererFromSymbology, extractAttributeFields, getDefaultLabelConfig, getDefaultSymbology,
} from "../utils/symbologyUtils";
import { findOrCreateGroupLayer, getEsriMap, zoomToExtentSafely } from "./addLayerMapService";
import { importCadFileToFeatureLayers, parseCadFile } from "./addLayerCadLayerService";
import { createMediaLayerFromGeoPdfItem, parseGeoPdfFile } from "./addLayerGeoPdfService";

export { createMediaLayerFromGeoPdfItem, importCadFileToFeatureLayers };

import JSZip from "jszip";
import { parseFileGdbArchive, parseGeoJsonFile, parseKmlFile, parseKmzFile, parseShapefileArchive } from "./addLayerVectorParser";

const X_REGEX = /^(x|east|easting|x_coord|xcoord|lon|long|longitude|lng|mga_east|mga_e|gda_east)$/i;
const Y_REGEX = /^(y|north|northing|y_coord|ycoord|lat|latitude|mga_north|mga_n|gda_north)$/i;
const Z_REGEX = /^(z|elev|elevation|rl|level|height|z_coord|zcoord)$/i;

export async function parseUploadedFile(file: File): Promise<ParsedUploadData> {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const lowerName = file.name.toLowerCase();

    if (ext === "zip" || ext === "shp") {
        const buffer = await file.arrayBuffer();

        if (ext === "zip") {
            let isGdb = lowerName.endsWith(".gdb.zip");
            if (!isGdb) {
                try {
                    const zip = await JSZip.loadAsync(buffer);
                    const fileKeys = Object.keys(zip.files);
                    isGdb = fileKeys.some(k => /\.gdb[/\\]/i.test(k) || /\.gdbtable$/i.test(k));
                } catch (zipErr) {
                    console.warn("[AddLayer] Zip pre-scan warning:", zipErr);
                }
            }

            if (isGdb) {
                const gdbData = await parseFileGdbArchive(file);
                return { type: "shapefile", data: gdbData };
            }
        }

        const shapeData = await parseShapefileArchive(buffer, file.name);
        return { type: "shapefile", data: shapeData };
    }

    if (ext === "kml") return { type: "shapefile", data: await parseKmlFile(file) };
    if (ext === "kmz") return { type: "shapefile", data: await parseKmzFile(file) };
    if (ext === "geojson" || ext === "json") return { type: "shapefile", data: await parseGeoJsonFile(file) };
    if (ext === "pdf") return { type: "shapefile", data: await parseGeoPdfFile(file) };
    if (ext === "dgn" || ext === "dwg" || ext === "dxf") return { type: "cad", data: parseCadFile(file) };

    if (["csv", "txt", "xls", "xlsx"].includes(ext)) {
        const buffer = await file.arrayBuffer();
        const tabData = parseTabularBuffer(buffer, file.name);
        return { type: "tabular", data: tabData };
    }

    throw new Error(`Unsupported file format: .${ext}. Please upload CSV, Excel, Shapefile, GeoJSON, KML/KMZ, GeoPDF, or CAD (.dgn/.dwg/.dxf).`);
}

function parseTabularBuffer(buffer: ArrayBuffer, fileName: string): ParsedTabularData {
    const workbook = XLSX.read(buffer, { type: "array" });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) throw new Error("Workbook contains no sheets.");

    const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(workbook.Sheets[sheetName], { defval: "" });
    if (!rawRows || rawRows.length === 0) throw new Error("File contains no records.");

    const headers = Object.keys(rawRows[0] || {});
    const detectedX = headers.find(h => X_REGEX.test(h.trim()));
    const detectedY = headers.find(h => Y_REGEX.test(h.trim()));
    const detectedZ = headers.find(h => Z_REGEX.test(h.trim()));
    return { fileName, sheetName, headers, rows: rawRows, detectedX, detectedY, detectedZ };
}

function buildFields(headers: string[], sampleRow: Record<string, any>): { fields: Field[]; fieldInfos: any[] } {
    const fields = [
        new Field({ name: "OBJECTID", alias: "OBJECTID", type: "oid" }),
        ...headers.map(h => {
            const val = sampleRow[h];
            const isNum = typeof val === "number" || (!isNaN(parseFloat(val)) && isFinite(val));
            return new Field({ name: h.replace(/[^a-zA-Z0-9_]/g, "_"), alias: h, type: isNum ? "double" : "string" });
        }),
    ];
    const fieldInfos = fields.filter(f => f.name !== "OBJECTID").map(f => ({ fieldName: f.name, label: f.alias || f.name, visible: true }));
    return { fields, fieldInfos };
}

function buildConfiguredFeatureLayer(params: {
    title: string; geometryType: "point" | "polyline" | "polygon"; graphics: any[]; fields: Field[]; fieldInfos: any[];
    rawHeaders: string[]; symbology: any; displayField?: string; identifyTitle?: string; labelConfig?: any; extent: Extent | null;
}): FeatureLayer {
    const availableFields = extractAttributeFields(params.rawHeaders);
    const rawDisplay = params.displayField || availableFields[0] || "OBJECTID";
    const safeDisplay = rawDisplay.replace(/[^a-zA-Z0-9_]/g, "_");
    const identifyHeader = params.identifyTitle?.trim() || `${params.title}: {${safeDisplay}}`;
    const labelCfg = params.labelConfig || getDefaultLabelConfig(availableFields);
    const fl = new FeatureLayer({
        title: params.title,
        source: params.graphics,
        fields: params.fields,
        objectIdField: "OBJECTID",
        displayField: safeDisplay,
        geometryType: params.geometryType,
        renderer: buildRendererFromSymbology(params.geometryType, params.symbology),
        labelingInfo: buildLabelingInfoFromConfig(params.geometryType, labelCfg),
        labelsVisible: Boolean(labelCfg.enabled),
        popupTemplate: new PopupTemplate({ title: identifyHeader, content: [{ type: "fields", fieldInfos: params.fieldInfos }] }),
        popupEnabled: true,
        spatialReference: { wkid: 3857 },
    });
    (fl as any).__layerMeta = { sym: params.symbology, availableFields, displayField: rawDisplay, identifyTitle: params.identifyTitle || "", labelConfig: labelCfg };
    if (params.extent) { (fl as any).__cachedExtent3857 = params.extent; fl.fullExtent = params.extent; }
    return fl;
}

export function createFeatureLayerFromTabular(data: ParsedTabularData, options: UploadOptions): FeatureLayer {
    const xField = options.xField || data.detectedX || data.headers[0];
    const yField = options.yField || data.detectedY || data.headers[1];
    const zField = options.zField || data.detectedZ;
    const graphics = data.rows
        .map((row, idx) => buildPointGraphic(parseFloat(row[xField]), parseFloat(row[yField]), zField && row[zField] !== "" ? parseFloat(row[zField]) : undefined, options.crs, { OBJECTID: idx + 1, ...row }))
        .filter((g): g is NonNullable<typeof g> => Boolean(g));

    if (graphics.length === 0) throw new Error(`No valid coordinates found in columns "${xField}" and "${yField}".`);
    const { fields, fieldInfos } = buildFields(data.headers, data.rows[0] || {});
    return buildConfiguredFeatureLayer({
        title: options.layerName || data.fileName.replace(/\.[^/.]+$/, ""),
        geometryType: "point",
        graphics,
        fields,
        fieldInfos,
        rawHeaders: data.headers,
        symbology: options.symbology || getDefaultSymbology("point", 0),
        displayField: options.displayField,
        identifyTitle: options.identifyTitle,
        labelConfig: options.labelConfig,
        extent: computeGraphicsExtent(graphics),
    });
}

export function createFeatureLayerFromShapefileItem(
    item: ShapefileSubItem,
    targetCrs: SupportedCrs,
    colorIndex: number
): FeatureLayer {
    if (item.geometryType === "raster" || item.geometryType === "cad") {
        throw new Error(`Item "${item.name}" (${item.geometryType}) cannot be created as a single FeatureLayer.`);
    }
    const features = item.rawGeoJson?.features || [];
    const graphics = features.map((f: any, idx: number) => buildGeoJsonGraphic(f, targetCrs, idx + 1)).filter((g: any): g is NonNullable<typeof g> => Boolean(g));
    if (graphics.length === 0) throw new Error(`Shapefile "${item.name}" contained no valid features.`);
    const firstProps = features[0]?.properties || {};
    const rawHeaders = Object.keys(firstProps);
    const { fields, fieldInfos } = buildFields(rawHeaders, firstProps);
    return buildConfiguredFeatureLayer({
        title: item.name,
        geometryType: item.geometryType,
        graphics,
        fields,
        fieldInfos,
        rawHeaders,
        symbology: item.symbology || getDefaultSymbology(item.geometryType, colorIndex),
        displayField: item.displayField,
        identifyTitle: item.identifyTitle,
        labelConfig: item.labelConfig,
        extent: computeGraphicsExtent(graphics),
    });
}

export async function addUploadedLayersToMap(
    mapModel: any,
    layers: any[],
    targetCategory: string,
    categoryIcon?: string,
    nodeIds?: string[],
    subGroupName?: string
): Promise<LayerNode[]> {
    const map = getEsriMap(mapModel);
    if (!map) throw new Error("Map view is not available.");

    const mainGroup = findOrCreateGroupLayer(map, targetCategory || "Uploaded Files");
    mainGroup.visible = true;
    const cleanSubGroup = subGroupName?.trim() || undefined;
    const targetParent = cleanSubGroup ? findOrCreateGroupLayer(mainGroup, cleanSubGroup) : mainGroup;
    targetParent.visible = true;

    const createdNodes: LayerNode[] = [];
    let combinedExtent: Extent | null = null;

    layers.forEach((layer, idx) => {
        const assignedId = nodeIds?.[idx] || `upload_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${layer.title}`;
        (layer as any).__addLayerNodeId = assignedId;
        (layer as any).__addLayerManaged = true;
        if (typeof targetParent.add === "function") targetParent.add(layer);
        else if (targetParent.layers?.add) targetParent.layers.add(layer);

        const meta = (layer as any).__layerMeta || {};
        const isMedia = layer.type === "media";
        const isCadComposite = Boolean((layer as any).__isCompositeUpload);
        createdNodes.push({
            id: assignedId,
            title: layer.title,
            mainGroup: targetCategory || "Uploaded Files",
            subGroup: cleanSubGroup,
            webMapId: "local-upload",
            layerType: isMedia ? "MediaLayer" : isCadComposite ? "GroupLayer" : "FeatureLayer",
            iconKey: categoryIcon,
            geometryType: isMedia ? "raster" : isCadComposite ? "cad" : (layer.geometryType as "point" | "polyline" | "polygon"),
            symbology: meta.sym,
            availableFields: meta.availableFields,
            displayField: meta.displayField,
            identifyTitle: meta.identifyTitle,
            labelConfig: meta.labelConfig,
            isOnMap: true,
        });

        const ext = (layer as any).__cachedExtent3857 || layer.fullExtent;
        if (ext) {
            combinedExtent = combinedExtent ? combinedExtent.union(ext) : ext.clone();
        }
    });

    if (combinedExtent) {
        await zoomToExtentSafely(mapModel, combinedExtent);
    }

    return createdNodes;
}
