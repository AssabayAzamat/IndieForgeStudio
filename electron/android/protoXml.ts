// AndroidManifest.xml inside an Android App Bundle (.aab) is an aapt2 protobuf XmlNode, not binary XML.
// Tiny protobuf codec + the few aapt2 messages we touch (Resources.proto):
//   XmlNode      { 1 element: XmlElement, 2 text: string, 3 source }
//   XmlElement   { 1 namespace_declaration, 2 namespace_uri, 3 name, 4 attribute: XmlAttribute, 5 child: XmlNode }
//   XmlAttribute { 1 namespace_uri, 2 name, 3 value: string, 4 source, 5 resource_id, 6 compiled_item: Item }
//   Item         { 1 ref, 2 str: String{1 value}, 3 raw_str: RawString{1 value}, 4 styled_str, 5 file, 6 id, 7 prim: Primitive }
//   Primitive    { ..., 6 int_decimal_value: int32, ... }

interface Field {
  num: number;
  wire: number;
  /** varint value (wire 0) */
  v?: bigint;
  /** raw bytes (wire 1, 2, 5) */
  b?: Buffer;
  /** decoded sub-message (wire 2, when the schema says it is one) */
  msg?: Field[];
}

function readVarint(buf: Buffer, p: number): [bigint, number] {
  let r = 0n, shift = 0n, i = p;
  for (;;) {
    const byte = buf[i++];
    r |= BigInt(byte & 0x7f) << shift;
    if (!(byte & 0x80)) break;
    shift += 7n;
  }
  return [r, i];
}

function writeVarint(v: bigint): Buffer {
  if (v < 0n) v &= (1n << 64n) - 1n;
  const out: number[] = [];
  do {
    let byte = Number(v & 0x7fn);
    v >>= 7n;
    if (v) byte |= 0x80;
    out.push(byte);
  } while (v);
  return Buffer.from(out);
}

/** which length-delimited fields are messages, per message type */
type Schema = Record<string, Record<number, string>>;
const SCHEMA: Schema = {
  XmlNode: { 1: 'XmlElement', 3: 'Source' },
  XmlElement: { 1: 'Ns', 4: 'XmlAttribute', 5: 'XmlNode' },
  XmlAttribute: { 4: 'Source', 6: 'Item' },
  Item: { 1: 'Opaque', 2: 'StringMsg', 3: 'StringMsg', 4: 'Opaque', 5: 'Opaque', 6: 'Opaque', 7: 'Primitive' },
  StringMsg: {},
  Primitive: {},
  Ns: {},
  Source: {},
  Opaque: {},
};

function decode(buf: Buffer, type: string): Field[] {
  const out: Field[] = [];
  let p = 0;
  while (p < buf.length) {
    const [key, p1] = readVarint(buf, p);
    p = p1;
    const num = Number(key >> 3n), wire = Number(key & 7n);
    if (wire === 0) { const [v, p2] = readVarint(buf, p); out.push({ num, wire, v }); p = p2; }
    else if (wire === 1) { out.push({ num, wire, b: buf.subarray(p, p + 8) }); p += 8; }
    else if (wire === 5) { out.push({ num, wire, b: buf.subarray(p, p + 4) }); p += 4; }
    else if (wire === 2) {
      const [len, p2] = readVarint(buf, p);
      const b = buf.subarray(p2, p2 + Number(len));
      p = p2 + Number(len);
      const sub = SCHEMA[type]?.[num];
      out.push(sub && sub !== 'Opaque' ? { num, wire, msg: decode(b, sub) } : { num, wire, b });
    } else throw new Error('unsupported protobuf wire type ' + wire);
  }
  return out;
}

function encode(fields: Field[]): Buffer {
  const parts: Buffer[] = [];
  for (const f of fields) {
    parts.push(writeVarint(BigInt((f.num << 3) | f.wire)));
    if (f.wire === 0) parts.push(writeVarint(f.v!));
    else if (f.wire === 2) {
      const b = f.msg ? encode(f.msg) : f.b!;
      parts.push(writeVarint(BigInt(b.length)), b);
    } else parts.push(f.b!);
  }
  return Buffer.concat(parts);
}

const str = (f: Field | undefined) => (f?.b ? f.b.toString('utf8') : undefined);
const setStr = (fields: Field[], num: number, s: string) => {
  const f = fields.find((x) => x.num === num);
  if (f) { f.b = Buffer.from(s, 'utf8'); delete f.msg; }
  else fields.push({ num, wire: 2, b: Buffer.from(s, 'utf8') });
};

export class ProtoXml {
  private root: Field[];

  constructor(buf: Buffer) {
    this.root = decode(buf, 'XmlNode');
  }

  /** Visits every attribute: (element name, attribute name, attribute fields). */
  private eachAttr(fn: (element: string, name: string, attr: Field[]) => void) {
    const walkNode = (node: Field[]) => {
      const el = node.find((f) => f.num === 1)?.msg;
      if (!el) return;
      const elName = str(el.find((f) => f.num === 3)) || '';
      for (const f of el) {
        if (f.num === 4 && f.msg) fn(elName, str(f.msg.find((x) => x.num === 2)) || '', f.msg);
        if (f.num === 5 && f.msg) walkNode(f.msg);
      }
    };
    walkNode(this.root);
  }

  /** Rewrites every string attribute value (and its compiled string item). */
  mapStrings(fn: (s: string) => string): void {
    this.eachAttr((_e, _n, attr) => {
      const v = str(attr.find((f) => f.num === 3));
      if (v !== undefined && fn(v) !== v) setStr(attr, 3, fn(v));
      const item = attr.find((f) => f.num === 6)?.msg;
      for (const k of [2, 3]) {
        const s = item?.find((f) => f.num === k)?.msg;
        const sv = s && str(s.find((f) => f.num === 1));
        if (s && sv !== undefined && fn(sv) !== sv) setStr(s, 1, fn(sv));
      }
    });
  }

  private find(element: string, name: string): Field[][] {
    const out: Field[][] = [];
    this.eachAttr((e, n, a) => { if (e === element && n === name) out.push(a); });
    return out;
  }

  setString(element: string, name: string, value: string): number {
    const list = this.find(element, name);
    if (!list.length) throw new Error(`attribute ${element}@${name} not found`);
    for (const a of list) {
      setStr(a, 3, value);
      const item = a.find((f) => f.num === 6)?.msg;
      const s = item?.find((f) => f.num === 2 || f.num === 3)?.msg;
      if (s) setStr(s, 1, value);
    }
    return list.length;
  }

  setInt(element: string, name: string, value: number): number {
    const list = this.find(element, name);
    if (!list.length) throw new Error(`attribute ${element}@${name} not found`);
    for (const a of list) {
      setStr(a, 3, String(value));
      const item = a.find((f) => f.num === 6)?.msg;
      const prim = item?.find((f) => f.num === 7)?.msg;
      if (!prim) continue;
      // keep whichever integer form aapt2 used (6 = int_decimal_value, 7 = int_hexadecimal_value)
      const f = prim.find((x) => x.num === 6 || x.num === 7);
      if (f) f.v = BigInt(value);
      else prim.push({ num: 6, wire: 0, v: BigInt(value) });
    }
    return list.length;
  }

  getString(element: string, name: string): string | undefined {
    const a = this.find(element, name)[0];
    return a ? str(a.find((f) => f.num === 3)) : undefined;
  }

  getInt(element: string, name: string): number | undefined {
    const a = this.find(element, name)[0];
    const prim = a?.find((f) => f.num === 6)?.msg?.find((f) => f.num === 7)?.msg;
    const f = prim?.find((x) => x.num === 6 || x.num === 7);
    return f ? Number(BigInt.asIntN(32, f.v!)) : undefined;
  }

  allStrings(): string[] {
    const out: string[] = [];
    this.eachAttr((_e, _n, a) => { const v = str(a.find((f) => f.num === 3)); if (v !== undefined) out.push(v); });
    return out;
  }

  toBuffer(): Buffer {
    return encode(this.root);
  }
}
