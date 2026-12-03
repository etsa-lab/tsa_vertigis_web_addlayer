/**
 * Helpers for normalizing File Geodatabase archives and converting Esri FeatureCollection responses.
 */

import JSZip from "jszip";
import proj4 from "proj4";
import type { SupportedCrs } from "../types/upload";
import { applyGda2020To1150Wkt } from "./addLayerUploadGeometry";

export interface NormalizedGdbPayload {
    payload: Blob | File;
    fileName: string;
}

/**
 * Ensures File Geodatabase .gdbtable files sit inside a `<name>.gdb/` folder inside the archive.
 */
export async function normalizeFileGdbZip(file: File, baseName: string): Promise<NormalizedGdbPayload> {
    try {
        const buf = await file.arrayBuffer();
        const srcZip = await JSZip.loadAsync(buf);
        const fileKeys = Object.keys(srcZip.files);
        const hasGdbFolder = fileKeys.some(k => /\.gdb[/\\]/i.test(k));

        if (!hasGdbFolder && fileKeys.some(k => /\.gdbtable$/i.test(k))) {
            const destZip = new JSZip();
            const folder = destZip.folder(`${baseName}.gdb`);
            for (const [name, entry] of Object.entries(srcZip.files)) {
                if (!entry.dir) {
                    folder?.file(name, await entry.async("uint8array"));
                }
            }
            return {
                payload: await destZip.generateAsync({ type: "blob" }),
                fileName: `${baseName}.gdb.zip`,
            };
        }
    } catch (normErr) {
        console.warn("[AddLayer] GDB zip normalization warning:", normErr);
    }
    return { payload: file, fileName: file.name };
}

function extractFirstEsriCoord(geom: any): [number, number] | null {
    if (!geom) return null;
    if (typeof geom.x === "number" && typeof geom.y === "number") return [geom.x, geom.y];
    if (Array.isArray(geom.paths?.[0]?.[0])) return [geom.paths[0][0][0], geom.paths[0][0][1]];
    if (Array.isArray(geom.rings?.[0]?.[0])) return [geom.rings[0][0][0], geom.rings[0][0][1]];
    if (Array.isArray(geom.points?.[0])) return [geom.points[0][0], geom.points[0][1]];
    return null;
}

export function crsDisplayName(crs?: SupportedCrs, prjName?: string): string {
    if (prjName) return prjName.replace(/_/g, " ");
    switch (crs) {
        case "EPSG:28355":
            return "GDA94 / MGA Zone 55 (EPSG:28355)";
        case "EPSG:7855":
            return "GDA2020 / MGA Zone 55 (EPSG:7855)";
        case "EPSG:4326":
            return "WGS 84 (EPSG:4326)";
        case "EPSG:3857":
            return "Web Mercator (EPSG:3857)";
        default:
            return "Unknown CRS";
    }
}

/**
 * Determines the coordinate system of a single Esri FeatureCollection layer.
 * Returns undefined fields if no spatial reference can be reliably detected.
 */
export function detectGdbLayerCrs(layer: any): { detectedCrs?: SupportedCrs; detectedPrjName?: string } {
    const fSet = layer?.featureSet || {};
    const def = layer?.layerDefinition || {};
    const firstFeat = fSet.features?.[0];

    const sr =
        fSet.spatialReference ||
        firstFeat?.geometry?.spatialReference ||
        def.extent?.spatialReference ||
        def.spatialReference;

    const wkid: number | undefined = sr?.latestWkid || sr?.wkid;
    const wktMatch = typeof sr?.wkt === "string" ? sr.wkt.match(/PROJCS\["([^"]+)"/i) || sr.wkt.match(/GEOGCS\["([^"]+)"/i) : null;

    const sample = extractFirstEsriCoord(firstFeat?.geometry);
    if (sample) {
        const [sx, sy] = sample;
        if (Math.abs(sx) <= 180 && Math.abs(sy) <= 90) {
            return { detectedCrs: "EPSG:4326", detectedPrjName: wktMatch?.[1] || "WGS 84 (EPSG:4326)" };
        }
        if (sx >= 100000 && sx <= 900000 && sy >= 1000000 && sy <= 10000000) {
            const code: SupportedCrs = wkid === 7855 ? "EPSG:7855" : "EPSG:28355";
            return { detectedCrs: code, detectedPrjName: wktMatch?.[1] || crsDisplayName(code) };
        }
        if (Math.abs(sx) > 1000000 || Math.abs(sy) > 1000000) {
            const code: SupportedCrs = wkid === 28355 ? "EPSG:28355" : wkid === 7855 ? "EPSG:7855" : "EPSG:3857";
            return { detectedCrs: code, detectedPrjName: wktMatch?.[1] || crsDisplayName(code) };
        }
    }

    if (wkid === 3857 || wkid === 102100) return { detectedCrs: "EPSG:3857", detectedPrjName: crsDisplayName("EPSG:3857") };
    if (wkid === 28355) return { detectedCrs: "EPSG:28355", detectedPrjName: crsDisplayName("EPSG:28355") };
    if (wkid === 7855) return { detectedCrs: "EPSG:7855", detectedPrjName: crsDisplayName("EPSG:7855") };
    if (wkid === 4326) return { detectedCrs: "EPSG:4326", detectedPrjName: crsDisplayName("EPSG:4326") };
    if (wktMatch?.[1]) return { detectedCrs: "EPSG:4326", detectedPrjName: wktMatch[1] };

    return {};
}

/**
 * Converts Esri JSON feature geometries to GeoJSON Feature objects.
 */
export function convertEsriFeaturesToGeoJson(rawFeatures: any[]): any[] {
    return rawFeatures
        .map((f: any, fIdx: number) => {
            let geometry: any = null;
            if (f.geometry?.rings) {
                geometry = { type: "Polygon", coordinates: f.geometry.rings };
            } else if (f.geometry?.paths) {
                geometry = {
                    type: f.geometry.paths.length > 1 ? "MultiLineString" : "LineString",
                    coordinates: f.geometry.paths.length > 1 ? f.geometry.paths : f.geometry.paths[0],
                };
            } else if (f.geometry?.points) {
                geometry = { type: "MultiPoint", coordinates: f.geometry.points };
            } else if (f.geometry?.x !== undefined && f.geometry?.y !== undefined) {
                geometry = {
                    type: "Point",
                    coordinates:
                        typeof f.geometry.z === "number"
                            ? [f.geometry.x, f.geometry.y, f.geometry.z]
                            : [f.geometry.x, f.geometry.y],
                };
            }
            return {
                type: "Feature",
                geometry,
                properties: f.attributes || { OBJECTID: fIdx + 1 },
            };
        })
        .filter((f: any) => Boolean(f.geometry));
}

export function inferFallbackCrs(rawFeatures: any[]): SupportedCrs {
    const firstCoord = rawFeatures?.[0]?.geometry?.coordinates;
    let pt: any = firstCoord;
    while (Array.isArray(pt) && Array.isArray(pt[0])) pt = pt[0];
    if (Array.isArray(pt) && typeof pt[0] === "number" && typeof pt[1] === "number") {
        if (Math.abs(pt[0]) <= 180 && Math.abs(pt[1]) <= 90) return "EPSG:4326";
    }
    return "EPSG:28355";
}

export async function readZipPrjMap(buffer: ArrayBuffer): Promise<Map<string, string>> {
    const prjMap = new Map<string, string>();
    try {
        const zip = await JSZip.loadAsync(buffer);
        const prjKeys = Object.keys(zip.files).filter(k => k.toLowerCase().endsWith(".prj"));
        for (const k of prjKeys) {
            const prjStr = await zip.files[k].async("string");
            const match = prjStr.match(/PROJCS\["([^"]+)"/i) || prjStr.match(/GEOGCS\["([^"]+)"/i);
            if (match) {
                const normKey = k.replace(/\\/g, "/").replace(/\.prj$/i, "").toLowerCase();
                prjMap.set(normKey, match[1]);
            }
        }
    } catch {
        // Not a zip or prj unreadable
    }
    return prjMap;
}

export function buildGdbCoordConverter(wkt?: string): {
    prjName?: string;
    canProject: boolean;
    targetCrs?: SupportedCrs;
    convert: (pt: number[]) => number[];
} {
    if (!wkt) return { canProject: false, convert: pt => pt };
    const match = wkt.match(/PROJCS\["([^"]+)"/i) || wkt.match(/GEOGCS\["([^"]+)"/i);
    const prjName = match?.[1];

    // Bypass proj4 WKT parsing for Web Mercator Auxiliary Sphere (SPHEROID[...,0.0] causes ~20km latitude shift)
    if (/web[_ ]?mercator|mercator[_ ]?auxiliary[_ ]?sphere|\b3857\b|\b102100\b/i.test(wkt)) {
        return {
            prjName: prjName || "Web Mercator (EPSG:3857)",
            canProject: true,
            targetCrs: "EPSG:3857",
            convert: pt => pt,
        };
    }

    if (/gcs[_ ]?wgs[_ ]?1984|\b4326\b/i.test(wkt) && !/PROJCS\[/i.test(wkt)) {
        return {
            prjName: prjName || "WGS 84 (EPSG:4326)",
            canProject: true,
            targetCrs: "EPSG:4326",
            convert: pt => pt,
        };
    }

    const adjustedWkt = applyGda2020To1150Wkt(wkt);
    let sourceProj: any = null;
    try {
        sourceProj = proj4(adjustedWkt, "EPSG:4326");
    } catch {
        if (/gda.*1994.*55|28355/i.test(wkt)) sourceProj = proj4("EPSG:28355", "EPSG:4326");
        else if (/gda.*2020.*55|7855/i.test(wkt)) sourceProj = proj4("EPSG:7855", "EPSG:4326");
    }

    if (!sourceProj) return { prjName, canProject: false, convert: pt => pt };

    return {
        prjName,
        canProject: true,
        targetCrs: "EPSG:4326",
        convert: (pt: number[]) => {
            const [lon, lat] = sourceProj.forward([pt[0], pt[1]]);
            return pt.length > 2 ? [lon, lat, pt[2]] : [lon, lat];
        },
    };
}
