import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildIosProject, inspectIosProject } from '../../electron/ios/packager';
import { buildGame } from '../e2e/helpers';

// The iOS path without an Apple account: template game → Xcode project from our packager (the same zip a user
// downloads) → xcodebuild for the iOS Simulator (no signing) → install → launch on iPhone and iPad simulators.
// The test build carries a tiny reporter: the game POSTs its state (title screen, platform, size, errors) to this test.

const ROOT = path.resolve(__dirname, '../..');
const TEMPLATE = path.join(ROOT, 'shells', 'dist', 'ios-template.zip');
const sh = (cmd: string, args: string[], timeout = 120_000) => execFileSync(cmd, args, { encoding: 'utf8', timeout, maxBuffer: 64 << 20 }).trim();

test.beforeAll(() => {
  test.skip(process.platform !== 'darwin', 'macOS with Xcode only');
  test.skip(!fs.existsSync(TEMPLATE), 'no shells/dist/ios-template.zip');
});

interface Report { stage: string; platform: string; title: boolean; stage_visible: boolean; w: number; h: number; errors: string[] }

function reportServer() {
  const reports: Report[] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      try { reports.push(JSON.parse(body)); } catch { /* ignore */ }
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*' });
      res.end();
    });
  });
  return new Promise<{ url: string; reports: Report[]; close: () => void }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as { port: number }).port;
      resolve({ url: `http://127.0.0.1:${port}/r`, reports, close: () => server.close() });
    });
  });
}

function simulators(): { name: string; udid: string }[] {
  const all = JSON.parse(sh('xcrun', ['simctl', 'list', 'devices', 'available', '-j'])).devices as Record<string, { name: string; udid: string }[]>;
  const ios = Object.entries(all).filter(([rt]) => rt.includes('iOS')).sort(([a], [b]) => b.localeCompare(a, undefined, { numeric: true })).flatMap(([, d]) => d);
  const phone = ios.find((d) => /^iPhone \d+/.test(d.name)) || ios.find((d) => d.name.startsWith('iPhone'));
  const pad = ios.find((d) => d.name.startsWith('iPad'));
  return [phone, pad].filter(Boolean) as { name: string; udid: string }[];
}

test('ios: Xcode project from the packager builds for the Simulator and the game starts on iPhone and iPad', async ({ page: host }, info) => {
  const html = await buildGame(host, 'story', 'en');
  const srv = await reportServer();
  try {
    const bundleId = 'com.indieforge-test.story';
    const zip = buildIosProject({
      template: fs.readFileSync(TEMPLATE), html, title: 'Test Story', slug: 'test-story', bundleId,
      version: '0.3.0', build: 7, orientation: 'landscape', testReportUrl: srv.url,
    });
    expect(inspectIosProject(zip)).toMatchObject({ bundleId, title: 'Test Story', version: '0.3.0', build: '7' });
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'if-ios-'));
    fs.writeFileSync(path.join(work, 'p.zip'), zip);
    sh('ditto', ['-x', '-k', path.join(work, 'p.zip'), work]);
    const proj = path.join(work, 'test-story-ios', 'ios', 'App', 'App.xcodeproj');
    const dd = path.join(work, 'dd');
    console.log('[ios] xcodebuild…', sh('xcodebuild', ['-version']).replace(/
/g, ' '));
    try {
      sh('xcodebuild', ['-project', proj, '-scheme', 'App', '-configuration', 'Debug', '-sdk', 'iphonesimulator',
        '-destination', 'generic/platform=iOS Simulator', '-derivedDataPath', dd, 'CODE_SIGNING_ALLOWED=NO', 'build', '-quiet'], 30 * 60_000);
    } catch (e) {
      // xcodebuild prints its errors on stdout: show them instead of only "BUILD FAILED"
      const out = String((e as { stdout?: string }).stdout || '') + String((e as { stderr?: string }).stderr || '');
      const errs = out.split('
').filter((l) => /error:|fatal/i.test(l));
      console.log('[ios] xcodebuild errors:
' + (errs.length ? errs.slice(0, 40) : out.split('
').slice(-60)).join('
'));
      throw new Error('xcodebuild failed:
' + (errs.slice(0, 15).join('
') || out.slice(-3000)));
    }
    const appPath = path.join(dd, 'Build', 'Products', 'Debug-iphonesimulator', 'App.app');
    expect(fs.existsSync(appPath), appPath).toBe(true);

    const sims = simulators();
    expect(sims.length, 'an iPhone simulator').toBeGreaterThan(0);
    for (const sim of sims) {
      console.log('[ios] simulator', sim.name);
      try { sh('xcrun', ['simctl', 'boot', sim.udid]); } catch { /* already booted */ }
      sh('xcrun', ['simctl', 'bootstatus', sim.udid, '-b'], 10 * 60_000);
      sh('xcrun', ['simctl', 'install', sim.udid, appPath], 5 * 60_000);
      srv.reports.length = 0;
      sh('xcrun', ['simctl', 'launch', sim.udid, bundleId]);
      await expect.poll(() => srv.reports.map((r) => r.stage).join(','), { timeout: 4 * 60_000, intervals: [2000] }).toContain('playing');
      const title = srv.reports.find((r) => r.stage === 'title')!;
      const playing = srv.reports.find((r) => r.stage === 'playing')!;
      expect(title.platform, 'game knows it runs inside the app').toBe('app');
      expect(title.w, 'landscape').toBeGreaterThan(title.h);
      expect(playing.stage_visible).toBe(true);
      expect(playing.errors, 'game errors').toEqual([]);
      const shot = info.outputPath(`${sim.name.replace(/\W+/g, '-')}.png`);
      sh('xcrun', ['simctl', 'io', sim.udid, 'screenshot', shot]);
      await info.attach(sim.name, { path: shot, contentType: 'image/png' });
      sh('xcrun', ['simctl', 'terminate', sim.udid, bundleId]);
      sh('xcrun', ['simctl', 'shutdown', sim.udid]);
    }
  } finally {
    srv.close();
  }
});
