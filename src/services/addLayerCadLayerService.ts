/**
 * Parses CAD file metadata (.dgn, .dwg, .dxf) and converts GPServer ImportCad output
 * into styled, projected ArcGIS FeatureLayers compatible with Layer Settings & Identify.
 */

import Point from "@arcgis/core/geometry/Point";
import Polygon from "@arcgis/core/geometry/Polygon";
import Polyline from "@arcgis/core/geometry/Polyline";
import Graphic from "@arcgis/core/Graphic";
import FeatureLayer from "@arcgis/core/layers/FeatureLayer";
import GroupLayer from "@arcgis/core/layers/GroupLayer";
import Field from "@arcgis/core/layers/support/Field";
import LabelClass from "@arcgis/core/layers/support/LabelClass";
import PopupTemplate from "@arcgis/core/PopupTemplate";
import UniqueValueRenderer from "@arcgis/core/renderers/UniqueValueRenderer";
import SimpleFillSymbol from "@arcgis/core/symbols/SimpleFillSymbol";
import SimpleLineSymbol from "@arcgis/core/symbols/SimpleLineSymbol";
import SimpleMarkerSymbol from "@arcgis/core/symbols/SimpleMarkerSymbol";
import TextSymbol from "@arcgis/core/symbols/TextSymbol";

import type { ParsedCadData, SupportedCrs, UploadGeometryType } from "../types/upload";
import { extractAttributeFields, getDefaultLabelConfig, getDefaultSymbology } from "../utils/symbologyUtils";
import { type CadFeatureRecord, type CadFeatureRecordSet, type CadGpResults, executeCadImportGp } from "./addLayerCadGpService";
import { computeGraphicsExtent, projectCoordTo3857 } from "./addLayerUploadGeometry";

export function parseCadFile(file: File): ParsedCadData {
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext !== "dgn" && ext !== "dwg" && ext !== "dxf") {
        throw new Error(`Unsupported CAD extension ".${ext}". Please upload a .dgn, .dwg, or .dxf file.`);
    }
    return { file, fileName: file.name, fileType: ext, fileSize: file.size };
}

function crsCodeToEpsg(crs: SupportedCrs): number {
    const num = Number(crs.split(":")[1]);
    return Number.isFinite(num) && num > 0 ? num : 28355;
}

function resolveRecordSetCrs(sr: { wkid?: number; latestWkid?: number } | undefined, fallback: SupportedCrs): SupportedCrs {
    const wkid = sr?.latestWkid || sr?.wkid;
    if (wkid === 28355) return "EPSG:28355";
    if (wkid === 7855 || wkid === 7844) return "EPSG:7855";
    if (wkid === 4326) return "EPSG:4326";
    if (wkid === 3857 || wkid === 102100) return "EPSG:3857";
    return fallback;
}

function parseCadRgb(rgbaStr?: unknown, hexStr?: unknown): [number, number, number] {
    if (typeof rgbaStr === "string" && rgbaStr.trim()) {
        const parts = rgbaStr.split(",").map(p => parseInt(p.trim(), 10));
        if (parts.length >= 3 && !parts.some(Number.isNaN)) return [parts[0], parts[1], parts[2]];
    }
    if (typeof hexStr === "string" && /^#[0-9a-f]{6}$/i.test(hexStr.trim())) {
        const n = parseInt(hexStr.trim().slice(1), 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    return [51, 136, 255];
}

function buildSanitizedFields(recordSet: CadFeatureRecordSet) {
    const sample = recordSet.features[0]?.attributes || {};
    const gpFields = recordSet.fields?.length
        ? recordSet.fields.filter(f => !/^(objectid|fid|shape|shape_length|shape_area)$/i.test(f.name))
        : Object.keys(sample).filter(k => !/^(objectid|fid|__colorKey)$/i.test(k))
              .map(k => ({ name: k, type: typeof sample[k] === "number" ? "esriFieldTypeDouble" : "esriFieldTypeString", alias: k }));

    const keyMap = new Map<string, string>();
    const used = new Set<string>(["OBJECTID", "__colorKey"]);
    const fields: Field[] = [new Field({ name: "OBJECTID", alias: "OBJECTID", type: "oid" }), new Field({ name: "__colorKey", alias: "ColorKey", type: "string" })];

    for (const f of gpFields) {
        let safe = f.name.replace(/[^a-zA-Z0-9_]/g, "_") || "attr";
        if (used.has(safe)) safe = `${safe}_cad`;
        used.add(safe);
        keyMap.set(f.name, safe);
        const type = /Integer/i.test(f.type || "") ? "integer" : /Double|Single/i.test(f.type || "") ? "double" : "string";
        fields.push(new Field({ name: safe, alias: f.alias || f.name, type }));
    }

    const rawKeys = Array.from(keyMap.values());
    const fieldInfos = fields.filter(f => f.name !== "OBJECTID" && f.name !== "__colorKey").map(f => ({ fieldName: f.name, label: f.alias || f.name, visible: true }));
    return { fields, fieldInfos, rawKeys, keyMap };
}

function buildColorKey(attrs: Record<string, any>): { key: string; rgb: [number, number, number] } {
    const rgb = parseCadRgb(attrs.ColorRGBA, attrs.ColorHex);
    return { key: `${rgb[0]},${rgb[1]},${rgb[2]}`, rgb };
}

function buildSymbolForColor(geomType: "polyline" | "polygon" | "point", rgb: [number, number, number]): any {
    const [r, g, b] = rgb;
    if (geomType === "polyline") return new SimpleLineSymbol({ style: "solid", color: [r, g, b, 1], width: 1 });
    if (geomType === "polygon") {
        return new SimpleFillSymbol({
            style: "solid",
            color: [r, g, b, 0.3],
            outline: new SimpleLineSymbol({ style: "solid", color: [r, g, b, 1], width: 1 }),
        });
    }
    return new SimpleMarkerSymbol({ style: "circle", color: [r, g, b, 0.02], size: 4, outline: { width: 0 } });
}

function projectRecordGeometry(feat: CadFeatureRecord, geomType: "polyline" | "polygon" | "point", srcCrs: SupportedCrs) {
    const g = feat.geometry;
    if (!g) return null;
    if (geomType === "polygon" && g.rings?.length) {
        return new Polygon({
            rings: g.rings.map(r => r.map(c => projectCoordTo3857([c[0], c[1]], srcCrs))),
            spatialReference: { wkid: 3857 },
        });
    }
    if (geomType === "polyline" && g.paths?.length) {
        return new Polyline({
            paths: g.paths.map(p => p.map(c => projectCoordTo3857([c[0], c[1]], srcCrs))),
            spatialReference: { wkid: 3857 },
        });
    }
    if (geomType === "point" && typeof g.x === "number" && typeof g.y === "number") {
        const [x, y] = projectCoordTo3857([g.x, g.y], srcCrs);
        return new Point({ x, y, spatialReference: { wkid: 3857 } });
    }
    return null;
}

function buildCadFeatureLayer(
    title: string,
    recordSet: CadFeatureRecordSet,
    geomType: "polyline" | "polygon" | "point",
    fallbackCrs: SupportedCrs,
    colorIndex: number
): FeatureLayer | null {
    if (!recordSet?.features?.length) return null;
    const srcCrs = resolveRecordSetCrs(recordSet.spatialReference, fallbackCrs);
    const { fields, fieldInfos, rawKeys, keyMap } = buildSanitizedFields(recordSet);
    const availableFields = extractAttributeFields(rawKeys);
    const cadLayerField = availableFields.find(f => /^cadlayer$/i.test(f)) || availableFields.find(f => /^layer$/i.test(f));
    const rendererField = cadLayerField || "__colorKey";
    const uniqueSymbols = new Map<string, [number, number, number]>();
    const graphics: Graphic[] = [];

    recordSet.features.forEach((feat, idx) => {
        const geom = projectRecordGeometry(feat, geomType, srcCrs);
        if (!geom) return;
        const attrs = feat.attributes || {};
        const { key, rgb } = buildColorKey(attrs);

        const mappedAttrs: Record<string, any> = { OBJECTID: idx + 1, __colorKey: key };
        for (const [origKey, safeKey] of keyMap.entries()) mappedAttrs[safeKey] = attrs[origKey] ?? null;
        const rawGroupVal = cadLayerField ? mappedAttrs[cadLayerField] : key;
        const groupVal = typeof rawGroupVal === "string" && rawGroupVal.trim() ? rawGroupVal.trim() : String(rawGroupVal || "Other");
        if (cadLayerField) mappedAttrs[cadLayerField] = groupVal;
        if (!uniqueSymbols.has(groupVal)) uniqueSymbols.set(groupVal, rgb);
        graphics.push(new Graphic({ geometry: geom, attributes: mappedAttrs }));
    });

    if (graphics.length === 0) return null;

    const renderer = new UniqueValueRenderer({
        field: rendererField,
        defaultSymbol: buildSymbolForColor(geomType, [51, 136, 255]),
        uniqueValueInfos: Array.from(uniqueSymbols.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([value, rgb]) => ({
                value,
                label: value,
                symbol: buildSymbolForColor(geomType, rgb),
            })),
    });

    const preferredField = geomType === "point" && availableFields.includes("CADText")
        ? "CADText"
        : cadLayerField || availableFields[0] || "OBJECTID";

    const isTextLayer = geomType === "point" && availableFields.includes("CADText");
    const labelConfig = isTextLayer
        ? // vertigis-rule-disable HARDCODED_COLOR -- ArcGIS TextSymbol halo color default for CAD map labels, not UI chrome
          { ...getDefaultLabelConfig(availableFields), enabled: true, field: "CADText", fontSize: 10, haloColor: "#141414", haloSize: 1.5 }
        : getDefaultLabelConfig(availableFields);

    const labelingInfo = isTextLayer
        ? [new LabelClass({
              labelExpressionInfo: { expression: "$feature.CADText" },
              labelPlacement: "center-center",
              deconflictionStrategy: "none",
              minScale: 0, maxScale: 0,
              symbol: new TextSymbol({ color: [255, 255, 255, 1], haloColor: [20, 20, 20, 0.9], haloSize: 1.5, font: { family: "sans-serif", size: 10, weight: "bold" } }),
          })]
        : [];

    const fl = new FeatureLayer({
        title,
        source: graphics,
        fields,
        objectIdField: "OBJECTID",
        displayField: preferredField,
        geometryType: geomType,
        renderer,
        labelingInfo,
        labelsVisible: isTextLayer,
        outFields: ["*"],
        listMode: "hide",
        popupTemplate: new PopupTemplate({ title: `${title}: {${preferredField}}`, content: [{ type: "fields", fieldInfos }] }),
    });
    (fl as any).__cachedExtent3857 = computeGraphicsExtent(graphics);
    (fl as any).__layerMeta = { sym: getDefaultSymbology("cad", colorIndex), availableFields, displayField: preferredField, identifyTitle: "", labelConfig };
    return fl;
}

export function buildCompositeCadGroupFromResults(
    results: CadGpResults,
    fileName: string,
    layerTitle: string,
    crs: SupportedCrs
): GroupLayer[] {
    const specs: { rs: CadFeatureRecordSet; geomType: "polyline" | "polygon" | "point"; suffix: string }[] = [
        { rs: results.polygons, geomType: "polygon", suffix: "Polygons" },
        { rs: results.lines, geomType: "polyline", suffix: "Lines" },
        { rs: results.text, geomType: "point", suffix: "Annotations" },
    ];
    const childLayers: FeatureLayer[] = [];
    const allGraphics: Graphic[] = [];
    specs.forEach((spec, idx) => {
        if (!spec.rs?.features?.length) return;
        const fl = buildCadFeatureLayer(`${layerTitle} - ${spec.suffix}`, spec.rs, spec.geomType, crs, idx);
        if (!fl) return;
        childLayers.push(fl);
        const srcArr = fl.source?.toArray ? fl.source.toArray() : [];
        allGraphics.push(...srcArr);
    });
    if (childLayers.length === 0) throw new Error(`No CAD geometry (lines, polygons, or annotations) was returned for "${fileName}".`);
    const combinedExtent = computeGraphicsExtent(allGraphics);

    const annChild = childLayers.find(l => l.geometryType === "point");
    const annMeta = (annChild as any)?.__layerMeta;
    const compositeGroup = new GroupLayer({ title: layerTitle, listMode: "hide-children", visibilityMode: "independent", visible: true, layers: childLayers });
    (compositeGroup as any).__cachedExtent3857 = combinedExtent;
    (compositeGroup as any).__isCompositeUpload = true;
    (compositeGroup as any).__cadGpResults = results;
    (compositeGroup as any).__layerMeta = { sym: getDefaultSymbology("cad", 0), availableFields: annMeta?.availableFields || [], displayField: annMeta?.displayField || "CADText", identifyTitle: "", labelConfig: annMeta?.labelConfig };
    return [compositeGroup];
}

export async function importCadFileToFeatureLayers(
    cadData: ParsedCadData, layerTitle: string, crs: SupportedCrs, onProgress?: (message: string, percent?: number) => void
): Promise<GroupLayer[]> {
    const results = await executeCadImportGp(cadData.file, cadData.fileName, crsCodeToEpsg(crs), onProgress);
    return buildCompositeCadGroupFromResults(results, cadData.fileName, layerTitle, crs);
}
