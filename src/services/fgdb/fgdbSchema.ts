/**
 * Binary table header and field schema decoder for Esri File Geodatabase .gdbtable files.
 */

const utf16Decoder = new TextDecoder("utf-16le");

export interface GdbGeometryMeta {
    wkt: string;
    geomFlags: number;
    xOrigin: number;
    yOrigin: number;
    xyScale: number;
    zOrigin?: number;
    zScale?: number;
    mOrigin?: number;
    mScale?: number;
}

export interface GdbFieldMeta {
    name: string;
    alias?: string;
    type: number;
    nullable: boolean;
    geomMeta?: GdbGeometryMeta;
}

export interface GdbTableSchema {
    nRows: number;
    dataStartOffset: number;
    geomTypeByte: number;
    fields: GdbFieldMeta[];
    nullableCount: number;
    geomField?: GdbFieldMeta;
}

const SCALAR_TYPES_WITH_DEFAULT = new Set([0, 1, 2, 3, 4, 5, 13, 14, 15, 16]);

function readUtf16Str(bytes: Uint8Array, pos: number, byteLen: number): string {
    if (byteLen <= 0) return "";
    return utf16Decoder.decode(bytes.subarray(pos, pos + byteLen));
}

function readGeometryFieldMeta(
    view: DataView,
    bytes: Uint8Array,
    startPos: number,
    dataStartOffset: number
): { geomMeta: GdbGeometryMeta; nextPos: number } {
    let pos = startPos;
    const wktByteLen = view.getUint16(pos, true);
    pos += 2;
    const wkt = readUtf16Str(bytes, pos, wktByteLen);
    pos += wktByteLen;

    const geomFlags = bytes[pos++];
    const xOrigin = view.getFloat64(pos, true);
    pos += 8;
    const yOrigin = view.getFloat64(pos, true);
    pos += 8;
    const xyScale = view.getFloat64(pos, true);
    pos += 8;

    let zOrigin: number | undefined;
    let zScale: number | undefined;
    if ((geomFlags & 2) !== 0) {
        zOrigin = view.getFloat64(pos, true);
        zScale = view.getFloat64(pos + 8, true);
        pos += 16;
    }

    let mOrigin: number | undefined;
    let mScale: number | undefined;
    if ((geomFlags & 4) !== 0) {
        mOrigin = view.getFloat64(pos, true);
        mScale = view.getFloat64(pos + 8, true);
        pos += 16;
    }

    // Skip tolerances: xyTolerance (+ optional zTolerance, mTolerance)
    pos += 8;
    if ((geomFlags & 2) !== 0) pos += 8;
    if ((geomFlags & 4) !== 0) pos += 8;

    // Skip xmin, ymin, xmax, ymax when present (geomFlags & 1 or always 4 doubles in modern GDB)
    if (pos + 32 <= dataStartOffset) {
        pos += 32;
    }

    // Locate grid count header (preceded by 0x00 marker, after optional zmin/zmax/mmin/mmax)
    let nextPos = dataStartOffset;
    for (let extra = 0; extra <= 32 && pos + extra + 5 <= dataStartOffset; extra += 8) {
        const marker = bytes[pos + extra];
        const gridCount = view.getUint32(pos + extra + 1, true);
        if (marker === 0 && gridCount >= 1 && gridCount <= 4) {
            const candidateEnd = pos + extra + 5 + gridCount * 8;
            if (candidateEnd <= dataStartOffset) {
                nextPos = candidateEnd;
                break;
            }
        }
    }

    return {
        geomMeta: { wkt, geomFlags, xOrigin, yOrigin, xyScale, zOrigin, zScale, mOrigin, mScale },
        nextPos,
    };
}

/**
 * Parses the .gdbtable header and field definitions.
 */
export function parseGdbTableSchema(buffer: ArrayBuffer): GdbTableSchema {
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);

    const nRows = view.getUint32(4, true);
    const lo = view.getUint32(32, true);
    const hi = view.getUint32(36, true);
    const fdOffset = hi * 4294967296 + lo;

    const fdSize = view.getUint32(fdOffset, true);
    const geomTypeByte = bytes[fdOffset + 8];
    const nFields = view.getUint16(fdOffset + 12, true);
    const dataStartOffset = fdOffset + 4 + fdSize;

    let pos = fdOffset + 14;
    const fields: GdbFieldMeta[] = [];
    let nullableCount = 0;
    let geomField: GdbFieldMeta | undefined;

    for (let i = 0; i < nFields && pos < dataStartOffset; i++) {
        let nameChars = bytes[pos++];
        while (nameChars === 0 && pos < dataStartOffset) nameChars = bytes[pos++];
        const name = readUtf16Str(bytes, pos, nameChars * 2);
        pos += nameChars * 2;

        const aliasChars = bytes[pos++];
        const alias = aliasChars > 0 ? readUtf16Str(bytes, pos, aliasChars * 2) : undefined;
        pos += aliasChars * 2;

        const type = bytes[pos++];
        let flag = 0;
        let geomMeta: GdbGeometryMeta | undefined;

        if (type === 4) {
            pos += 4; // uint32 max length
            flag = bytes[pos++];
        } else if (type === 7) {
            pos += 1; // geometry magic byte
            flag = bytes[pos++];
        } else {
            pos += 1; // scalar byte width
            flag = bytes[pos++];
        }

        const nullable = (flag & 1) !== 0;
        if (nullable) nullableCount++;

        if ((flag & 4) !== 0 && SCALAR_TYPES_WITH_DEFAULT.has(type)) {
            const defLen = bytes[pos++];
            pos += defLen;
        }

        if (type === 7) {
            const parsedGeom = readGeometryFieldMeta(view, bytes, pos, dataStartOffset);
            geomMeta = parsedGeom.geomMeta;
            pos = parsedGeom.nextPos;
        }

        const field: GdbFieldMeta = { name, alias, type, nullable, geomMeta };
        fields.push(field);
        if (type === 7) geomField = field;
    }

    return { nRows, dataStartOffset, geomTypeByte, fields, nullableCount, geomField };
}
