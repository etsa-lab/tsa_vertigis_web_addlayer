/**
 * Binary geometry blob decoder for Esri File Geodatabase shape buffers.
 */

import type { BinaryCursor } from "./fgdbPrimitives";
import type { GdbGeometryMeta } from "./fgdbSchema";

interface ShapeInfo {
    base: "point" | "mpoint" | "line" | "polygon";
    z: boolean;
    m: boolean;
    hasCurve: boolean;
}

const FIXED_SHAPE_TYPES: Record<number, ShapeInfo> = {
    1: { base: "point", z: false, m: false, hasCurve: false },
    3: { base: "line", z: false, m: false, hasCurve: false },
    4: { base: "polygon", z: false, m: false, hasCurve: false },
    5: { base: "polygon", z: false, m: false, hasCurve: false },
    8: { base: "mpoint", z: false, m: false, hasCurve: false },
    9: { base: "point", z: true, m: false, hasCurve: false },
    10: { base: "line", z: true, m: false, hasCurve: false },
    11: { base: "point", z: true, m: true, hasCurve: false },
    13: { base: "line", z: true, m: true, hasCurve: false },
    15: { base: "polygon", z: true, m: true, hasCurve: false },
    18: { base: "mpoint", z: true, m: true, hasCurve: false },
    19: { base: "polygon", z: true, m: false, hasCurve: false },
    20: { base: "mpoint", z: true, m: false, hasCurve: false },
    21: { base: "point", z: false, m: true, hasCurve: false },
    23: { base: "line", z: false, m: true, hasCurve: false },
    25: { base: "polygon", z: false, m: true, hasCurve: false },
    28: { base: "mpoint", z: false, m: true, hasCurve: false },
};

function resolveShapeInfo(rawType: number): ShapeInfo | null {
    if (FIXED_SHAPE_TYPES[rawType]) return FIXED_SHAPE_TYPES[rawType];
    const baseCode = rawType & 0xff;
    const z = ((rawType >>> 0) & 0x80000000) !== 0;
    const m = ((rawType >>> 0) & 0x40000000) !== 0;
    const hasCurve = ((rawType >>> 0) & 0x20000000) !== 0;

    if (baseCode === 50 || baseCode === 3) return { base: "line", z, m, hasCurve };
    if (baseCode === 51 || baseCode === 5 || baseCode === 4) return { base: "polygon", z, m, hasCurve };
    if (baseCode === 52 || baseCode === 1) return { base: "point", z, m, hasCurve };
    if (baseCode === 53 || baseCode === 8) return { base: "mpoint", z, m, hasCurve };
    return null;
}

function isRingClockwise(ring: number[][]): boolean {
    let sum = 0;
    for (let i = 1; i < ring.length; i++) {
        const prev = ring[i - 1];
        const cur = ring[i];
        sum += (cur[0] - prev[0]) * (cur[1] + prev[1]);
    }
    return sum > 0;
}

function groupPolygonRings(rings: number[][][]): number[][][][] {
    const polys: number[][][][] = [];
    for (const ring of rings) {
        if (isRingClockwise(ring) || polys.length === 0) {
            polys.push([ring]);
        } else {
            polys[polys.length - 1].push(ring);
        }
    }
    return polys;
}

/**
 * Decodes a single FileGDB shape field blob into a GeoJSON geometry object.
 */
export function parseGdbGeometryBlob(
    cursor: BinaryCursor,
    meta: GdbGeometryMeta,
    convertCoord: (pt: number[]) => number[]
): any | null {
    const len = cursor.readVarUInt();
    if (!len) return null;

    const expectedEnd = Math.min(cursor.length, cursor.offset + len);
    const rawType = cursor.readVarUInt();
    const shape = resolveShapeInfo(rawType);
    if (!shape) {
        cursor.offset = expectedEnd;
        return null;
    }

    const toAbs = (raw: number, origin: number, scale: number) => raw / scale + origin;
    const zOrig = meta.zOrigin ?? 0;
    const zScl = meta.zScale ?? 1;

    try {
        if (shape.base === "point") {
            const x = toAbs(cursor.readVarUInt(), meta.xOrigin, meta.xyScale);
            const y = toAbs(cursor.readVarUInt(), meta.yOrigin, meta.xyScale);
            const pt = shape.z ? [x, y, toAbs(cursor.readVarUInt(), zOrig, zScl)] : [x, y];
            cursor.offset = expectedEnd;
            return { type: "Point", coordinates: convertCoord(pt) };
        }

        if (shape.base === "mpoint") {
            const count = cursor.readVarUInt();
            if (count === 0) { cursor.offset = expectedEnd; return null; }
            for (let b = 0; b < 4; b++) cursor.readVarUInt(); // bbox
            const rawPts: number[][] = [];
            for (let i = 0; i < count; i++) rawPts.push([cursor.readVarInt(), cursor.readVarInt()]);
            if (shape.z) {
                for (let i = 0; i < count; i++) rawPts[i].push(cursor.readVarInt());
            }
            const outPts: number[][] = [];
            let ax = meta.xOrigin, ay = meta.yOrigin, az = zOrig;
            for (const p of rawPts) {
                ax += p[0] / meta.xyScale;
                ay += p[1] / meta.xyScale;
                if (shape.z && p.length > 2) {
                    az += p[2] / zScl;
                    outPts.push(convertCoord([ax, ay, az]));
                } else {
                    outPts.push(convertCoord([ax, ay]));
                }
            }
            cursor.offset = expectedEnd;
            return outPts.length === 1
                ? { type: "Point", coordinates: outPts[0] }
                : { type: "MultiPoint", coordinates: outPts };
        }

        // Polyline / Polygon
        const totalPoints = cursor.readVarUInt();
        const numParts = cursor.readVarUInt();
        if (totalPoints === 0 || numParts === 0) { cursor.offset = expectedEnd; return null; }
        if (shape.hasCurve) cursor.readVarUInt(); // nCurves (linearized vertices follow)

        for (let b = 0; b < 4; b++) cursor.readVarUInt(); // bbox

        const partLengths: number[] = [];
        let remaining = totalPoints;
        for (let p = 1; p < numParts; p++) {
            const plen = cursor.readVarUInt();
            partLengths.push(plen);
            remaining -= plen;
        }
        partLengths.push(remaining);

        const rawParts: number[][][] = [];
        for (let p = 0; p < numParts; p++) {
            const arr: number[][] = [];
            const cnt = partLengths[p];
            for (let i = 0; i < cnt; i++) {
                arr.push([cursor.readVarInt(), cursor.readVarInt()]);
            }
            rawParts.push(arr);
        }

        if (shape.z) {
            for (let p = 0; p < numParts; p++) {
                const cnt = partLengths[p];
                for (let i = 0; i < cnt; i++) {
                    rawParts[p][i].push(cursor.readVarInt());
                }
            }
        }

        let ax = meta.xOrigin, ay = meta.yOrigin, az = zOrig;
        const coordsParts: number[][][] = rawParts.map(part => {
            const line = part.map(raw => {
                ax += raw[0] / meta.xyScale;
                ay += raw[1] / meta.xyScale;
                if (shape.z && raw.length > 2) {
                    az += raw[2] / zScl;
                    return convertCoord([ax, ay, az]);
                }
                return convertCoord([ax, ay]);
            });
            if (shape.base === "polygon" && line.length > 0) {
                const first = line[0];
                const last = line[line.length - 1];
                if (first[0] !== last[0] || first[1] !== last[1]) line.push([...first]);
            }
            return line;
        });

        cursor.offset = expectedEnd;
        if (shape.base === "line") {
            return coordsParts.length === 1
                ? { type: "LineString", coordinates: coordsParts[0] }
                : { type: "MultiLineString", coordinates: coordsParts };
        }
        const grouped = groupPolygonRings(coordsParts);
        return grouped.length === 1
            ? { type: "Polygon", coordinates: grouped[0] }
            : { type: "MultiPolygon", coordinates: grouped };
    } catch {
        cursor.offset = expectedEnd;
        return null;
    }
}
