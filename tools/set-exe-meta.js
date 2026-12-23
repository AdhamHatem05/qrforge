'use strict';
// Patch the packaged Windows exe: icon + version strings.
const fs = require('fs');
const path = require('path');
const ResEdit = require('resedit');

const exePath = process.argv[2];
const icoPath = process.argv[3] || path.join(__dirname, '..', 'build', 'icon.ico');
const version = process.argv[4] || '1.0.0';

if (!exePath) {
  console.error('usage: node set-exe-meta.js <exe> [ico] [version]');
  process.exit(1);
}

const [maj, min, pat] = version.split('.').map((n) => parseInt(n, 10) || 0);

const data = fs.readFileSync(exePath);
const exe = ResEdit.NtExecutable.from(data, { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exe);

const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
  res.entries,
  1,
  1033,
  iconFile.icons.map((i) => i.data)
);

const vis = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
const vi = vis[0];
vi.setStringValues(
  { lang: 1033, codepage: 1200 },
  {
    ProductName: 'QRForge',
    FileDescription: 'QRForge - create and read QR codes',
    CompanyName: 'Adham Hatem',
    LegalCopyright: 'MIT License',
    OriginalFilename: 'QRForge.exe',
    InternalName: 'QRForge',
    ProductVersion: version,
    FileVersion: version
  }
);
vi.setFileVersion(maj, min, pat, 0);
vi.setProductVersion(maj, min, pat, 0);
vi.outputToResourceEntries(res.entries);
res.outputResource(exe);
fs.writeFileSync(exePath, Buffer.from(exe.generate()));
console.log('patched', exePath);
