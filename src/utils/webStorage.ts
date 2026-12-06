// Browser editor storage (no Electron): the autosave lives in IndexedDB (no 5 MB localStorage limit), and the
// browser is asked to keep it (navigator.storage.persist). Project files use the File System Access API
// (Chrome, Edge, Opera) so "Save" writes back to the same file; other browsers download / upload instead.

const DB = 'indieforge-editor';
const STORE = 'kv';

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet<T = unknown>(key: string): Promise<T | undefined> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result as T | undefined);
    r.onerror = () => reject(r.error);
  });
}

export async function idbSet(key: string, value: unknown): Promise<void> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

let persistAsked = false;
export function askPersistentStorage() {
  if (persistAsked) return;
  persistAsked = true;
  try { void navigator.storage?.persist?.(); } catch { /* not supported */ }
}

// ── File System Access ─────────────────────────────────────────────────────────────────────────────
type Handle = { name: string; createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }>; getFile(): Promise<File> };
type Win = Window & {
  showSaveFilePicker?: (o: unknown) => Promise<Handle>;
  showOpenFilePicker?: (o: unknown) => Promise<Handle[]>;
};
const handles = new Map<string, Handle>();
const TYPES = [{ description: 'IndieForge project', accept: { 'application/json': ['.json'] } }];

export const hasFileSystemAccess = () => typeof (window as Win).showSaveFilePicker === 'function';

/** Save; reuses the file opened / saved before under the same name. Returns null when not supported. */
export async function fsaSave(json: string, suggestedName: string, currentName: string | null): Promise<{ ok: boolean; canceled?: boolean; filePath?: string } | null> {
  const w = window as Win;
  if (!w.showSaveFilePicker) return null;
  try {
    let h = currentName ? handles.get(currentName) : undefined;
    if (!h) h = await w.showSaveFilePicker({ suggestedName: `${suggestedName || 'my-indie-game'}.indieforge.json`, types: TYPES });
    const out = await h.createWritable();
    await out.write(json);
    await out.close();
    handles.set(h.name, h);
    return { ok: true, filePath: h.name };
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return { ok: false, canceled: true };
    throw e;
  }
}

export async function fsaOpen(): Promise<{ ok: boolean; canceled?: boolean; filePath?: string; json?: string } | null> {
  const w = window as Win;
  if (!w.showOpenFilePicker) return null;
  try {
    const [h] = await w.showOpenFilePicker({ types: TYPES, multiple: false });
    const json = await (await h.getFile()).text();
    handles.set(h.name, h);
    return { ok: true, filePath: h.name, json };
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return { ok: false, canceled: true };
    throw e;
  }
}
