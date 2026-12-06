import * as crypto from 'node:crypto';
import { findEocd } from './zip';

// Signing without Java: X.509 certificate, APK Signature Scheme v2 (APKs) and JAR signing (AABs, as jarsigner does).

// ── DER ──────────────────────────────────────────────────────────────────────────────────────────────
function len(n: number): Buffer {
  if (n < 0x80) return Buffer.from([n]);
  const bytes: number[] = [];
  while (n > 0) { bytes.unshift(n & 0xff); n >>>= 8; }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const tlv = (tag: number, body: Buffer) => Buffer.concat([Buffer.from([tag]), len(body.length), body]);
const seq = (...items: Buffer[]) => tlv(0x30, Buffer.concat(items));
const set = (...items: Buffer[]) => tlv(0x31, Buffer.concat(items));
const nul = () => Buffer.from([0x05, 0x00]);
const octets = (b: Buffer) => tlv(0x04, b);
const utf8 = (s: string) => tlv(0x0c, Buffer.from(s, 'utf8'));
const ctx = (n: number, body: Buffer, constructed = true) => tlv((constructed ? 0xa0 : 0x80) | n, body);
function int(b: Buffer | number): Buffer {
  let v = typeof b === 'number' ? Buffer.from([b]) : b;
  while (v.length > 1 && v[0] === 0 && !(v[1] & 0x80)) v = v.subarray(1);
  if (v[0] & 0x80) v = Buffer.concat([Buffer.from([0]), v]);
  return tlv(0x02, v);
}
function oid(s: string): Buffer {
  const p = s.split('.').map(Number);
  const out = [p[0] * 40 + p[1]];
  for (const n of p.slice(2)) {
    const enc = [n & 0x7f];
    let v = Math.floor(n / 128);
    while (v > 0) { enc.unshift((v & 0x7f) | 0x80); v = Math.floor(v / 128); }
    out.push(...enc);
  }
  return tlv(0x06, Buffer.from(out));
}
function time(d: Date): Buffer {
  const pad = (n: number) => String(n).padStart(2, '0');
  const body = `${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
  const y = d.getUTCFullYear();
  // UTCTime up to 2049, GeneralizedTime after (RFC 5280)
  return y < 2050 ? tlv(0x17, Buffer.from(String(y).slice(2) + body)) : tlv(0x18, Buffer.from(String(y) + body));
}
const bitString = (b: Buffer) => tlv(0x03, Buffer.concat([Buffer.from([0]), b]));

const OID_SHA256_RSA = '1.2.840.113549.1.1.11';
const OID_RSA = '1.2.840.113549.1.1.1';
const OID_SHA256 = '2.16.840.1.101.3.4.2.1';
const OID_CN = '2.5.4.3';
const OID_O = '2.5.4.10';
const OID_C = '2.5.4.6';
const OID_DATA = '1.2.840.113549.1.7.1';
const OID_SIGNED_DATA = '1.2.840.113549.1.7.2';

export interface SigningKey {
  privateKey: crypto.KeyObject;
  /** DER X.509 certificate */
  certificate: Buffer;
}

export interface CertificateSubject {
  commonName: string;
  organization?: string;
  country?: string;
}

function name(subject: CertificateSubject): Buffer {
  const rdn = (o: string, v: string) => set(seq(oid(o), utf8(v)));
  const parts = [rdn(OID_CN, subject.commonName)];
  if (subject.organization) parts.push(rdn(OID_O, subject.organization));
  if (subject.country && /^[A-Z]{2}$/.test(subject.country)) parts.push(set(seq(oid(OID_C), tlv(0x13, Buffer.from(subject.country)))));
  return seq(...parts);
}

/** New RSA-2048 key with a self-signed certificate (Google Play wants validity past 2033: we give 30 years). */
export function createSigningKey(subject: CertificateSubject, years = 30): SigningKey {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const now = new Date();
  const until = new Date(now);
  until.setUTCFullYear(now.getUTCFullYear() + years);
  const serial = crypto.randomBytes(16);
  serial[0] &= 0x7f;
  const algo = seq(oid(OID_SHA256_RSA), nul());
  const subj = name(subject);
  const tbs = seq(ctx(0, int(2)), int(serial), algo, subj, seq(time(now), time(until)), subj, spki);
  const sig = crypto.sign('sha256', tbs, privateKey);
  return { privateKey, certificate: seq(tbs, algo, bitString(sig)) };
}

// Pull issuer and serial out of a certificate (for PKCS#7 SignerInfo) with a minimal DER walker.
function readTlv(b: Buffer, p: number): { tag: number; start: number; end: number; next: number } {
  const tag = b[p];
  let l = b[p + 1], q = p + 2;
  if (l & 0x80) { const n = l & 0x7f; l = 0; for (let i = 0; i < n; i++) l = l * 256 + b[q + i]; q += n; }
  return { tag, start: q, end: q + l, next: q + l };
}
function issuerAndSerial(cert: Buffer): Buffer {
  const c = readTlv(cert, 0);
  const tbs = readTlv(cert, c.start);
  let p = tbs.start;
  let f = readTlv(cert, p);
  if (f.tag === 0xa0) { p = f.next; f = readTlv(cert, p); } // version
  const serial = cert.subarray(p, f.next);
  p = f.next;
  p = readTlv(cert, p).next; // signature algorithm
  const iss = readTlv(cert, p);
  return seq(cert.subarray(p, iss.next), serial);
}

export function certificateFingerprint(cert: Buffer): string {
  return crypto.createHash('sha256').update(cert).digest('hex').toUpperCase().match(/../g)!.join(':');
}

export function certificatePem(cert: Buffer): string {
  return `-----BEGIN CERTIFICATE-----\n${cert.toString('base64').match(/.{1,64}/g)!.join('\n')}\n-----END CERTIFICATE-----\n`;
}

export function pemToDer(pem: string): Buffer {
  return Buffer.from(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''), 'base64');
}

// ── APK Signature Scheme v2 ─────────────────────────────────────────────────────────────────────────
const lp = (b: Buffer) => { const h = Buffer.alloc(4); h.writeUInt32LE(b.length, 0); return Buffer.concat([h, b]); };
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n, 0); return b; };
const u64 = (n: number) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n), 0); return b; };
const SIG_RSA_PKCS1_SHA256 = 0x0103;
const APK_SIG_V2 = 0x7109871a;

function chunkedDigest(sections: Buffer[]): Buffer {
  const CHUNK = 1024 * 1024;
  const digests: Buffer[] = [];
  for (const s of sections) {
    for (let p = 0; p < s.length; p += CHUNK) {
      const c = s.subarray(p, Math.min(s.length, p + CHUNK));
      digests.push(crypto.createHash('sha256').update(Buffer.from([0xa5])).update(u32(c.length)).update(c).digest());
    }
  }
  return crypto.createHash('sha256').update(Buffer.from([0x5a])).update(u32(digests.length)).update(Buffer.concat(digests)).digest();
}

/** Inserts an APK Signing Block (v2) before the central directory. The zip must not be signed yet. */
export function signApkV2(apk: Buffer, key: SigningKey): Buffer {
  const eocdAt = findEocd(apk);
  const cdOffset = apk.readUInt32LE(eocdAt + 16);
  const entries = apk.subarray(0, cdOffset);
  const cd = apk.subarray(cdOffset, eocdAt);
  const eocd = Buffer.from(apk.subarray(eocdAt));
  // the digest treats the EOCD as if the central directory started where the signing block starts (= cdOffset)
  const digest = chunkedDigest([entries, cd, eocd]);
  const spki = crypto.createPublicKey(key.privateKey).export({ type: 'spki', format: 'der' });
  const signedData = Buffer.concat([
    lp(lp(Buffer.concat([u32(SIG_RSA_PKCS1_SHA256), lp(digest)]))),
    lp(lp(key.certificate)),
    lp(Buffer.alloc(0)),
  ]);
  const signature = crypto.sign('sha256', signedData, key.privateKey);
  const signer = Buffer.concat([lp(signedData), lp(lp(Buffer.concat([u32(SIG_RSA_PKCS1_SHA256), lp(signature)]))), lp(spki)]);
  const value = lp(lp(signer));
  const pair = Buffer.concat([u64(4 + value.length), u32(APK_SIG_V2), value]);
  const blockSize = pair.length + 8 + 16; // pairs + trailing size + magic
  const block = Buffer.concat([u64(blockSize), pair, u64(blockSize), Buffer.from('APK Sig Block 42', 'latin1')]);
  eocd.writeUInt32LE(cdOffset + block.length, 16);
  return Buffer.concat([entries, block, cd, eocd]);
}

// ── JAR signing (v1), as used for .aab uploads ──────────────────────────────────────────────────────
/** Manifest lines are at most 72 bytes; longer ones continue on lines starting with a space. */
function mfLine(s: string): string {
  const b = Buffer.from(s, 'utf8');
  if (b.length <= 70) return s + '\r\n';
  let out = '';
  let p = 0, first = true;
  while (p < b.length) {
    const take = first ? 70 : 69;
    let end = Math.min(b.length, p + take);
    while (end < b.length && (b[end] & 0xc0) === 0x80) end--; // don't split UTF-8 characters
    out += (first ? '' : ' ') + b.subarray(p, end).toString('utf8') + '\r\n';
    p = end;
    first = false;
  }
  return out;
}

export interface JarEntry {
  name: string;
  data: Buffer;
}

/** Returns META-INF/MANIFEST.MF, <ALIAS>.SF and <ALIAS>.RSA for the given entries. */
export function jarSignatureFiles(entries: JarEntry[], key: SigningKey, alias = 'UPLOAD'): JarEntry[] {
  const b64 = (b: Buffer) => crypto.createHash('sha256').update(b).digest('base64');
  const head = 'Manifest-Version: 1.0\r\nCreated-By: IndieForge Studio\r\n\r\n';
  const sections = entries
    .filter((e) => !e.name.startsWith('META-INF/') || !/\.(SF|RSA|DSA|EC|MF)$/i.test(e.name))
    .map((e) => ({ name: e.name, text: mfLine('Name: ' + e.name) + `SHA-256-Digest: ${b64(e.data)}\r\n\r\n` }));
  const manifest = Buffer.from(head + sections.map((s) => s.text).join(''), 'utf8');
  let sf = 'Signature-Version: 1.0\r\nCreated-By: IndieForge Studio\r\n';
  sf += `SHA-256-Digest-Manifest-Main-Attributes: ${b64(Buffer.from(head, 'utf8'))}\r\n`;
  sf += `SHA-256-Digest-Manifest: ${b64(manifest)}\r\n\r\n`;
  for (const s of sections) sf += mfLine('Name: ' + s.name) + `SHA-256-Digest: ${b64(Buffer.from(s.text, 'utf8'))}\r\n\r\n`;
  const sfBuf = Buffer.from(sf, 'utf8');

  const signature = crypto.sign('sha256', sfBuf, key.privateKey);
  const sha256 = seq(oid(OID_SHA256), nul());
  const signerInfo = seq(int(1), issuerAndSerial(key.certificate), sha256, seq(oid(OID_RSA), nul()), octets(signature));
  const signedData = seq(int(1), set(sha256), seq(oid(OID_DATA)), ctx(0, key.certificate), set(signerInfo));
  const pkcs7 = seq(oid(OID_SIGNED_DATA), ctx(0, signedData));
  return [
    { name: 'META-INF/MANIFEST.MF', data: manifest },
    { name: `META-INF/${alias}.SF`, data: sfBuf },
    { name: `META-INF/${alias}.RSA`, data: pkcs7 },
  ];
}
