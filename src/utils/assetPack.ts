import type { GameAssetItem } from '../types/game';
import { buildZipArchive } from './zipBuilder';
import { dataUrlToBytes } from './webExport';

// Asset packs (.ifpack): a zip with pack.json + the files. Asset authors export them from the Asset library,
// users import them into any project. Groundwork for an asset store: the format carries author and licence.
//   pack.json: { format: 'indieforge-pack', v: 1, name, author, license, items: [{ file, name, kind, tag? }] }

export interface PackManifest {
  format: 'indieforge-pack';
  v: 1;
  name: string;
  author?: string;
  license?: string;
  items: { file: string; name: string; kind: 'image' | 'audio'; tag?: string }[];
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav' };
const MIME: Record<string, string> = Object.fromEntries(Object.entries(EXT).map(([m, e]) => [e, m]));

export function buildAssetPack(assets: GameAssetItem[], meta: { name: string; author?: string; license?: string }): Uint8Array {
  const used = new Set<string>();
  const items: PackManifest['items'] = [];
  const files: { path: string; content: string | Uint8Array }[] = [];
  for (const a of assets) {
    const mime = /^data:([^;,]+)/.exec(a.dataUrl)?.[1] || '';
    const ext = EXT[mime] || (a.kind === 'audio' ? 'mp3' : 'png');
    let base = (a.name || a.id).replace(/\.[a-z0-9]+$/i, '').replace(/[^\p{L}\p{N}_ -]+/gu, '').trim().slice(0, 60) || a.id;
    let file = `assets/${base}.${ext}`;
    for (let i = 2; used.has(file); i++) file = `assets/${base}-${i}.${ext}`;
    used.add(file);
    files.push({ path: file, content: dataUrlToBytes(a.dataUrl) });
    items.push({ file, name: a.name, kind: a.kind, ...(a.tag ? { tag: a.tag } : {}) });
  }
  const manifest: PackManifest = { format: 'indieforge-pack', v: 1, name: meta.name, author: meta.author, license: meta.license, items };
  return buildZipArchive([{ path: 'pack.json', content: JSON.stringify(manifest, null, 2) }, ...files]);
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Minimal zip reader (stored + deflate), enough for packs made by any zip tool. */
async function readZipFiles(buf: Uint8Array): Promise<Map<string, Uint8Array>> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('NOT_ZIP');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    const method = dv.getUint16(p + 10, true);
    const comp = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extra = dv.getUint16(p + 30, true);
    const comment = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extra + comment;
    if (name.endsWith('/')) continue;
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const raw = buf.subarray(start, start + comp);
    out.set(name, method === 8 ? await inflateRaw(raw) : raw.slice());
  }
  return out;
}

function toDataUrl(bytes: Uint8Array, mime: string): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(bin)}`;
}

export async function readAssetPack(buf: Uint8Array): Promise<{ manifest: PackManifest; assets: GameAssetItem[] }> {
  const files = await readZipFiles(buf);
  const mf = files.get('pack.json');
  if (!mf) throw new Error('NO_MANIFEST');
  const manifest = JSON.parse(new TextDecoder().decode(mf)) as PackManifest;
  if (manifest.format !== 'indieforge-pack' || !Array.isArray(manifest.items)) throw new Error('NO_MANIFEST');
  const stamp = Date.now().toString(36);
  const assets: GameAssetItem[] = [];
  manifest.items.forEach((it, i) => {
    const data = files.get(it.file);
    if (!data || (it.kind !== 'image' && it.kind !== 'audio')) return;
    const ext = it.file.split('.').pop()!.toLowerCase();
    const mime = MIME[ext] || (it.kind === 'audio' ? 'audio/mpeg' : 'image/png');
    if (!mime.startsWith(it.kind)) return;
    assets.push({ id: `ast_${stamp}_${i}`, name: it.name || it.file, kind: it.kind, dataUrl: toDataUrl(data, mime), tag: it.tag || manifest.name });
  });
  return { manifest, assets };
}
