/**
 * Pure client-side File Geodatabase (.gdb / .gdb.zip) reader built directly on binary .gdbtable/.gdbtablx specs.
 * Eliminates server record caps (100 limit), upload caps (2 MB), and forced CRS conversions.
 */

import JSZip from "jszip";

import type { ParsedShapefileData, ShapefileSubItem } from "../../types/upload";
import { buildGdbCoordConverter, inferFallbackCrs } from "../addLayerGdbUtils";
import { parseGdbGeometryBlob } from "./fgdbGeometry";
import { BinaryCursor, convertEsriEpochDate, parseTablxRowOffsets } from "./fgdbPrimitives";
import { parseGdbTableSchema, type GdbFieldMeta, type GdbTableSchema } from "./fgdbSchema";

interface ParsedTableResult {
    schema: GdbTableSchema;
    rows: Record<string, any>[];
    features: any[];
}

function readFieldValue(
    cursor: BinaryCursor,
    field: GdbFieldMeta,
    oid: number,
    convertCoord: (pt: number[]) => number[]
): any {
    switch (field.type) {
        case 0: return cursor.readInt16();
        case 1: return cursor.readInt32();
        case 2: return cursor.readFloat32();
        case 3: return cursor.readFloat64();
        case 4:
        case 12: return cursor.readUtf8(cursor.readVarUInt());
        case 5: return convertEsriEpochDate(cursor.readFloat64());
        case 6: return oid;
        case 7: return field.geomMeta ? parseGdbGeometryBlob(cursor, field.geomMeta, convertCoord) : null;
        case 8:
        case 9: {
            const len = cursor.readVarUInt();
            cursor.offset += len;
            return null;
        }
        case 10:
        case 11: return cursor.readUuid();
        case 13: return cursor.readInt64();
        case 14: return convertEsriEpochDate(cursor.readFloat64());
        case 15: return cursor.readFloat64();
        case 16: {
            const val = convertEsriEpochDate(cursor.readFloat64());
            cursor.offset += 2;
            return val;
        }
        default: return undefined;
    }
}

function parseSingleGdbTable(
    tableBuf: ArrayBuffer,
    tablxBuf: ArrayBuffer | null,
    convertCoord: (pt: number[]) => number[]
): ParsedTableResult {
    const schema = parseGdbTableSchema(tableBuf);
    const view = new DataView(tableBuf);
    const nullByteCount = Math.ceil(schema.nullableCount / 8);
    const rows: Record<string, any>[] = [];
    const features: any[] = [];

    let rowPositions: { oid: number; offset: number }[] = [];
    if (tablxBuf) {
        rowPositions = parseTablxRowOffsets(tablxBuf);
    } else if (schema.nRows > 0) {
        let pos = schema.dataStartOffset;
        let oid = 1;
        while (pos + 4 <= tableBuf.byteLength && rows.length < schema.nRows) {
            const rawLen = view.getInt32(pos, true);
            if (rawLen === 0) break;
            if (rawLen > 0) rowPositions.push({ oid, offset: pos });
            pos += 4 + Math.abs(rawLen);
            oid++;
        }
    }

    for (const { oid, offset } of rowPositions) {
        if (offset + 4 > tableBuf.byteLength) continue;
        const rowLen = view.getInt32(offset, true);
        if (rowLen <= 0 || offset + 4 + rowLen > tableBuf.byteLength) continue;

        const cursor = new BinaryCursor(tableBuf, offset + 4, rowLen);
        const nullFlags: number[] = [];
        for (let i = 0; i < nullByteCount; i++) nullFlags.push(cursor.readUint8());

        let nullIdx = 0;
        let geometry: any = null;
        const props: Record<string, any> = {};

        for (const field of schema.fields) {
            if (field.nullable) {
                const isNull = (nullFlags[nullIdx >> 3] & (1 << (nullIdx % 8))) !== 0;
                nullIdx++;
                if (isNull) continue;
            }
            const val = readFieldValue(cursor, field, oid, convertCoord);
            if (field.type === 7) geometry = val;
            else if (val !== undefined) props[field.name] = val;
        }

        rows.push(props);
        if (schema.geomField && geometry) {
            features.push({ type: "Feature", geometry, properties: props });
        }
    }

    return { schema, rows, features };
}

/**
 * Parses all spatial feature classes inside an Esri File Geodatabase archive completely client-side.
 */
export async function parseFileGdbLocally(file: File): Promise<ParsedShapefileData> {
    const buffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(buffer);

    const fileMap = new Map<string, JSZip.JSZipObject>();
    for (const [key, entry] of Object.entries(zip.files)) {
        if (!entry.dir) {
            const base = key.split(/[/\\]/).pop()?.toLowerCase() || "";
            if (base) fileMap.set(base, entry);
        }
    }

    const catEntry = fileMap.get("a00000001.gdbtable");
    if (!catEntry) {
        throw new Error("Invalid File Geodatabase archive: missing GDB_SystemCatalog (a00000001.gdbtable).");
    }

    const catBuf = await catEntry.async("arraybuffer");
    const catTablxEntry = fileMap.get("a00000001.gdbtablx");
    const catTablxBuf = catTablxEntry ? await catTablxEntry.async("arraybuffer") : null;
    const catalog = parseSingleGdbTable(catBuf, catTablxBuf, pt => pt);

    const userTables = catalog.rows
        .map((row, idx) => ({
            id: Number(row.ID ?? row.ObjectID ?? idx + 1),
            name: String(row.Name || ""),
        }))
        .filter(t => t.name && !/^GDB_/i.test(t.name) && t.id >= 1);

    if (userTables.length === 0) {
        throw new Error("No spatial layers found in this File Geodatabase. The geodatabase appears to be empty or contains only system tables.");
    }

    const items: ShapefileSubItem[] = [];
    for (const tbl of userTables) {
        const hexName = `a${tbl.id.toString(16).padStart(8, "0")}`;
        if (fileMap.has(`${hexName}.cdf`)) {
            throw new Error(`Compressed File Geodatabase table "${tbl.name}" (.cdf) requires server fallback.`);
        }
        const tblEntry = fileMap.get(`${hexName}.gdbtable`);
        if (!tblEntry) continue;

        const tblBuf = await tblEntry.async("arraybuffer");
        const schema = parseGdbTableSchema(tblBuf);
        if (!schema.geomField?.geomMeta) continue; // Skip non-spatial attribute tables

        const { prjName, canProject, targetCrs, convert } = buildGdbCoordConverter(schema.geomField.geomMeta.wkt);
        const tablxEntry = fileMap.get(`${hexName}.gdbtablx`);
        const tablxBuf = tablxEntry ? await tablxEntry.async("arraybuffer") : null;
        const parsed = parseSingleGdbTable(tblBuf, tablxBuf, convert);
        if (schema.nRows > 0 && parsed.features.length === 0) {
            throw new Error(`Could not decode geometries in "${tbl.name}"; falling back.`);
        }
        if (parsed.features.length === 0) continue;

        const firstType = parsed.features[0]?.geometry?.type || "Polygon";
        const geomType: "point" | "polyline" | "polygon" = firstType.includes("Point")
            ? "point"
            : firstType.includes("Line")
              ? "polyline"
              : "polygon";

        items.push({
            name: tbl.name,
            geometryType: geomType,
            featureCount: parsed.features.length,
            rawGeoJson: { type: "FeatureCollection", features: parsed.features },
            selected: false,
            detectedPrjName: prjName,
            detectedCrs: canProject ? (targetCrs || "EPSG:4326") : undefined,
            selectedCrs: canProject ? undefined : inferFallbackCrs(parsed.features),
        });
    }

    if (items.length === 0) {
        throw new Error("No spatial layers found in this File Geodatabase. The geodatabase appears to be empty or contains only non-spatial tables.");
    }

    if (items.length === 1) items[0].selected = true;
    return {
        fileName: file.name,
        items,
        prjName: items[0].detectedPrjName,
        detectedCrs: items[0].detectedCrs,
    };
}
