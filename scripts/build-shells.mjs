// Builds the native app shells from shells/capacitor and copies them to shells/dist (committed, bundled with the editor).
//   node scripts/build-shells.mjs android      → shells/dist/android-shell.apk + android-shell.aab (unsigned)
// Needs JDK 17+ and the Android SDK (JAVA_HOME / ANDROID_HOME; Android Studio's defaults are found automatically).
// The iOS shell is built on macOS in CI (.github/workflows/shells.yml).
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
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
} else {
  console.error('unknown target: ' + target);
  process.exit(1);
}
