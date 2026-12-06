// Android binary XML (compiled AndroidManifest.xml inside an APK): just enough to rename the app.
// The string pool is decoded, edited and re-encoded; attribute values are patched in place.
// Indices of existing strings never change (the resource map ties the first ones to attribute ids),
// new strings are appended at the end.

const RES_STRING_POOL = 0x0001;
const RES_XML = 0x0003;
const RES_XML_START_ELEMENT = 0x0102;
const UTF8_FLAG = 0x100;

export const TYPE_STRING = 0x03;
export const TYPE_INT_DEC = 0x10;

interface Pool {
  strings: string[];
  utf8: boolean;
  /** raw style data (offsets + spans) copied as is */
  styleCount: number;
  styles: Buffer;
  flags: number;
}

function decodeLen8(b: Buffer, p: number): [number, number] {
  const a = b[p];
  return a & 0x80 ? [((a & 0x7f) << 8) | b[p + 1], 2] : [a, 1];
}
function decodeLen16(b: Buffer, p: number): [number, number] {
  const a = b.readUInt16LE(p);
  return a & 0x8000 ? [((a & 0x7fff) << 16) | b.readUInt16LE(p + 2), 4] : [a, 2];
}

function parsePool(b: Buffer, start: number): Pool {
  const headerSize = b.readUInt16LE(start + 2);
  const count = b.readUInt32LE(start + 8);
  const styleCount = b.readUInt32LE(start + 12);
  const flags = b.readUInt32LE(start + 16);
  const stringsStart = b.readUInt32LE(start + 20);
  const stylesStart = b.readUInt32LE(start + 24);
  const size = b.readUInt32LE(start + 4);
  const utf8 = (flags & UTF8_FLAG) !== 0;
  const strings: string[] = [];
  for (let i = 0; i < count; i++) {
    const off = b.readUInt32LE(start + headerSize + i * 4);
    let p = start + stringsStart + off;
    if (utf8) {
      const [, n1] = decodeLen8(b, p); p += n1;
      const [len, n2] = decodeLen8(b, p); p += n2;
      strings.push(b.toString('utf8', p, p + len));
    } else {
      const [len, n] = decodeLen16(b, p); p += n;
      strings.push(b.toString('utf16le', p, p + len * 2));
    }
  }
  const styleOffsets = b.subarray(start + headerSize + count * 4, start + headerSize + count * 4 + styleCount * 4);
  const styles = styleCount ? Buffer.concat([styleOffsets, b.subarray(start + stylesStart, start + size)]) : Buffer.alloc(0);
  return { strings, utf8, styleCount, styles, flags };
}

function encodeLen8(n: number): Buffer {
  return n > 0x7f ? Buffer.from([0x80 | (n >> 8), n & 0xff]) : Buffer.from([n]);
}
function encodeLen16(n: number): Buffer {
  if (n > 0x7fff) { const b = Buffer.alloc(4); b.writeUInt16LE(0x8000 | (n >>> 16), 0); b.writeUInt16LE(n & 0xffff, 2); return b; }
  const b = Buffer.alloc(2); b.writeUInt16LE(n, 0); return b;
}

function encodePool(pool: Pool): Buffer {
  const datas: Buffer[] = [];
  const offsets: number[] = [];
  let off = 0;
  for (const s of pool.strings) {
    let d: Buffer;
    if (pool.utf8) {
      const u8 = Buffer.from(s, 'utf8');
      d = Buffer.concat([encodeLen8(s.length), encodeLen8(u8.length), u8, Buffer.from([0])]);
    } else {
      d = Buffer.concat([encodeLen16(s.length), Buffer.from(s, 'utf16le'), Buffer.from([0, 0])]);
    }
    offsets.push(off);
    datas.push(d);
    off += d.length;
  }
  let strData = Buffer.concat(datas);
  if (strData.length % 4) strData = Buffer.concat([strData, Buffer.alloc(4 - (strData.length % 4))]);
  const headerSize = 28;
  const offs = Buffer.alloc(pool.strings.length * 4);
  offsets.forEach((o, i) => offs.writeUInt32LE(o, i * 4));
  const styleOffsets = pool.styles.subarray(0, pool.styleCount * 4);
  const styleData = pool.styles.subarray(pool.styleCount * 4);
  const stringsStart = headerSize + offs.length + styleOffsets.length;
  const stylesStart = pool.styleCount ? stringsStart + strData.length : 0;
  const size = stringsStart + strData.length + styleData.length;
  const h = Buffer.alloc(headerSize);
  h.writeUInt16LE(RES_STRING_POOL, 0);
  h.writeUInt16LE(headerSize, 2);
  h.writeUInt32LE(size, 4);
  h.writeUInt32LE(pool.strings.length, 8);
  h.writeUInt32LE(pool.styleCount, 12);
  h.writeUInt32LE(pool.flags & ~1, 16); // not sorted any more
  h.writeUInt32LE(stringsStart, 20);
  h.writeUInt32LE(stylesStart, 24);
  return Buffer.concat([h, offs, styleOffsets, strData, styleData]);
}

export interface AxmlAttr {
  element: string;
  name: string;
  /** byte offset of the 20-byte attribute record inside the document body (after the string pool) */
  at: number;
  rawValue: number;
  dataType: number;
  data: number;
}

/** Editable compiled manifest. */
export class BinaryXml {
  private pool: Pool;
  private body: Buffer;

  constructor(buf: Buffer) {
    if (buf.readUInt16LE(0) !== RES_XML) throw new Error('not a binary XML document');
    const headerSize = buf.readUInt16LE(2);
    if (buf.readUInt16LE(headerSize) !== RES_STRING_POOL) throw new Error('string pool expected');
    const poolSize = buf.readUInt32LE(headerSize + 4);
    this.pool = parsePool(buf, headerSize);
    this.body = Buffer.from(buf.subarray(headerSize + poolSize));
  }

  get strings(): readonly string[] {
    return this.pool.strings;
  }

  /** Rewrites strings in place (same index): every use of the string changes. */
  mapStrings(fn: (s: string) => string): void {
    this.pool.strings = this.pool.strings.map(fn);
  }

  addString(s: string): number {
    this.pool.strings.push(s);
    return this.pool.strings.length - 1;
  }

  attributes(): AxmlAttr[] {
    const out: AxmlAttr[] = [];
    const b = this.body;
    let p = 0;
    while (p + 8 <= b.length) {
      const type = b.readUInt16LE(p);
      const size = b.readUInt32LE(p + 4);
      if (type === RES_XML_START_ELEMENT) {
        const ext = p + b.readUInt16LE(p + 2);
        const element = this.pool.strings[b.readUInt32LE(ext + 4)];
        const attrStart = b.readUInt16LE(ext + 8);
        const attrSize = b.readUInt16LE(ext + 10);
        const count = b.readUInt16LE(ext + 12);
        for (let i = 0; i < count; i++) {
          const a = ext + attrStart + i * attrSize;
          out.push({
            element,
            name: this.pool.strings[b.readUInt32LE(a + 4)],
            at: a,
            rawValue: b.readInt32LE(a + 8),
            dataType: b[a + 15],
            data: b.readInt32LE(a + 16),
          });
        }
      }
      if (size <= 0) break;
      p += size;
    }
    return out;
  }

  private find(element: string, name: string): AxmlAttr[] {
    return this.attributes().filter((a) => a.element === element && a.name === name);
  }

  /** Points the attribute at a new string of its own (other attributes sharing the old string are unaffected). */
  setString(element: string, name: string, value: string): number {
    const list = this.find(element, name);
    if (!list.length) throw new Error(`attribute ${element}@${name} not found`);
    const idx = this.addString(value);
    for (const a of list) {
      this.body.writeInt32LE(idx, a.at + 8);
      this.body[a.at + 15] = TYPE_STRING;
      this.body.writeInt32LE(idx, a.at + 16);
    }
    return list.length;
  }

  setInt(element: string, name: string, value: number): number {
    const list = this.find(element, name);
    if (!list.length) throw new Error(`attribute ${element}@${name} not found`);
    for (const a of list) {
      this.body.writeInt32LE(-1, a.at + 8); // no raw string
      this.body[a.at + 15] = TYPE_INT_DEC;
      this.body.writeInt32LE(value, a.at + 16);
    }
    return list.length;
  }

  getString(element: string, name: string): string | undefined {
    const a = this.find(element, name)[0];
    if (!a) return undefined;
    if (a.dataType === TYPE_STRING) return this.pool.strings[a.data];
    return a.rawValue >= 0 ? this.pool.strings[a.rawValue] : undefined;
  }

  getInt(element: string, name: string): number | undefined {
    return this.find(element, name)[0]?.data;
  }

  toBuffer(): Buffer {
    const pool = encodePool(this.pool);
    const h = Buffer.alloc(8);
    h.writeUInt16LE(RES_XML, 0);
    h.writeUInt16LE(8, 2);
    h.writeUInt32LE(8 + pool.length + this.body.length, 4);
    return Buffer.concat([h, pool, this.body]);
  }
}
