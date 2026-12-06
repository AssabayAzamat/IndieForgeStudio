import { readZip, writeZip, type ZipEntry } from '../android/zip';

// iOS: the editor cannot build or sign an iPhone app (Apple allows that only on a Mac), so it produces a ready
// Xcode project around the game plus a GitHub Actions workflow / codemagic.yaml that build it on a cloud Mac
// and upload it to TestFlight with the author's App Store Connect API key.
// Template: shells/dist/ios-template.zip (Capacitor shell + vendored Capacitor sources, see scripts/build-shells.mjs).

export const IOS_TEMPLATE_ID = 'com.indieforge.gametemplate';
export const IOS_TEMPLATE_TITLE = 'IFGAMETITLEPLACEHOLDER';

export interface IosProjectOptions {
  template: Buffer;
  html: string;
  title: string;
  bundleId: string;
  version: string;
  build: number;
  orientation: 'landscape' | 'any';
  /** 1024×1024 opaque PNG (App Store rejects icons with transparency) */
  icon?: Buffer;
  /** folder name inside the zip */
  slug: string;
  /** test builds only: the game reports its state to this local URL (simulator test in CI) */
  testReportUrl?: string;
}

const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function bundleIdProblem(id: string): string | null {
  if (!/^[A-Za-z][A-Za-z0-9-]*(\.[A-Za-z0-9-]+)+$/.test(id)) return 'FORMAT';
  if (id === IOS_TEMPLATE_ID || id.startsWith('com.example.')) return 'RESERVED';
  return null;
}

function orientationXml(o: IosProjectOptions['orientation']) {
  const list = o === 'any'
    ? ['UIInterfaceOrientationPortrait', 'UIInterfaceOrientationLandscapeLeft', 'UIInterfaceOrientationLandscapeRight']
    : ['UIInterfaceOrientationLandscapeLeft', 'UIInterfaceOrientationLandscapeRight'];
  return list.map((x) => `\t\t<string>${x}</string>`).join('\n');
}

function patchInfoPlist(xml: string, o: IosProjectOptions): string {
  let s = xml.replace(`<string>${IOS_TEMPLATE_TITLE}</string>`, `<string>${xmlEsc(o.title)}</string>`);
  for (const key of ['UISupportedInterfaceOrientations', 'UISupportedInterfaceOrientations~ipad']) {
    s = s.replace(new RegExp(`(<key>${key.replace('~', '\\~')}</key>\\s*<array>)[\\s\\S]*?(</array>)`), `$1\n${orientationXml(o.orientation)}\n\t$2`);
  }
  if (o.testReportUrl) {
    s = s.replace(/<\/dict>\s*<\/plist>\s*$/, `\t<key>NSAppTransportSecurity</key>\n\t<dict>\n\t\t<key>NSAllowsLocalNetworking</key>\n\t\t<true/>\n\t</dict>\n</dict>\n</plist>\n`);
  }
  return s;
}

function patchPbxproj(s: string, o: IosProjectOptions): string {
  return s
    .replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${o.bundleId};`)
    .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${o.version};`)
    .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${o.build};`);
}

/** Test builds: a tiny reporter tells the CI test where the game is (title screen, platform, errors). */
function withTestReporter(html: string, url: string): string {
  const csp = /(<meta http-equiv="Content-Security-Policy" content=")([^"]*)(")/;
  html = html.replace(csp, (_m, a, c, b) => `${a}${c.replace(/default-src 'none';/, `default-src 'none'; connect-src ${url};`)}${b}`);
  const script = `<script>(function(){var U=${JSON.stringify(url)},E=[];addEventListener('error',function(e){E.push(String(e.message))});
function send(stage){try{fetch(U+'?stage='+stage,{method:'POST',body:JSON.stringify({stage:stage,platform:document.documentElement.getAttribute('data-platform'),title:!!document.querySelector('[data-act=new_game],[data-act=start]'),stage_visible:!!document.querySelector('#stage'),w:innerWidth,h:innerHeight,errors:E})})}catch(e){}}
var tries=0,t=setInterval(function(){tries++;var b=document.querySelector('[data-act=new_game],[data-act=start]');if(b){clearInterval(t);send('title');b.click();setTimeout(function(){send('playing')},2500)}else if(tries>60){clearInterval(t);send('timeout')}},500);})();</script>`;
  return html.replace(/<\/body>/i, script + '</body>');
}

export function workflowYaml(): string {
  return `name: iOS → TestFlight

# Builds the game on a GitHub macOS machine and uploads it to TestFlight.
# Needs four repository secrets (Settings → Secrets and variables → Actions), see README.md:
#   APPLE_TEAM_ID, ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8
# Signing is automatic: Xcode creates the distribution certificate and profile with the API key.

on:
  workflow_dispatch:
  push:
    tags: ['ios-v*']

jobs:
  testflight:
    runs-on: macos-15
    steps:
      - uses: actions/checkout@v4

      - name: Newest Xcode on the machine (App Store uploads need the current SDK)
        run: |
          X=$(ls -d /Applications/Xcode_*.app | sort -V | tail -1)
          sudo xcode-select -s "$X"
          xcodebuild -version

      - name: App Store Connect API key
        env:
          ASC_KEY_P8: \${{ secrets.ASC_KEY_P8 }}
          ASC_KEY_ID: \${{ secrets.ASC_KEY_ID }}
        run: |
          mkdir -p ~/.appstoreconnect/private_keys
          printf '%s' "$ASC_KEY_P8" > ~/.appstoreconnect/private_keys/AuthKey_$ASC_KEY_ID.p8

      - name: Archive (build number = run number)
        env:
          TEAM: \${{ secrets.APPLE_TEAM_ID }}
          KEY_ID: \${{ secrets.ASC_KEY_ID }}
          ISSUER: \${{ secrets.ASC_ISSUER_ID }}
        run: |
          xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \\
            -destination generic/platform=iOS -archivePath build/App.xcarchive archive \\
            DEVELOPMENT_TEAM="$TEAM" CODE_SIGN_STYLE=Automatic CURRENT_PROJECT_VERSION=\${{ github.run_number }} \\
            -allowProvisioningUpdates \\
            -authenticationKeyPath ~/.appstoreconnect/private_keys/AuthKey_$KEY_ID.p8 \\
            -authenticationKeyID "$KEY_ID" -authenticationKeyIssuerID "$ISSUER"

      - name: Upload to TestFlight
        env:
          TEAM: \${{ secrets.APPLE_TEAM_ID }}
          KEY_ID: \${{ secrets.ASC_KEY_ID }}
          ISSUER: \${{ secrets.ASC_ISSUER_ID }}
        run: |
          cat > build/ExportOptions.plist <<PLIST
          <?xml version="1.0" encoding="UTF-8"?>
          <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
          <plist version="1.0"><dict>
            <key>method</key><string>app-store-connect</string>
            <key>destination</key><string>upload</string>
            <key>teamID</key><string>$TEAM</string>
            <key>signingStyle</key><string>automatic</string>
            <key>manageAppVersionAndBuildNumber</key><false/>
          </dict></plist>
          PLIST
          xcodebuild -exportArchive -archivePath build/App.xcarchive -exportPath build/export \\
            -exportOptionsPlist build/ExportOptions.plist -allowProvisioningUpdates \\
            -authenticationKeyPath ~/.appstoreconnect/private_keys/AuthKey_$KEY_ID.p8 \\
            -authenticationKeyID "$KEY_ID" -authenticationKeyIssuerID "$ISSUER"
`;
}

export function codemagicYaml(bundleId: string): string {
  return `# Codemagic (codemagic.io): 500 free macOS minutes a month. Add the App Store Connect integration
# named "AppStoreConnect" in Codemagic → Teams → Integrations, then start the "ios-testflight" workflow.
workflows:
  ios-testflight:
    name: iOS → TestFlight
    instance_type: mac_mini_m2
    max_build_duration: 60
    integrations:
      app_store_connect: AppStoreConnect
    environment:
      ios_signing:
        distribution_type: app_store
        bundle_identifier: ${bundleId}
      xcode: latest
    scripts:
      - name: Signing
        script: xcode-project use-profiles --project ios/App/App.xcodeproj
      - name: Build
        script: |
          xcode-project build-ipa --project ios/App/App.xcodeproj --scheme App \\
            --archive-flags="CURRENT_PROJECT_VERSION=$BUILD_NUMBER"
    artifacts:
      - build/ios/ipa/*.ipa
    publishing:
      app_store_connect:
        auth: integration
        submit_to_testflight: true
`;
}

export function readmeMd(o: { title: string; bundleId: string; version: string }): string {
  return `# ${o.title} — iOS (iPhone, iPad)

Generated by IndieForge Studio. Bundle ID: \`${o.bundleId}\`, version ${o.version}.

## RU — как выпустить без Mac

Нужен аккаунт Apple Developer Program ($99 в год). Mac не нужен: игру соберёт облачный Mac.

1. **App Store Connect → Apps → «+» → New App.** Bundle ID: \`${o.bundleId}\` (сначала зарегистрируйте его в developer.apple.com → Identifiers).
2. **Ключ API:** App Store Connect → Users and Access → Integrations → App Store Connect API → «+», роль *App Manager*. Скачайте файл \`AuthKey_XXXX.p8\` (его дают один раз), запишите Key ID и Issuer ID.
3. **Team ID:** developer.apple.com → Membership details.
4. **GitHub:** создайте приватный репозиторий и загрузите в него содержимое этой папки. Settings → Secrets and variables → Actions → New repository secret:
   - \`APPLE_TEAM_ID\` — Team ID;
   - \`ASC_KEY_ID\` — Key ID;
   - \`ASC_ISSUER_ID\` — Issuer ID;
   - \`ASC_KEY_P8\` — всё содержимое файла .p8.
5. **Actions → «iOS → TestFlight» → Run workflow.** Через 10–20 минут сборка появится в TestFlight. Установите приложение TestFlight на iPhone и пригласите себя тестером.
6. Когда всё проверено — App Store Connect → ваша игра → добавить сборку → отправить на проверку.

Без GitHub: **Codemagic** (codemagic.io, 500 бесплатных минут macOS в месяц) — подключите репозиторий, добавьте интеграцию App Store Connect с именем \`AppStoreConnect\`, запустите workflow \`ios-testflight\` из \`codemagic.yaml\`.

Если у вас есть Mac: откройте \`ios/App/App.xcodeproj\` в Xcode, выберите свою команду в Signing & Capabilities и нажмите Run.

Перед отправкой в App Store проверьте: своё название и иконка, свой арт, а не только встроенный, достаточно содержания — Apple отклоняет однотипные игры из шаблонов (правило 4.3).

## EN — release without a Mac

You need an Apple Developer Program membership ($99/year). A cloud Mac builds the game.

1. App Store Connect → Apps → + → New App with bundle ID \`${o.bundleId}\` (register it first at developer.apple.com → Identifiers).
2. API key: Users and Access → Integrations → App Store Connect API → +, role App Manager. Download \`AuthKey_XXXX.p8\`, note Key ID and Issuer ID.
3. Team ID: developer.apple.com → Membership details.
4. Push this folder to a private GitHub repository and add secrets \`APPLE_TEAM_ID\`, \`ASC_KEY_ID\`, \`ASC_ISSUER_ID\`, \`ASC_KEY_P8\` (the whole .p8 file).
5. Actions → "iOS → TestFlight" → Run workflow. The build appears in TestFlight in 10–20 minutes.

Alternatives: Codemagic (\`codemagic.yaml\`), or open \`ios/App/App.xcodeproj\` in Xcode on a Mac.
`;
}

/** The Xcode project zip: <slug>-ios/{ios/…, .github/workflows/testflight.yml, codemagic.yaml, README.md} */
export function buildIosProject(o: IosProjectOptions): Buffer {
  const root = `${o.slug}-ios/`;
  const out: ZipEntry[] = [];
  for (const e of readZip(o.template)) {
    let data = e.data;
    const n = e.name;
    if (n === 'ios/App/App/public/index.html') {
      data = Buffer.from(o.testReportUrl ? withTestReporter(o.html, o.testReportUrl) : o.html, 'utf8');
    } else if (n === 'ios/App/App/capacitor.config.json') {
      const cfg = JSON.parse(data.toString('utf8'));
      cfg.appId = o.bundleId;
      cfg.appName = o.title;
      data = Buffer.from(JSON.stringify(cfg, null, 2), 'utf8');
    } else if (n === 'ios/App/App/Info.plist') {
      data = Buffer.from(patchInfoPlist(data.toString('utf8'), o), 'utf8');
    } else if (n === 'ios/App/App.xcodeproj/project.pbxproj') {
      data = Buffer.from(patchPbxproj(data.toString('utf8'), o), 'utf8');
    } else if (n.startsWith('ios/App/App/Assets.xcassets/AppIcon.appiconset/') && n.endsWith('.png') && o.icon) {
      data = o.icon;
    }
    out.push({ name: root + n, method: 8, data });
  }
  out.push({ name: root + '.github/workflows/testflight.yml', method: 8, data: Buffer.from(workflowYaml(), 'utf8') });
  out.push({ name: root + 'codemagic.yaml', method: 8, data: Buffer.from(codemagicYaml(o.bundleId), 'utf8') });
  out.push({ name: root + 'README.md', method: 8, data: Buffer.from(readmeMd(o), 'utf8') });
  out.push({ name: root + '.gitignore', method: 8, data: Buffer.from('build/\nDerivedData/\nxcuserdata/\n*.p8\n.DS_Store\n', 'utf8') });
  return writeZip(out);
}

export function inspectIosProject(zip: Buffer): { bundleId?: string; title?: string; version?: string; build?: string } {
  const entries = readZip(zip);
  const get = (suffix: string) => entries.find((e) => e.name.endsWith(suffix))?.data.toString('utf8') || '';
  const pbx = get('ios/App/App.xcodeproj/project.pbxproj');
  const plist = get('ios/App/App/Info.plist');
  return {
    bundleId: /PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/.exec(pbx)?.[1],
    version: /MARKETING_VERSION = ([^;]+);/.exec(pbx)?.[1],
    build: /CURRENT_PROJECT_VERSION = ([^;]+);/.exec(pbx)?.[1],
    title: /<key>CFBundleDisplayName<\/key>\s*<string>([^<]*)<\/string>/.exec(plist)?.[1],
  };
}
