/**
 * Vector file parser supporting Shapefiles (.shp, .zip), File Geodatabases (.gdb.zip), GeoJSON (.geojson, .json), and KML/KMZ (.kml, .kmz).
 */

import { kml } from "@tmcw/togeojson";
import JSZip from "jszip";
import shp from "shpjs";

import addLayerConfigJson from "../config/addLayerConfig.json";
import type { ParsedShapefileData, ShapefileSubItem } from "../types/upload";
import {
    convertEsriFeaturesToGeoJson,
    detectGdbLayerCrs,
    inferFallbackCrs,
    normalizeFileGdbZip,
    readZipPrjMap,
} from "./addLayerGdbUtils";
import { getPortalToken } from "./addLayerPortalService";
import { alignGda2020GeoJsonTo1150 } from "./addLayerUploadGeometry";
import { parseFileGdbLocally } from "./fgdb/fgdbReader";

function buildSubItemsFromGeoJson(col: any, baseName: string): ShapefileSubItem[] {
    const rawFeatures = col?.features || (col?.type === "Feature" ? [col] : []);
    if (rawFeatures.length === 0) throw new Error("No vector features found in file.");

    const groups: Record<"point" | "polyline" | "polygon", any[]> = { point: [], polyline: [], polygon: [] };
    for (const f of rawFeatures) {
        const type = f?.geometry?.type || "";
        if (type.includes("Polygon")) groups.polygon.push(f);
        else if (type.includes("Line")) groups.polyline.push(f);
        else if (type.includes("Point")) groups.point.push(f);
    }

    const items: ShapefileSubItem[] = [];
    const typesPresent = (Object.keys(groups) as ("point" | "polyline" | "polygon")[]).filter(k => groups[k].length > 0);
    const isMulti = typesPresent.length > 1;

    for (const gType of typesPresent) {
        const list = groups[gType];
        const subName = isMulti
            ? `${baseName}_${gType === "point" ? "Points" : gType === "polyline" ? "Lines" : "Polygons"}`
            : baseName;
        items.push({
            name: subName,
            geometryType: gType,
            featureCount: list.length,
            rawGeoJson: { type: "FeatureCollection", features: list },
            selected: !isMulti,
            detectedCrs: "EPSG:4326",
            detectedPrjName: "WGS 84 (EPSG:4326)",
        });
    }
    if (items.length === 0) throw new Error("File contains unsupported vector geometries.");
    return items;
}

export async function parseShapefileArchive(buffer: ArrayBuffer, fileName: string): Promise<ParsedShapefileData> {
    const parsed = await (shp as any)(buffer);
    const collections: any[] = Array.isArray(parsed) ? parsed : [parsed];
    const prjMap = await readZipPrjMap(buffer);

    const isMulti = collections.length > 1;
    const singleFallbackPrj = !isMulti && prjMap.size === 1 ? Array.from(prjMap.values())[0] : undefined;

    const items: ShapefileSubItem[] = collections.map((col, idx) => {
        const rawFeatures = col.features || [];
        const firstGeom = rawFeatures.find((f: any) => f?.geometry?.type)?.geometry?.type || "Point";
        let geomType: "point" | "polyline" | "polygon" = "point";
        if (firstGeom.includes("Line")) geomType = "polyline";
        else if (firstGeom.includes("Polygon")) geomType = "polygon";

        const subName = col.fileName || `${fileName.replace(/\.[^/.]+$/, "")}_${idx + 1}`;
        const normName = (col.fileName || "").replace(/\\/g, "/").replace(/\.shp$/i, "").toLowerCase();
        const matchedPrj = prjMap.get(normName) || singleFallbackPrj;
        const alignedCol = matchedPrj && /GDA[_ ]?2020|\b785\d\b|\b7844\b/i.test(matchedPrj)
            ? alignGda2020GeoJsonTo1150(col)
            : col;

        return {
            name: subName,
            geometryType: geomType,
            featureCount: rawFeatures.length,
            rawGeoJson: alignedCol,
            selected: !isMulti,
            detectedPrjName: matchedPrj,
            detectedCrs: matchedPrj ? "EPSG:4326" : undefined,
            selectedCrs: matchedPrj ? undefined : inferFallbackCrs(rawFeatures),
        };
    });

    const firstPrj = items.find(i => i.detectedPrjName)?.detectedPrjName;
    const firstCrs = items.find(i => i.detectedCrs)?.detectedCrs;
    return { fileName, items, prjName: firstPrj, detectedCrs: firstCrs };
}

export async function parseFileGdbArchive(file: File): Promise<ParsedShapefileData> {
    try {
        return await parseFileGdbLocally(file);
    } catch (localErr: any) {
        if (localErr?.message?.includes("No spatial layers found")) {
            throw localErr;
        }
        console.warn("[AddLayer] Client-side FGDB fallback to server endpoint:", localErr?.message);
    }

    const baseName = file.name.replace(/\.[^/.]+$/, "").replace(/\.gdb$/i, "");
    const portalUrl = (addLayerConfigJson as any).portalUrl || "https://gis-prod.cimic.com.au/portal";
    const { payload: uploadPayload, fileName: uploadPayloadName } = await normalizeFileGdbZip(file, baseName);

    let token = "";
    try {
        token = await getPortalToken();
    } catch {
        // Token optional if using fallback
    }

    const endpoints = [
        `${portalUrl}/sharing/rest/content/features/generate`,
        "https://www.arcgis.com/sharing/rest/content/features/generate",
    ];

    const publishParameters = {
        name: baseName,
        targetSR: { wkid: 4326 },
        maxRecordCount: 100000,
        enforceInputFileSizeLimit: false,
        enforceOutputJsonSizeLimit: false,
    };

    let resultJson: any = null;
    let lastError = "";

    for (const url of endpoints) {
        try {
            const formData = new FormData();
            formData.append("file", uploadPayload, uploadPayloadName);
            formData.append("filetype", "fileGeodatabase");
            formData.append("publishParameters", JSON.stringify(publishParameters));
            formData.append("f", "json");
            if (token && url.includes("cimic.com.au")) {
                formData.append("token", token);
            }

            const response = await fetch(url, { method: "POST", body: formData });
            if (!response.ok) {
                lastError = `Server returned HTTP ${response.status}`;
                continue;
            }

            const data = await response.json();
            if (data?.error) {
                lastError = data.error.message || JSON.stringify(data.error);
                continue;
            }

            if (data?.featureCollection) {
                if (data.featureCollection.layers?.length === 0) {
                    throw new Error("No spatial layers found in this File Geodatabase. The geodatabase appears to be empty or contains only non-spatial tables.");
                }
                resultJson = data;
                break;
            }
        } catch (err: any) {
            if (err?.message?.includes("No spatial layers found")) throw err;
            lastError = err?.message || String(err);
        }
    }

    if (!resultJson || !resultJson.featureCollection?.layers?.length) {
        throw new Error(
            lastError || "Failed to parse File Geodatabase. Ensure the archive contains a valid .gdb folder with spatial feature classes."
        );
    }

    const rawLayers: any[] = resultJson.featureCollection.layers;
    const isMultiLayer = rawLayers.length > 1;

    const items: ShapefileSubItem[] = rawLayers.map((l: any, idx: number) => {
        const def = l.layerDefinition || {};
        const fSet = l.featureSet || {};
        const rawFeatures = fSet.features || [];
        const layerName = def.name || `${baseName}_Layer${idx + 1}`;

        let geomType: "point" | "polyline" | "polygon" = "polygon";
        const esriGeomType = (def.geometryType || fSet.geometryType || "").toLowerCase();
        if (esriGeomType.includes("point")) geomType = "point";
        else if (esriGeomType.includes("line")) geomType = "polyline";
        else if (esriGeomType.includes("polygon")) geomType = "polygon";

        if (fSet.exceededTransferLimit) {
            console.warn(`[AddLayer] Layer "${layerName}" was truncated by ArcGIS server limit at ${rawFeatures.length} features.`);
        }

        const { detectedCrs, detectedPrjName } = detectGdbLayerCrs(l);
        const geoJsonFeatures = convertEsriFeaturesToGeoJson(rawFeatures);

        return {
            name: layerName,
            geometryType: geomType,
            featureCount: rawFeatures.length,
            rawGeoJson: { type: "FeatureCollection", features: geoJsonFeatures },
            selected: !isMultiLayer,
            detectedCrs,
            detectedPrjName,
            selectedCrs: detectedCrs ? undefined : inferFallbackCrs(geoJsonFeatures),
        };
    });

    const firstItem = items.find(i => i.detectedCrs || i.detectedPrjName);
    return {
        fileName: file.name,
        items,
        detectedCrs: firstItem?.detectedCrs,
        prjName: firstItem?.detectedPrjName,
    };
}

export async function parseGeoJsonFile(file: File): Promise<ParsedShapefileData> {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const col = parsed.type === "FeatureCollection" ? parsed : { type: "FeatureCollection", features: parsed.type === "Feature" ? [parsed] : [{ type: "Feature", geometry: parsed, properties: {} }] };
    const baseName = file.name.replace(/\.[^/.]+$/, "");
    const items = buildSubItemsFromGeoJson(col, baseName);
    return { fileName: file.name, items, detectedCrs: "EPSG:4326" };
}

export async function parseKmlFile(file: File): Promise<ParsedShapefileData> {
    const text = await file.text();
    const dom = new DOMParser().parseFromString(text, "text/xml");
    const geojson = kml(dom);
    const baseName = file.name.replace(/\.[^/.]+$/, "");
    const items = buildSubItemsFromGeoJson(geojson, baseName);
    return { fileName: file.name, items, detectedCrs: "EPSG:4326" };
}

export async function parseKmzFile(file: File): Promise<ParsedShapefileData> {
    const buffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(buffer);
    const kmlKey = Object.keys(zip.files).find(k => k.toLowerCase().endsWith(".kml"));
    if (!kmlKey) throw new Error("KMZ archive contains no .kml document.");
    const kmlText = await zip.files[kmlKey].async("string");
    const dom = new DOMParser().parseFromString(kmlText, "text/xml");
    const geojson = kml(dom);
    const baseName = file.name.replace(/\.[^/.]+$/, "");
    const items = buildSubItemsFromGeoJson(geojson, baseName);
    return { fileName: file.name, items, detectedCrs: "EPSG:4326" };
}
