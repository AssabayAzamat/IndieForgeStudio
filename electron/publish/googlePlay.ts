import { createSign } from 'node:crypto';

// Upload an AAB to Google Play with the Google Play Developer API (Android Publisher v3), using the author's
// service account key (JSON from Google Cloud, invited in Play Console → Users and permissions).
// Flow: OAuth token (JWT bearer, RS256) → edits.insert → edits.bundles.upload → edits.tracks.update → edits.commit.
// Pure Node (no Electron imports) so tests can run it against a mock server through the base URLs.

export interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

export interface PlayUploadOptions {
  serviceAccount: ServiceAccount;
  packageName: string;
  aab: Buffer;
  track: 'internal' | 'alpha' | 'beta' | 'production';
  /** release name shown in Play Console, e.g. "1.2.0 (14)" */
  releaseName: string;
  /** 'draft' keeps the release unpublished (first uploads of a new app must be drafts) */
  status: 'draft' | 'completed';
  releaseNotes?: { language: string; text: string }[];
  /** for tests */
  apiBase?: string;
  uploadBase?: string;
  onStep?: (step: 'token' | 'edit' | 'upload' | 'track' | 'commit', info?: string) => void;
}

const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

export function parseServiceAccount(json: string): ServiceAccount {
  const o = JSON.parse(json);
  if (o.type !== 'service_account' || !o.client_email || !o.private_key) throw new Error('NOT_SERVICE_ACCOUNT');
  return { client_email: o.client_email, private_key: o.private_key, token_uri: o.token_uri };
}

export function signedJwt(sa: ServiceAccount, now = Math.floor(Date.now() / 1000)): string {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: SCOPE,
    aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }));
  const sig = createSign('RSA-SHA256').update(`${header}.${claims}`).sign(sa.private_key);
  return `${header}.${claims}.${b64url(sig)}`;
}

async function json(res: Response, what: string) {
  const text = await res.text();
  let body: any = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text }; }
  if (!res.ok) {
    const msg = body?.error?.message || body?.error_description || body?.error || text || res.statusText;
    throw new Error(`${what}: ${res.status} ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
  }
  return body;
}

export async function uploadToGooglePlay(o: PlayUploadOptions): Promise<{ versionCode: number; editId: string }> {
  const api = (o.apiBase || 'https://androidpublisher.googleapis.com').replace(/\/$/, '');
  const upl = (o.uploadBase || 'https://androidpublisher.googleapis.com/upload').replace(/\/$/, '');
  const pkg = encodeURIComponent(o.packageName);

  o.onStep?.('token');
  const tokenRes = await fetch(o.serviceAccount.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signedJwt(o.serviceAccount) }),
  });
  const { access_token } = await json(tokenRes, 'token');
  const auth = { Authorization: `Bearer ${access_token}` };

  o.onStep?.('edit');
  const edit = await json(await fetch(`${api}/androidpublisher/v3/applications/${pkg}/edits`, {
    method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: '{}',
  }), 'edits.insert');
  const editId = encodeURIComponent(edit.id);

  try {
    o.onStep?.('upload', `${(o.aab.length / 1048576).toFixed(1)} MB`);
    const bundle = await json(await fetch(`${upl}/androidpublisher/v3/applications/${pkg}/edits/${editId}/bundles?uploadType=media`, {
      method: 'POST', headers: { ...auth, 'Content-Type': 'application/octet-stream' }, body: new Uint8Array(o.aab),
    }), 'bundles.upload');
    const versionCode = Number(bundle.versionCode);

    o.onStep?.('track', o.track);
    await json(await fetch(`${api}/androidpublisher/v3/applications/${pkg}/edits/${editId}/tracks/${o.track}`, {
      method: 'PUT',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        track: o.track,
        releases: [{
          name: o.releaseName,
          versionCodes: [String(versionCode)],
          status: o.status,
          ...(o.releaseNotes?.length ? { releaseNotes: o.releaseNotes } : {}),
        }],
      }),
    }), 'tracks.update');

    o.onStep?.('commit');
    await json(await fetch(`${api}/androidpublisher/v3/applications/${pkg}/edits/${editId}:commit`, { method: 'POST', headers: auth }), 'edits.commit');
    return { versionCode, editId: edit.id };
  } catch (e) {
    // leave nothing half-done in Play Console
    await fetch(`${api}/androidpublisher/v3/applications/${pkg}/edits/${editId}`, { method: 'DELETE', headers: auth }).catch(() => {});
    throw e;
  }
}

/** Human hints for the errors authors actually hit. */
export function explainPlayError(message: string): string {
  if (/NOT_SERVICE_ACCOUNT/.test(message)) return 'NOT_SERVICE_ACCOUNT';
  if (/403|permission|does not have permission/i.test(message)) return 'NO_PERMISSION';
  if (/404|not found|Package not found/i.test(message)) return 'NO_APP';
  if (/version code .* already been used|APK specifies a version code that has already been used/i.test(message)) return 'VERSION_USED';
  if (/draft app|Only releases with status draft/i.test(message)) return 'DRAFT_ONLY';
  if (/invalid_grant|Invalid JWT/i.test(message)) return 'BAD_KEY';
  return 'OTHER';
}
