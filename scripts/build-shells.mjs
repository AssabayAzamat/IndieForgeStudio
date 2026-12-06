// Builds the native app shells from shells/capacitor and copies them to shells/dist (committed, bundled with the editor).
//   node scripts/build-shells.mjs android      → shells/dist/android-shell.apk + android-shell.aab (unsigned)
// Needs JDK 17+ and the Android SDK (JAVA_HOME / ANDROID_HOME; Android Studio's defaults are found automatically).
//   node scripts/build-shells.mjs ios          → shells/dist/ios-template.zip (Xcode project + Capacitor sources;
//                                                 any OS — compiling happens later on a Mac / cloud Mac). Needs `npm run build`.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');
const SHELL = path.join(ROOT, 'shells', 'capacitor');
const DIST = path.join(ROOT, 'shells', 'dist');
const win = process.platform === 'win32';

function guessEnv() {
  const env = { ...process.env };
  if (!env.JAVA_HOME) {
    for (const c of [
      'C:/Program Files/Android/Android Studio/jbr',
      '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
      path.join(os.homedir(), 'android-studio/jbr'),
    ]) if (existsSync(c)) { env.JAVA_HOME = c; break; }
  }
  if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT) {
    for (const c of [
      path.join(process.env.LOCALAPPDATA || '', 'Android/Sdk'),
      path.join(os.homedir(), 'Library/Android/sdk'),
      path.join(os.homedir(), 'Android/Sdk'),
    ]) if (existsSync(c)) { env.ANDROID_HOME = c; break; }
  }
  return env;
}

function run(cmd, args, cwd, env) {
  console.log('>', cmd, args.join(' '));
  execFileSync(cmd, args, { cwd, env, stdio: 'inherit', shell: win });
}

const target = process.argv[2] || 'android';
mkdirSync(DIST, { recursive: true });
if (target === 'android') {
  const env = guessEnv();
  if (!existsSync(path.join(SHELL, 'node_modules'))) run('npm', ['ci'], SHELL, env);
  run('npx', ['cap', 'copy', 'android'], SHELL, env);
  const android = path.join(SHELL, 'android');
  run(win ? path.join(android, 'gradlew.bat') : './gradlew', ['--no-daemon', 'assembleRelease', 'bundleRelease'], android, env);
  const apk = path.join(android, 'app/build/outputs/apk/release/app-release-unsigned.apk');
  const aab = path.join(android, 'app/build/outputs/bundle/release/app-release.aab');
  copyFileSync(apk, path.join(DIST, 'android-shell.apk'));
  copyFileSync(aab, path.join(DIST, 'android-shell.aab'));
  const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
  const capVersion = JSON.parse(readFileSync(path.join(SHELL, 'package.json'), 'utf8')).dependencies['@capacitor/android'];
  writeFileSync(path.join(DIST, 'android-shell.json'), JSON.stringify({
    capacitor: capVersion,
    builtAt: new Date().toISOString(),
    apkSha256: sha(path.join(DIST, 'android-shell.apk')),
    aabSha256: sha(path.join(DIST, 'android-shell.aab')),
  }, null, 2) + '\n');
  console.log('android shell →', DIST);
} else if (target === 'ios') {
  const env = guessEnv();
  if (!existsSync(path.join(SHELL, 'node_modules'))) run('npm', ['ci'], SHELL, env);
  run('npx', ['cap', 'copy', 'ios'], SHELL, env);
  const require = createRequire(import.meta.url);
  const zipJs = path.join(ROOT, 'dist-electron', 'android', 'zip.js');
  if (!existsSync(zipJs)) { console.error('run `npm run build` first (needs dist-electron/android/zip.js)'); process.exit(1); }
  const { writeZip } = require(zipJs);
  const SKIP = /(^|\/)(build|DerivedData|xcuserdata|\.build|Pods|\.swiftpm)(\/|$)|\.DS_Store$/;
  const entries = [];
  const walk = (dir, prefix) => {
    for (const n of readdirSync(dir).sort()) {
      const full = path.join(dir, n);
      const rel = prefix + n;
      if (SKIP.test(rel)) continue;
      if (statSync(full).isDirectory()) walk(full, rel + '/');
      else entries.push({ name: rel, method: 8, data: readFileSync(full) });
    }
  };
  walk(path.join(SHELL, 'ios'), 'ios/');
  const capIos = path.join(SHELL, 'node_modules', '@capacitor', 'ios');
  for (const n of ['Package.swift', 'LICENSE', 'Sources']) {
    const full = path.join(capIos, n);
    if (statSync(full).isDirectory()) walk(full, 'ios/capacitor-ios/' + n + '/');
    else entries.push({ name: 'ios/capacitor-ios/' + n, method: 8, data: readFileSync(full) });
  }
  // the exported project must build on its own: point the Swift package at the vendored Capacitor sources
  const spm = entries.find((e) => e.name === 'ios/App/CapApp-SPM/Package.swift');
  const patched = spm.data.toString('utf8').replace(/path: "[^"]*node_modules\/@capacitor\/ios"/, 'path: "../../capacitor-ios"');
  if (patched === spm.data.toString('utf8')) throw new Error('CapApp-SPM/Package.swift: capacitor-ios path not found');
  spm.data = Buffer.from(patched, 'utf8');
  const out = path.join(DIST, 'ios-template.zip');
  writeFileSync(out, writeZip(entries));
  const capVersion = JSON.parse(readFileSync(path.join(SHELL, 'package.json'), 'utf8')).dependencies['@capacitor/ios'];
  writeFileSync(path.join(DIST, 'ios-template.json'), JSON.stringify({
    capacitor: capVersion,
    builtAt: new Date().toISOString(),
    files: entries.length,
    sha256: createHash('sha256').update(readFileSync(out)).digest('hex'),
  }, null, 2) + '\n');
  console.log('ios template →', out, entries.length, 'files');
} else {
  console.error('unknown target: ' + target);
  process.exit(1);
}
