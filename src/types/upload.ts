/**
 * Type definitions for AddLayer local file upload subsystem.
 */

import type FeatureLayer from "@arcgis/core/layers/FeatureLayer";
import type { LayerNode } from "./addLayer";

export type SupportedCrs = "EPSG:28355" | "EPSG:7855" | "EPSG:4326" | "EPSG:3857";

export interface CrsOption {
    code: SupportedCrs;
    label: string;
    description: string;
}

export const SUPPORTED_CRS_OPTIONS: CrsOption[] = [
    {
        code: "EPSG:28355",
        label: "GDA94 / MGA Zone 55 (EPSG:28355)",
        description: "Default for Victorian State Projects & Melbourne Metro",
    },
    {
        code: "EPSG:7855",
        label: "GDA2020 / MGA Zone 55 (EPSG:7855)",
        description: "Modern Geocentric Datum of Australia 2020",
    },
    {
        code: "EPSG:4326",
        label: "WGS 84 (EPSG:4326)",
        description: "Standard GPS Latitude / Longitude (Decimal Degrees)",
    },
    {
        code: "EPSG:3857",
        label: "Web Mercator (EPSG:3857)",
        description: "Standard Web Map Projected Coordinates (Meters)",
    },
];

export interface ParsedTabularData {
    fileName: string;
    sheetName: string;
    headers: string[];
    rows: Record<string, any>[];
    detectedX?: string;
    detectedY?: string;
    detectedZ?: string;
}

export interface LayerSymbology {
    color: string;
    transparency: number;
    width: number;
    outlineColor: string;
    outlineWidth: number;
}

export interface LayerLabelConfig {
    enabled: boolean;
    field: string;
    fontSize: number;
    color: string;
    haloColor: string;
    haloSize: number;
    bold: boolean;
}

export interface LayerSettingsPatch {
    name?: string;
    displayField?: string;
    identifyTitle?: string;
    symbology?: LayerSymbology;
    labelConfig?: LayerLabelConfig;
}

export type UploadGeometryType = "point" | "polyline" | "polygon" | "raster" | "cad";

export interface ShapefileSubItem {
    name: string;
    geometryType: UploadGeometryType;
    featureCount: number;
    rawGeoJson: any;
    selected: boolean;
    /** Auto-detected projection name/label when .prj or spatialReference metadata is present */
    detectedPrjName?: string;
    /** Coordinate system of stored rawGeoJson coordinates when detected */
    detectedCrs?: SupportedCrs;
    /** User-selected CRS when this layer lacks embedded projection metadata */
    selectedCrs?: SupportedCrs;
    /** User-customized layer symbology (color, width, transparency, outline) */
    symbology?: LayerSymbology;
    /** Attribute field used as display/title field in VertiGIS Identify tool */
    displayField?: string;
    /** Optional custom Identify popup header title */
    identifyTitle?: string;
    /** Map label expression and typography settings */
    labelConfig?: LayerLabelConfig;
    /** GeoPDF source buffer & target sheet when geometryType === "raster" */
    pdfBuffer?: ArrayBuffer;
    pdfPageNumber?: number;
}

export interface ParsedShapefileData {
    fileName: string;
    items: ShapefileSubItem[];
    detectedCrs?: SupportedCrs;
    prjName?: string;
}

export interface ParsedCadData {
    file: File;
    fileName: string;
    fileType: "dgn" | "dwg" | "dxf";
    fileSize: number;
}

export type ParsedUploadData =
    | { type: "tabular"; data: ParsedTabularData }
    | { type: "shapefile"; data: ParsedShapefileData }
    | { type: "cad"; data: ParsedCadData };

export interface UploadOptions {
    layerName: string;
    targetCategory: string;
    categoryIcon?: string;
    crs: SupportedCrs;
    xField?: string;
    yField?: string;
    zField?: string;
    symbology?: LayerSymbology;
    displayField?: string;
    identifyTitle?: string;
    labelConfig?: LayerLabelConfig;
}

export interface UploadedLayerOutput {
    node: LayerNode;
    layer: FeatureLayer;
}
