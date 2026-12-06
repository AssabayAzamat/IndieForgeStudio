// CI: build a signed APK and AAB with the editor's packager (dist-electron/android) from shells/dist,
// then check them with Google's own tools: apksigner + aapt2 (APK), jarsigner + bundletool (AAB).
//   node tests/android/verify-tools.mjs <bundletool.jar>
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '../..');
const { buildAndroidPackage } = require(path.join(ROOT, 'dist-electron/android/packager.js'));
const { newKeyFile } = require(path.join(ROOT, 'dist-electron/android/keystore.js'));
const bundletool = process.argv[2];
const SDK = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
const bt = fs.readdirSync(path.join(SDK, 'build-tools')).sort().pop();
const tool = (n) => path.join(SDK, 'build-tools', bt, n + (process.platform === 'win32' ? (n === 'apksigner' ? '.bat' : '.exe') : ''));
const run = (cmd, args) => { console.log('>', path.basename(cmd), args.join(' ')); const out = execFileSync(cmd, args, { encoding: 'utf8', shell: process.platform === 'win32' }); console.log(out.trim().split('\n').slice(0, 12).join('\n')); return out; };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'if-android-'));
const { key } = newKeyFile({ commonName: 'IndieForge CI', organization: 'CI' }, 'pw123456');
const html = '<!doctype html><html><head><meta charset="utf-8"><title>CI</title></head><body><div id="stage">Привет</div></body></html>';
const common = { html, title: 'Проверка CI', packageId: 'com.indieforge_ci.check', versionCode: 42, versionName: '4.2.0', orientation: 'landscape', icons: {}, key };
const apk = path.join(dir, 'game.apk');
const aab = path.join(dir, 'game.aab');
fs.writeFileSync(apk, buildAndroidPackage({ kind: 'apk', template: fs.readFileSync(path.join(ROOT, 'shells/dist/android-shell.apk')), ...common }));
fs.writeFileSync(aab, buildAndroidPackage({ kind: 'aab', template: fs.readFileSync(path.join(ROOT, 'shells/dist/android-shell.aab')), ...common }));

const must = (out, re, what) => { if (!re.test(out)) { console.error('FAILED: ' + what); process.exit(1); } };
must(run(tool('apksigner'), ['verify', '--verbose', apk]), /Verified using v2 scheme \(APK Signature Scheme v2\): true/, 'apksigner v2');
must(run(tool('aapt2'), ['dump', 'badging', apk]), /package: name='com\.indieforge_ci\.check' versionCode='42' versionName='4\.2\.0'/, 'aapt2 badging');
run(tool('zipalign'), ['-c', '4', apk]);
must(run('jarsigner', ['-verify', aab]), /jar verified/, 'jarsigner');
if (bundletool) {
  run('java', ['-jar', bundletool, 'validate', `--bundle=${aab}`]);
  // what Google Play does with the bundle: split APKs, signed with our key
  const ks = path.join(dir, 'apks.apks');
  run('java', ['-jar', bundletool, 'build-apks', `--bundle=${aab}`, `--output=${ks}`, '--mode=universal']);
}
console.log('android packages OK');
