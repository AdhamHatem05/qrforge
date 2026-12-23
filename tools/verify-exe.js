'use strict';
const fs = require('fs');
const ResEdit = require('resedit');

const exePath = process.argv[2];
const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exe);
const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
const strings = vi.getStringValues({ lang: 1033, codepage: 1200 });
const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
const sizes = (groups[0] ? groups[0].icons : []).map((i) => `${i.width || 256}x${i.height || 256}`);
console.log(JSON.stringify({ strings, iconCount: sizes.length, iconSizes: sizes }, null, 2));
