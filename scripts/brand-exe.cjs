// electron-builder afterPack hook: sets the IndieForge icon + version info on the Windows exe
// without the winCodeSign toolchain (which needs symlink privileges on Windows).
const fs = require('node:fs');
const path = require('node:path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const ResEdit = require('resedit');
  const info = context.packager.appInfo;
  const exePath = path.join(context.appOutDir, `${info.productFilename}.exe`);
  const icoPath = path.join(context.packager.projectDir, 'build', 'icon.ico');
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);
  if (fs.existsSync(icoPath)) {
    const ico = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
    const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
    const id = groups[0]?.id ?? 1;
    const lang = groups[0]?.lang ?? 1033;
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, ico.icons.map((i) => i.data));
  }
  const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
  if (vi) {
    const ver = String(info.version).replace(/-.*/, '').split('.').map((n) => parseInt(n, 10) || 0);
    while (ver.length < 4) ver.push(0);
    vi.setFileVersion(...ver);
    vi.setProductVersion(...ver);
    const lang = { lang: 1033, codepage: 1200 };
    vi.setStringValues(lang, {
      ProductName: info.productName,
      FileDescription: info.productName,
      CompanyName: 'IndieForge',
      LegalCopyright: `© ${new Date().getFullYear()} IndieForge`,
      OriginalFilename: `${info.productFilename}.exe`,
      InternalName: info.productFilename,
      FileVersion: info.version,
      ProductVersion: info.version,
    });
    vi.outputToResourceEntries(res.entries);
  }
  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  console.log(`  • branded ${path.basename(exePath)} (icon + version ${info.version})`);
};
