import { app, ipcMain } from 'electron';
import { createPublicKey, verify, type KeyObject } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

// Offline editor licences: "IFL1.<payload>.<signature>" (base64url), payload = JSON, signature = Ed25519 over
// "IFL1.<payload>". The editor ships only the PUBLIC key (build/license-public-key.pem); licences are issued with
// scripts/license-tool.mjs and the private key, which never goes into the repository.
// No public key in the build → "open" mode (everything unlocked) — the default for self-built editors.

export interface LicensePayload {
  v: 1;
  id: string;
  name: string;
  email?: string;
  plan: string;
  issued: string;
  /** perpetual licence; free updates until this date (YYYY-MM-DD), optional */
  updatesUntil?: string;
}

export type LicenseStatus =
  | { mode: 'open' }
  | { mode: 'free'; error?: string }
  | { mode: 'pro'; name: string; plan: string; id: string; updatesUntil?: string };

const b64url = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

function publicKey(): KeyObject | null {
  const pem = process.env.INDIEFORGE_LICENSE_PUBKEY
    || [path.join(app.getAppPath(), 'build', 'license-public-key.pem'), path.join(process.resourcesPath || '', 'license-public-key.pem')]
      .map((f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } }).find(Boolean);
  if (!pem) return null;
  try { return createPublicKey(pem); } catch { return null; }
}

export function verifyLicense(text: string, key: KeyObject): LicensePayload {
  const parts = text.trim().replace(/\s+/g, '').split('.');
  if (parts.length !== 3 || parts[0] !== 'IFL1') throw new Error('FORMAT');
  const ok = verify(null, Buffer.from(`${parts[0]}.${parts[1]}`), key, b64url(parts[2]));
  if (!ok) throw new Error('SIGNATURE');
  const payload = JSON.parse(b64url(parts[1]).toString('utf8')) as LicensePayload;
  if (payload.v !== 1 || !payload.id || !payload.plan) throw new Error('FORMAT');
  return payload;
}

const file = () => path.join(app.getPath('userData'), 'license.txt');

export function licenseStatus(): LicenseStatus {
  const key = publicKey();
  if (!key) return { mode: 'open' };
  let text = '';
  try { text = fs.readFileSync(file(), 'utf8'); } catch { return { mode: 'free' }; }
  try {
    const p = verifyLicense(text, key);
    return { mode: 'pro', name: p.name, plan: p.plan, id: p.id, updatesUntil: p.updatesUntil };
  } catch (e) {
    return { mode: 'free', error: e instanceof Error ? e.message : String(e) };
  }
}

export function initLicense() {
  ipcMain.handle('license:status', () => licenseStatus());
  ipcMain.handle('license:activate', (_e, text: string) => {
    const key = publicKey();
    if (!key) return { ok: false, error: 'OPEN_BUILD' };
    try {
      verifyLicense(String(text || ''), key);
      fs.writeFileSync(file(), String(text).trim());
      return { ok: true, status: licenseStatus() };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  });
  ipcMain.handle('license:remove', () => {
    try { fs.rmSync(file(), { force: true }); } catch { /* ignore */ }
    return { ok: true, status: licenseStatus() };
  });
}
