// Issue offline licences for IndieForge Studio (Ed25519).
//   node scripts/license-tool.mjs keygen <private-key-path>
//        → writes the PRIVATE key to <private-key-path> (keep it out of the repository, back it up)
//          and the public key to build/license-public-key.pem (commit this one: it turns licensing on)
//   node scripts/license-tool.mjs issue <private-key-path> "Buyer Name" [email] [plan=pro] [updatesUntil=YYYY-MM-DD]
//        → prints a licence line to send to the buyer (Release → About → Licence → paste)
import { generateKeyPairSync, createPrivateKey, randomUUID, sign } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');
const [cmd, ...args] = process.argv.slice(2);
const b64url = (b) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

if (cmd === 'keygen') {
  const out = args[0];
  if (!out) { console.error('usage: keygen <private-key-path>'); process.exit(1); }
  if (existsSync(out)) { console.error('refusing to overwrite ' + out); process.exit(1); }
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  writeFileSync(out, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  const pub = path.join(ROOT, 'build', 'license-public-key.pem');
  writeFileSync(pub, publicKey.export({ type: 'spki', format: 'pem' }));
  console.log('private key →', path.resolve(out), '(secret: never commit, keep a backup)');
  console.log('public key  →', pub, '(commit it: builds with this file require a licence for Pro)');
} else if (cmd === 'issue') {
  const [keyPath, name, email, plan = 'pro', updatesUntil] = args;
  if (!keyPath || !name) { console.error('usage: issue <private-key-path> "Name" [email] [plan] [updatesUntil]'); process.exit(1); }
  const key = createPrivateKey(readFileSync(keyPath, 'utf8'));
  const payload = { v: 1, id: randomUUID(), name, ...(email ? { email } : {}), plan, issued: new Date().toISOString().slice(0, 10), ...(updatesUntil ? { updatesUntil } : {}) };
  const head = 'IFL1.' + b64url(JSON.stringify(payload));
  console.log(head + '.' + b64url(sign(null, Buffer.from(head), key)));
} else {
  console.error('commands: keygen <private-key-path> | issue <private-key-path> "Name" [email] [plan] [updatesUntil]');
  process.exit(1);
}
