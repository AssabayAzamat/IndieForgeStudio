import * as http from 'node:http';
import * as os from 'node:os';
import type { AddressInfo } from 'node:net';

// "Test on my phone": serves the web build from memory on the local network, the editor shows a QR code with the URL.
// Only files handed over by the editor are served (no disk access); the server stops on request or when the editor quits.

export interface PreviewFile {
  path: string;
  content: string | Uint8Array;
  type: string;
}

export interface PreviewResult {
  ok: boolean;
  urls?: string[];
  port?: number;
  error?: string;
}

let server: http.Server | null = null;
let files = new Map<string, PreviewFile>();

/** IPv4 addresses a phone on the same Wi-Fi can reach: private ranges first, virtual adapters (VirtualBox, WSL, Docker) last. */
export function lanAddresses(): string[] {
  const out: { ip: string; score: number }[] = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      const virtual = /vEthernet|VirtualBox|VMware|WSL|docker|Hyper-V|vbox|utun|bridge|tailscale|zerotier/i.test(name);
      const priv = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address);
      out.push({ ip: a.address, score: (priv ? 2 : 0) + (virtual ? -3 : 0) + (/^192\.168\./.test(a.address) ? 1 : 0) });
    }
  }
  return out.sort((x, y) => y.score - x.score).map((x) => x.ip);
}

function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  let p = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '');
  if (p === '') p = 'index.html';
  const f = files.get(p);
  if (!f || (req.method !== 'GET' && req.method !== 'HEAD')) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const body = typeof f.content === 'string' ? Buffer.from(f.content, 'utf8') : Buffer.from(f.content);
  res.writeHead(200, { 'content-type': f.type, 'content-length': body.length, 'cache-control': 'no-store' });
  res.end(req.method === 'HEAD' ? undefined : body);
}

/** Starts (or refreshes) the preview. A running server keeps its port, so the QR code on the phone stays valid. */
export async function startPhonePreview(next: PreviewFile[]): Promise<PreviewResult> {
  files = new Map(next.map((f) => [f.path.replace(/^\/+/, ''), f]));
  try {
    if (!server) {
      const s = http.createServer(handle);
      await new Promise<void>((resolve, reject) => {
        s.once('error', reject);
        // A fixed port is friendlier to firewalls (one "allow" prompt); fall back to any free port.
        s.listen(8765, '0.0.0.0', () => resolve());
      }).catch(
        () =>
          new Promise<void>((resolve, reject) => {
            s.removeAllListeners('error');
            s.once('error', reject);
            s.listen(0, '0.0.0.0', () => resolve());
          }),
      );
      server = s;
    }
    const port = (server.address() as AddressInfo).port;
    const ips = lanAddresses();
    return { ok: true, port, urls: (ips.length ? ips : ['127.0.0.1']).map((ip) => `http://${ip}:${port}/`) };
  } catch (e) {
    server = null;
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function stopPhonePreview(): Promise<{ ok: true }> {
  const s = server;
  server = null;
  files = new Map();
  if (s) await new Promise<void>((resolve) => { s.close(() => resolve()); s.closeAllConnections?.(); });
  return { ok: true };
}
