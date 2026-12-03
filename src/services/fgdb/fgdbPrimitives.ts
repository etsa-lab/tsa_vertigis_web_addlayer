/**
 * Low-level binary primitives, varint decoders, and .gdbtablx index reader for Esri File Geodatabases.
 */

const utf8Decoder = new TextDecoder("utf-8");
const utf16Decoder = new TextDecoder("utf-16le");

export class BinaryCursor {
    private view: DataView;
    private bytes: Uint8Array;
    public offset: number;
    public readonly length: number;

    constructor(buffer: ArrayBuffer, byteOffset = 0, byteLength?: number) {
        const len = byteLength ?? buffer.byteLength - byteOffset;
        this.view = new DataView(buffer, byteOffset, len);
        this.bytes = new Uint8Array(buffer, byteOffset, len);
        this.offset = 0;
        this.length = len;
    }

    public hasMore(): boolean {
        return this.offset < this.length;
    }

    public readUint8(): number {
        return this.bytes[this.offset++];
    }

    public readInt16(): number {
        const val = this.view.getInt16(this.offset, true);
        this.offset += 2;
        return val;
    }

    public readUint16(): number {
        const val = this.view.getUint16(this.offset, true);
        this.offset += 2;
        return val;
    }

    public readInt32(): number {
        const val = this.view.getInt32(this.offset, true);
        this.offset += 4;
        return val;
    }

    public readUint32(): number {
        const val = this.view.getUint32(this.offset, true);
        this.offset += 4;
        return val;
    }

    public readInt64(): number {
        const lo = this.view.getUint32(this.offset, true);
        const hi = this.view.getInt32(this.offset + 4, true);
        this.offset += 8;
        return hi * 4294967296 + lo;
    }

    public readFloat32(): number {
        const val = this.view.getFloat32(this.offset, true);
        this.offset += 4;
        return val;
    }

    public readFloat64(): number {
        const val = this.view.getFloat64(this.offset, true);
        this.offset += 8;
        return val;
    }

    public readVarUInt(): number {
        let res = 0;
        let shift = 0;
        while (this.offset < this.length) {
            const b = this.bytes[this.offset++];
            res += (b & 0x7f) * Math.pow(2, shift);
            if ((b & 0x80) === 0) break;
            shift += 7;
        }
        return res;
    }

    public readVarInt(): number {
        if (this.offset >= this.length) return 0;
        const b0 = this.bytes[this.offset++];
        const neg = (b0 & 0x40) !== 0;
        let res = b0 & 0x3f;
        if ((b0 & 0x80) !== 0) {
            let shift = 6;
            while (this.offset < this.length) {
                const b = this.bytes[this.offset++];
                res += (b & 0x7f) * Math.pow(2, shift);
                if ((b & 0x80) === 0) break;
                shift += 7;
            }
        }
        return neg ? -res : res;
    }

    public readUtf8(byteLen: number): string {
        if (byteLen <= 0) return "";
        const slice = this.bytes.subarray(this.offset, this.offset + byteLen);
        this.offset += byteLen;
        return utf8Decoder.decode(slice);
    }

    public readUtf16(charLen: number): string {
        if (charLen <= 0) return "";
        const slice = this.bytes.subarray(this.offset, this.offset + charLen * 2);
        this.offset += charLen * 2;
        return utf16Decoder.decode(slice);
    }

    public readBytes(byteLen: number): Uint8Array {
        const slice = this.bytes.slice(this.offset, this.offset + byteLen);
        this.offset += byteLen;
        return slice;
    }

    public readUuid(): string {
        const hex: string[] = [];
        for (let i = 0; i < 16; i++) {
            hex.push(this.bytes[this.offset++].toString(16).padStart(2, "0"));
        }
        return `{${hex.slice(0, 4).reverse().join("")}-${hex.slice(4, 6).reverse().join("")}-${hex.slice(6, 8).reverse().join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}}`.toUpperCase();
    }
}

export function convertEsriEpochDate(daysSince1899: number): string {
    const ms = Math.round((daysSince1899 - 25569) * 86400 * 1000);
    const d = new Date(ms);
    return isNaN(d.getTime()) ? String(daysSince1899) : d.toISOString();
}

function readLittleUintN(bytes: Uint8Array, pos: number, nBytes: number): number {
    let val = 0;
    for (let i = 0; i < nBytes; i++) {
        val += bytes[pos + i] * Math.pow(256, i);
    }
    return val;
}

export interface TablxRowEntry {
    oid: number;
    offset: number;
}

/**
 * Parses physical byte offsets and true 1-based OIDs for all active rows from a .gdbtablx index buffer.
 */
export function parseTablxRowOffsets(buffer: ArrayBuffer): TablxRowEntry[] {
    if (buffer.byteLength < 16) return [];
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    const n1024Blocks = view.getUint32(4, true);
    const nRows = view.getUint32(8, true);
    const offSize = view.getUint32(12, true);
    if (n1024Blocks === 0 || nRows === 0 || offSize < 4 || offSize > 8) return [];

    const blockTableBytes = n1024Blocks * 1024 * offSize;
    const trailerOffset = 16 + blockTableBytes;
    const blockIndices: number[] = [];

    if (trailerOffset + 16 <= buffer.byteLength) {
        const nBitmapWords = view.getUint32(trailerOffset, true);
        if (nBitmapWords > 0 && trailerOffset + 16 + nBitmapWords * 4 <= buffer.byteLength) {
            for (let w = 0; w < nBitmapWords; w++) {
                const word = view.getUint32(trailerOffset + 16 + w * 4, true);
                for (let bit = 0; bit < 32; bit++) {
                    if ((word & (1 << bit)) !== 0) blockIndices.push(w * 32 + bit);
                }
            }
        }
    }

    const offsets: TablxRowEntry[] = [];
    let pos = 16;
    for (let b = 0; b < n1024Blocks; b++) {
        const logicalBlock = blockIndices.length === n1024Blocks ? blockIndices[b] : b;
        const baseOid = logicalBlock * 1024;
        for (let entry = 0; entry < 1024 && pos + offSize <= buffer.byteLength; entry++) {
            const rowOffset = readLittleUintN(bytes, pos, offSize);
            if (rowOffset > 0) offsets.push({ oid: baseOid + entry + 1, offset: rowOffset });
            pos += offSize;
        }
    }
    return offsets;
}
