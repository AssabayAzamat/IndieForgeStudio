// Builds release/beta-kit (what testers and the Steam Playtest get) from the beta/ texts and the latest build in release/.
// Usage: npm run beta-kit   (after npm run dist:win)
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const release = path.join(root, 'release');
const kit = path.join(release, 'beta-kit');
const setup = fs.existsSync(release) ? fs.readdirSync(release).find((f) => /-Setup\.exe$/i.test(f)) : null;
const unpacked = path.join(release, 'win-unpacked');

if (!setup || !fs.existsSync(unpacked)) {
  console.error('No build in release/. Run "npm run dist:win" first.');
  process.exit(1);
}
fs.rmSync(kit, { recursive: true, force: true });
fs.cpSync(path.join(root, 'beta'), kit, { recursive: true });
fs.copyFileSync(path.join(release, setup), path.join(kit, setup));
fs.cpSync(unpacked, path.join(kit, 'steam', 'content'), { recursive: true });
console.log('beta kit ready:', kit);
