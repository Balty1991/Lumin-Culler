// Copii ale pozelor generate cu AI, cu dată EXIF și nume ca pe telefon. Pixelii nu se ating.
const fs = require('fs'); const S = '@S@/';
const D = { A1: ['2026:12:13 17:31:', 0], A2: ['2026:12:24 18:02:', 0], A3: ['2026:12:22 10:14:', 0], A4: ['2026:12:18 11:20:', 0],
  B05: '2026:12:06 16:12:10', B06: '2026:12:05 17:40:08', C30: '2026:12:05 17:40:08', B07: '2026:11:21 13:05:00', B08: '2026:01:18 11:30:00', B09: '2026:12:20 12:15:00', B10: '2026:12:25 08:20:00',
  B11: '2026:10:11 15:20:00', B12: '2026:11:08 12:44:00', B13: '2026:12:24 21:10:00', B14: '2026:02:08 12:05:00', B15: '2026:12:25 14:02:00', B16: '2026:03:14 10:40:00', B17: '2026:12:21 17:15:00', B18: '2026:12:20 17:02:00',
  C23: '2026:12:23 12:10:00', C24: '2026:12:19 18:41:00', C25: '2026:12:19 18:42:30', C26: '2026:12:16 09:12:00', C27: '2026:12:17 22:10:00', C28: '2026:05:09 18:20:00', C29: '2026:11:17 09:00:00',
  D31: '2026:12:20 09:30:00', D32: '2026:12:23 19:20:00', D33: '2026:11:14 20:05:00', D34: '2026:12:19 17:25:00', D35: '2026:12:19 18:35:00', D36: '2026:01:25 13:00:00' };
const NAME = { C19: 'Screenshot_20261104_182410_WhatsApp.jpg', C20: 'Screenshot_20261107_162700_Maps.jpg', C21: 'IMG-20261216-WA0004.jpg', C22: 'IMG-20261224-WA0011.jpg' };
function app1(date) { // TIFF little endian: IFD0 -> ExifIFD -> DateTimeOriginal
  const t = Buffer.alloc(8 + 2 + 12 + 4 + 2 + 12 + 4 + 20); t.write('II', 0); t.writeUInt16LE(42, 2); t.writeUInt32LE(8, 4);
  t.writeUInt16LE(1, 8); t.writeUInt16LE(0x8769, 10); t.writeUInt16LE(4, 12); t.writeUInt32LE(1, 14); t.writeUInt32LE(26, 18);
  t.writeUInt16LE(1, 26); t.writeUInt16LE(0x9003, 28); t.writeUInt16LE(2, 30); t.writeUInt32LE(20, 32); t.writeUInt32LE(44, 36); t.write(date + '\0', 44, 'latin1');
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t]), h = Buffer.from([0xff, 0xe1, 0, 0]); h.writeUInt16BE(body.length + 2, 2); return Buffer.concat([h, body]);
}
const map = {};
const ALL = [...fs.readdirSync(S + 'famt').filter(f => !/^A\d[bcd]/.test(f)).map(f => 'famt/' + f), ...fs.readdirSync(S + 'creste/lucru/rafale').map(f => 'creste/lucru/rafale/' + f)];
for (const path of ALL) {
  const f = path.split('/').pop(), src = fs.readFileSync(S + path), k3 = f.slice(0, 3); let d = D[k3] || (D[f.slice(0, 2)] && D[f.slice(0, 2)][0] + String(4 + 'bacd'.indexOf(f[2]) * 2).padStart(2, '0'));
  const name = NAME[k3] || `IMG_${d.replace(/[: ]/g, m => m === ' ' ? '_' : '')}${k3 === 'C30' ? '_1' : ''}.jpg`;
  fs.writeFileSync(S + 'creste/lucru/poze/' + name, d ? Buffer.concat([src.subarray(0, 2), app1(d), src.subarray(2)]) : src); map[name] = f;
}
fs.writeFileSync(S + 'creste/lucru/map.json', JSON.stringify(map, null, 1)); console.log(Object.keys(map).length);
