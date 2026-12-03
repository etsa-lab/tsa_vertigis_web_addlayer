/* vertigis-rule-disable-file HARDCODED_COLOR -- ArcGIS map layer symbol/label default colors for SimpleRenderer and TextSymbol, not UI chrome */
import LabelClass from "@arcgis/core/layers/support/LabelClass";
import SimpleRenderer from "@arcgis/core/renderers/SimpleRenderer";
import SimpleFillSymbol from "@arcgis/core/symbols/SimpleFillSymbol";
import SimpleLineSymbol from "@arcgis/core/symbols/SimpleLineSymbol";
import SimpleMarkerSymbol from "@arcgis/core/symbols/SimpleMarkerSymbol";
import TextSymbol from "@arcgis/core/symbols/TextSymbol";

import type { LayerLabelConfig, LayerSymbology, UploadGeometryType } from "../types/upload";

export const SYMBOLOGY_PRESET_COLORS: string[] = [
    "#ff9800", "#009688", "#4caf50", "#e91e63", "#9c27b0",
    "#0288d1", "#e53935", "#ffc107", "#607d8b", "#ffffff",
];

const DEFAULT_HEX_PALETTE = [
    { color: "#ff9800", outline: "#e65100" },
    { color: "#009688", outline: "#00695c" },
    { color: "#4caf50", outline: "#1b5e20" },
    { color: "#e91e63", outline: "#ad1457" },
    { color: "#9c27b0", outline: "#6a1b9a" },
    { color: "#0288d1", outline: "#01579b" },
];

export function hexToRgba(hex: string, transparencyPercent: number): [number, number, number, number] {
    const clean = hex.replace("#", "").trim();
    const full = clean.length === 3 ? clean.split("").map(c => c + c).join("") : clean;
    const num = parseInt(full, 16);
    const r = Number.isNaN(num) ? 255 : (num >> 16) & 255;
    const g = Number.isNaN(num) ? 152 : (num >> 8) & 255;
    const b = Number.isNaN(num) ? 0 : num & 255;
    const alpha = Math.max(0, Math.min(1, 1 - transparencyPercent / 100));
    return [r, g, b, Number(alpha.toFixed(2))];
}

export function getDefaultSymbology(
    geometryType: UploadGeometryType,
    colorIndex = 0
): LayerSymbology {
    const pal = DEFAULT_HEX_PALETTE[colorIndex % DEFAULT_HEX_PALETTE.length];
    if (geometryType === "raster" || geometryType === "cad") {
        return {
            color: geometryType === "cad" ? "#b45309" : "#d32f2f",
            transparency: geometryType === "cad" ? 0 : 15,
            width: 1,
            outlineColor: geometryType === "cad" ? "#b45309" : "#d32f2f",
            outlineWidth: 1,
        };
    }
    if (geometryType === "point") {
        return {
            color: pal.color,
            transparency: 10,
            width: 9.5,
            outlineColor: "#ffffff",
            outlineWidth: 1.5,
        };
    }
    if (geometryType === "polyline") {
        return {
            color: pal.color,
            transparency: 5,
            width: 1,
            outlineColor: pal.outline,
            outlineWidth: 1,
        };
    }
    return {
        color: pal.color,
        transparency: 70,
        width: 1,
        outlineColor: pal.outline,
        outlineWidth: 1,
    };
}

export function buildRendererFromSymbology(
    geometryType: UploadGeometryType,
    symbology: LayerSymbology
): SimpleRenderer {
    if (geometryType === "point") {
        return new SimpleRenderer({
            symbol: new SimpleMarkerSymbol({
                style: "circle",
                color: hexToRgba(symbology.color, symbology.transparency),
                size: symbology.width,
                outline: {
                    color: hexToRgba(symbology.outlineColor, 0),
                    width: symbology.outlineWidth,
                },
            }),
        });
    }

    if (geometryType === "polyline") {
        return new SimpleRenderer({
            symbol: new SimpleLineSymbol({
                style: "solid",
                color: hexToRgba(symbology.color, symbology.transparency),
                width: symbology.width,
            }),
        });
    }

    return new SimpleRenderer({
        symbol: new SimpleFillSymbol({
            style: "solid",
            color: hexToRgba(symbology.color, symbology.transparency),
            outline: {
                color: hexToRgba(symbology.outlineColor, 0),
                width: symbology.outlineWidth,
            },
        }),
    });
}

export function extractAttributeFields(source?: Record<string, any> | string[]): string[] {
    const raw = Array.isArray(source) ? source : Object.keys(source || {});
    return raw.filter(k => k && !/^objectid$/i.test(k));
}

export function getDefaultLabelConfig(fields: string[]): LayerLabelConfig {
    const preferred = fields.find(f => /^(name|label|title|id|asset|code|type)/i.test(f)) || fields[0] || "OBJECTID";
    return {
        enabled: false,
        field: preferred,
        fontSize: 11,
        color: "#ffffff",
        haloColor: "#1e1e1e",
        haloSize: 1.5,
        bold: true,
    };
}

export function buildLabelingInfoFromConfig(
    geometryType: UploadGeometryType,
    config?: LayerLabelConfig
): LabelClass[] {
    if (geometryType === "raster" || !config?.enabled || !config.field) return [];
    const safeField = config.field.replace(/[^a-zA-Z0-9_]/g, "_");
    const placement = geometryType === "cad"
        ? "center-center"
        : geometryType === "polyline"
          ? "center-along"
          : geometryType === "polygon"
            ? "always-horizontal"
            : "above-center";

    return [
        new LabelClass({
            labelExpressionInfo: { expression: `$feature.${safeField}` },
            labelPlacement: placement,
            ...(geometryType === "cad" ? { deconflictionStrategy: "none" as const } : {}),
            minScale: 0,
            maxScale: 0,
            symbol: new TextSymbol({
                color: hexToRgba(config.color || "#ffffff", 0),
                haloColor: config.haloSize > 0 ? hexToRgba(config.haloColor || "#1e1e1e", 0) : undefined,
                haloSize: config.haloSize > 0 ? config.haloSize : 0,
                font: {
                    family: "sans-serif",
                    size: config.fontSize || 11,
                    weight: config.bold ? "bold" : "normal",
                },
            }),
        }),
    ];
}
