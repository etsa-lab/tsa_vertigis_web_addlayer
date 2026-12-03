/**
 * Geometry projection and builder utilities for local uploaded files.
 */

import Point from "@arcgis/core/geometry/Point";
import Polygon from "@arcgis/core/geometry/Polygon";
import Polyline from "@arcgis/core/geometry/Polyline";
import Graphic from "@arcgis/core/Graphic";
import SimpleRenderer from "@arcgis/core/renderers/SimpleRenderer";
import SimpleFillSymbol from "@arcgis/core/symbols/SimpleFillSymbol";
import SimpleLineSymbol from "@arcgis/core/symbols/SimpleLineSymbol";
import SimpleMarkerSymbol from "@arcgis/core/symbols/SimpleMarkerSymbol";
import proj4 from "proj4";

import type { SupportedCrs } from "../types/upload";

// Inverse EPSG:8048 (GDA2020 -> GDA94) so GDA2020 aligns cleanly with EPSG:3857 services anchored via WKID 1150 (GDA94=WGS84 null)
const GDA2020_TO_1150_TOWGS84 = "-0.06155,0.01087,0.04019,-0.0394924,-0.0327221,-0.0328979,0.009994";
const GDA2020_TO_1150_GEOG = `+proj=longlat +ellps=GRS80 +towgs84=${GDA2020_TO_1150_TOWGS84} +no_defs`;

proj4.defs("EPSG:28355", "+proj=utm +zone=55 +south +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs");
proj4.defs("EPSG:7855", `+proj=utm +zone=55 +south +ellps=GRS80 +towgs84=${GDA2020_TO_1150_TOWGS84} +units=m +no_defs`);

export function applyGda2020To1150Wkt(wkt: string): string {
    if (!wkt || /TOWGS84/i.test(wkt) || !/GDA[_ ]?2020|\b785\d\b|\b7844\b/i.test(wkt)) return wkt;
    return wkt.replace(/(SPHEROID\[[^\]]*\])/i, `$1,TOWGS84[${GDA2020_TO_1150_TOWGS84}]`);
}

function shiftCoordArray(coords: any, fn: (c: number[]) => number[]): any {
    if (!Array.isArray(coords)) return coords;
    if (typeof coords[0] === "number") return fn(coords);
    return coords.map(c => shiftCoordArray(c, fn));
}

export function alignGda2020GeoJsonTo1150(col: any): any {
    if (!col?.features?.length) return col;
    const tx = proj4(GDA2020_TO_1150_GEOG, "EPSG:4326");
    return {
        ...col,
        features: col.features.map((f: any) =>
            f?.geometry?.coordinates
                ? { ...f, geometry: { ...f.geometry, coordinates: shiftCoordArray(f.geometry.coordinates, c => { const [x, y] = tx.forward([c[0], c[1]]); return c.length > 2 ? [x, y, c[2]] : [x, y]; }) } }
                : f
        ),
    };
}

const EARTH_RADIUS = 6378137;
const MAX_MERCATOR_LAT = 85.05112877980659;
const DEG_TO_RAD = Math.PI / 180;

function lonLatTo3857(lon: number, lat: number): [number, number] {
    const clampedLat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
    const x = lon * DEG_TO_RAD * EARTH_RADIUS;
    const y = Math.log(Math.tan(Math.PI / 4 + (clampedLat * DEG_TO_RAD) / 2)) * EARTH_RADIUS;
    return [x, y];
}

export function projectCoordTo3857(coord: [number, number], sourceCrs: SupportedCrs): [number, number] {
    if (sourceCrs === "EPSG:3857") return coord;
    try {
        let [x, y] = coord;
        let effectiveCrs = sourceCrs;
        if (Math.abs(x) <= 180 && Math.abs(y) <= 90) {
            if (x < 0 && y > 0) { const tmp = x; x = y; y = tmp; }
            return lonLatTo3857(x, y);
        } else if (effectiveCrs === "EPSG:4326") {
            if (x >= 100000 && x <= 900000 && y >= 1000000 && y <= 10000000) effectiveCrs = "EPSG:28355";
            else if (y >= 100000 && y <= 900000 && x >= 1000000 && x <= 10000000) { const tmp = x; x = y; y = tmp; effectiveCrs = "EPSG:28355"; }
            else if (Math.abs(x) > 1000000 || Math.abs(y) > 1000000) return [x, y];
        } else if (effectiveCrs.startsWith("EPSG:2835") || effectiveCrs.startsWith("EPSG:785")) {
            if (x > 1000000 && y < 1000000) { const tmp = x; x = y; y = tmp; }
        }
        const [projX, projY] = proj4(effectiveCrs, "EPSG:3857", [x, y]);
        return [projX, projY];
    } catch {
        return coord;
    }
}

export function buildPointGraphic(
    x: number,
    y: number,
    z: number | undefined,
    sourceCrs: SupportedCrs,
    attributes: Record<string, any>
): Graphic | null {
    if (isNaN(x) || isNaN(y)) return null;
    const [projX, projY] = projectCoordTo3857([x, y], sourceCrs);
    const geometry = new Point({
        x: projX,
        y: projY,
        z: typeof z === "number" && !isNaN(z) ? z : undefined,
        spatialReference: { wkid: 3857 },
    });
    return new Graphic({ geometry, attributes });
}

export function buildGeoJsonGraphic(
    geoJsonFeature: any,
    sourceCrs: SupportedCrs,
    objectId: number
): Graphic | null {
    const geom = geoJsonFeature?.geometry;
    if (!geom || !geom.type) return null;
    const rawAttrs = geoJsonFeature.properties || {};
    const attributes = { OBJECTID: objectId, ...rawAttrs };

    const type = geom.type;
    const coords = geom.coordinates;

    if (type === "Point") {
        const [x, y] = projectCoordTo3857([coords[0], coords[1]], sourceCrs);
        const z = typeof coords[2] === "number" ? coords[2] : undefined;
        return new Graphic({
            geometry: new Point({ x, y, z, spatialReference: { wkid: 3857 } }),
            attributes,
        });
    }

    if (type === "MultiPoint") {
        const points = coords.map((c: number[]) => projectCoordTo3857([c[0], c[1]], sourceCrs));
        const [x, y] = points[0] || [0, 0];
        return new Graphic({
            geometry: new Point({ x, y, spatialReference: { wkid: 3857 } }),
            attributes,
        });
    }

    if (type === "LineString") {
        const path = coords.map((c: number[]) => projectCoordTo3857([c[0], c[1]], sourceCrs));
        return new Graphic({
            geometry: new Polyline({ paths: [path], spatialReference: { wkid: 3857 } }),
            attributes,
        });
    }

    if (type === "MultiLineString") {
        const paths = coords.map((line: number[][]) =>
            line.map(c => projectCoordTo3857([c[0], c[1]], sourceCrs))
        );
        return new Graphic({
            geometry: new Polyline({ paths, spatialReference: { wkid: 3857 } }),
            attributes,
        });
    }

    if (type === "Polygon") {
        const rings = coords.map((ring: number[][]) =>
            ring.map(c => projectCoordTo3857([c[0], c[1]], sourceCrs))
        );
        return new Graphic({
            geometry: new Polygon({ rings, spatialReference: { wkid: 3857 } }),
            attributes,
        });
    }

    if (type === "MultiPolygon") {
        const rings: number[][][] = [];
        for (const poly of coords) {
            for (const ring of poly) {
                rings.push(ring.map((c: number[]) => projectCoordTo3857([c[0], c[1]], sourceCrs)));
            }
        }
        return new Graphic({
            geometry: new Polygon({ rings, spatialReference: { wkid: 3857 } }),
            attributes,
        });
    }

    return null;
}

const PALETTE = [
    { point: [0, 168, 232], line: [0, 140, 200], fill: [0, 168, 232, 0.3] },
    { point: [247, 127, 0], line: [214, 100, 0], fill: [247, 127, 0, 0.3] },
    { point: [40, 167, 69], line: [30, 130, 50], fill: [40, 167, 69, 0.3] },
    { point: [142, 68, 173], line: [115, 50, 145], fill: [142, 68, 173, 0.3] },
    { point: [233, 30, 99], line: [190, 20, 80], fill: [233, 30, 99, 0.3] },
];

export function createDefaultRenderer(
    geometryType: "point" | "polyline" | "polygon",
    colorIndex = 0
): SimpleRenderer {
    const pal = PALETTE[colorIndex % PALETTE.length];
    if (geometryType === "point") {
        return new SimpleRenderer({
            symbol: new SimpleMarkerSymbol({
                style: "circle",
                color: [...pal.point, 0.9],
                size: 9.5,
                outline: { color: [255, 255, 255, 1], width: 1.5 },
            }),
        });
    }
    if (geometryType === "polyline") {
        return new SimpleRenderer({
            symbol: new SimpleLineSymbol({
                style: "solid",
                color: [...pal.line, 0.95],
                width: 1,
            }),
        });
    }
    return new SimpleRenderer({
        symbol: new SimpleFillSymbol({
            style: "solid",
            color: pal.fill,
            outline: { color: [...pal.line, 1], width: 1 },
        }),
    });
}

export { computeGraphicsExtent } from "../utils/extentUtils";
