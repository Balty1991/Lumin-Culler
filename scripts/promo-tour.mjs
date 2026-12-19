// Turul de PROMOVARE v2 (pentru material video TikTok), separat de turul de smoke:
// același emulator și aceleași poze de test, dar filmat ca utilizare reală, în
// ritm uman, în TREI scenarii scurte, fiecare construit în jurul UNUI rezultat
// vizibil, ținut pe ecran destul cât să se citească. ORDINEA de rulare e parte
// din corectitudine, nu din montaj (vezi comentariul mare de la secțiunea 2c):
//   A „curatenie.mp4” — PRIMUL, imediat după verificarea primei citiri:
//       Curățenie: cardul „Curățenia zilei/săptămânii”, apeși „Mută N în coș”,
//       confirmi dialogul Android, iar rezultatul „Ai eliberat {size}” rămâne
//       pe ecran;
//   C „prima-privire.mp4” — „Un minut azi”: intri în sortarea zilei, iei decizii
//       reale (Păstrez / Nu păstrez / Revin mâine) cu pauze de citire între ele;
//   B „serii.mp4” — Galerie → Zile → o serie: alegi cadrul bun din serie.
// Navigarea și încărcările se fac ÎNAINTE de pornirea înregistrării fiecărui
// scenariu, ca materialul să nu conțină așteptări moarte. Interfața e pusă
// întâi pe română (locala sistemului + repornirea emulatorului; aplicația își
// ia limba din navigator.languages când omul n-a ales una explicit — vezi
// src/i18n/index.ts). Dacă româna nu prinde, turul continuă în engleză și
// spune asta în jurnal și în promo/limba.txt.
// Ieșirea merge în <argv[2]>/promo: cele trei mp4-uri, capturi și jurnale.
import { _android as android } from 'playwright-core';
import { mkdirSync, writeFileSync, readFileSync, openSync, statSync, utimesSync } from 'node:fs';
import { spawn } from 'node:child_process';

const OUT = `${process.argv[2] || 'smoke-out'}/promo`;
const PKG = 'com.luminculler.app';
mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const warn = msg => console.log(`::warning::Promo: ${msg}`);
const say = msg => console.log(`Promo: ${msg}`);

const adb = (args, capture = false) => new Promise(res => {
  const p = spawn('adb', args, { stdio: capture ? ['ignore', 'pipe', 'ignore'] : 'ignore' });
  let out = '';
  if (capture) p.stdout.on('data', d => { out += d; });
  p.on('close', () => res(out));
  p.on('error', () => res(out));
});

// ── Ritm uman ────────────────────────────────────────────────────────────────
// Pauze scurte și variate înainte de atingeri (omul întâi se uită, apoi apasă),
// timp de citire pe fiecare poză și rezultate ținute pe ecran. Variația e
// pseudo-aleatoare deterministă (același tur → același ritm), nu un metronom.
let paceN = 0;
const dwell = (min, max) => { paceN += 1; return sleep(min + ((paceN * 173) % Math.max(1, max - min))); };
const preTap = () => dwell(500, 900);            // ochii ajung pe buton înaintea degetului
const readPause = () => dwell(900, 1500);        // timp de citire pe o poză/un card
const holdResult = () => sleep(3500);            // rezultatul rămâne pe ecran, lizibil
const smoothWheel = async (total = 600, steps = 6) => {
  const each = Math.round(total / steps);
  for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, each); await sleep(130); }
};

// ── 1. Limba română pe emulator, înainte de orice pornire a aplicației ──────
// persist.sys.locale se citește la pornire; system_locales și locala per-aplicație
// întăresc. Repornirea e înăuntrul rulării pe emulator (scriptul workflow-ului),
// deci nu costă o rulare nouă.
await adb(['shell', 'settings', 'put', 'system', 'system_locales', 'ro-RO']);
await adb(['shell', 'setprop', 'persist.sys.locale', 'ro-RO']);
await adb(['shell', 'cmd', 'locale', 'set-app-locales', PKG, '--locales', 'ro-RO']);
say('repornesc emulatorul cu locala ro-RO…');
await adb(['reboot']);
await adb(['wait-for-device']);
let booted = false;
for (let i = 0; i < 40 && !booted; i++) {
  const v = await adb(['shell', 'getprop', 'sys.boot_completed'], true);
  booted = v.trim() === '1';
  if (!booted) await sleep(5000);
}
say(`emulator pornit din nou: ${booted}`);
await sleep(5000);

// ── 1b. Dublurile mari, DIRECT în galeria aparatului, înainte de prima citire ─
// Strategia pentru scenariul de curățenie (vezi comentariul mare de la
// scenariul A): raportul de curățenie vede doar poze cu `mediaUri`, iar
// mediaUri îl pune doar cititorul de galerie al aplicației. Dublurile de mai
// jos sunt copii ale primei poze de referință, umflate la ~19,5 MB cu
// segmente COM valide: aceeași imagine decodată → același dHash → o singură
// serie; semnătura unică din primul segment face ca nicio deduplicare să nu
// le sară. Le împingem în MediaStore ÎNAINTE ca aplicația să pornească, fără
// niciun „Trimite către Cherrypic”: prima citire (pornită din FirstRun, la
// secțiunea 2) le importă cu mediaUri, ca la un utilizator real. Fiecare
// copie poartă în EXIF data de IERI (vezi exifApp1 mai jos): raportul
// săptămânii (fereastra de 7 zile) le cuprinde, dar sortarea zilei de azi
// nu le vede — la rularea #1321 sesiunea de sortare s-a deschis cu seria
// lor de 8 × 19,5 MB, niciun buton de decizie n-a răspuns ~8 minute, iar
// pagina a murit; cu data de ieri, seria nu mai e „de azi” deloc.
const N_DUP = 8;
let dupInStore = 0;
try {
  const srcD0 = readFileSync('docs/design/referinta/photos.js', 'utf8');
  const urisD0 = JSON.parse(srcD0.replace(/^const P=/, '').replace(/;\s*$/, ''));
  const baseJpeg0 = Buffer.from(urisD0[0].split(',')[1], 'base64');
  // Data de IERI, la prânz (ora aparatului): photoTime = capturedAt ??
  // importedAt (days.ts:37), iar capturedAt vine din EXIF-ul fișierului —
  // importPipeline.ts:901 (parseExif → DateTimeOriginal, exifParser.ts:57)
  // — și din listarea nativă, MediaStore DATE_TAKEN cu rezervă DATE_ADDED
  // (MediaLibraryPlugin.kt:689). Prânzul de ieri e „ieri” în orice fus.
  const dupWhen = new Date(Date.now() - 86_400_000); dupWhen.setHours(12, 0, 0, 0);
  const pad2 = n => String(n).padStart(2, '0');
  const dupDateStr = `${dupWhen.getFullYear()}:${pad2(dupWhen.getMonth() + 1)}:${pad2(dupWhen.getDate())} ${pad2(dupWhen.getHours())}:${pad2(dupWhen.getMinutes())}:${pad2(dupWhen.getSeconds())}`;
  // Segment APP1 EXIF minimal și valid: TIFF little-endian; IFD0 (la 8) cu
  // DateTime (0x0132) și pointerul ExifIFD (0x8769 → 38); ExifIFD cu
  // DateTimeOriginal (0x9003). Șirurile (19 caractere + NUL = 20) stau la
  // 56 și 76; exact etichetele pe care le citește parseExif.
  const exifApp1 = (() => {
    const tiff = Buffer.alloc(96);
    tiff.write('II', 0, 'ascii'); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4);
    const entry = (off, tag, type, count, valOff) => {
      tiff.writeUInt16LE(tag, off); tiff.writeUInt16LE(type, off + 2);
      tiff.writeUInt32LE(count, off + 4); tiff.writeUInt32LE(valOff, off + 8);
    };
    tiff.writeUInt16LE(2, 8);
    entry(10, 0x0132, 2, 20, 56);
    entry(22, 0x8769, 4, 1, 38);
    tiff.writeUInt32LE(0, 34);
    tiff.writeUInt16LE(1, 38);
    entry(40, 0x9003, 2, 20, 76);
    tiff.writeUInt32LE(0, 52);
    tiff.write(dupDateStr, 56, 'ascii');
    tiff.write(dupDateStr, 76, 'ascii');
    const data = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
    const seg = Buffer.alloc(4 + data.length);
    seg[0] = 0xFF; seg[1] = 0xE1; seg.writeUInt16BE(data.length + 2, 2);
    data.copy(seg, 4);
    return seg;
  })();
  const makeBigCopy = idx => {
    const parts = [baseJpeg0.subarray(0, 2), exifApp1]; // SOI + EXIF (ieri)
    for (let s = 0; s < 300; s++) {
      const seg = Buffer.alloc(65_004);
      seg[0] = 0xFF; seg[1] = 0xFE; // COM
      seg.writeUInt16BE(65_002, 2);
      seg.fill(0x61 + (idx % 20), 4);
      if (s === 0) seg.write(`cherrypic-promo-dup-${idx}`, 4, 'ascii');
      parts.push(seg);
    }
    parts.push(baseJpeg0.subarray(2));
    return Buffer.concat(parts);
  };
  const tmpD0 = '/tmp/dup-photos'; mkdirSync(tmpD0, { recursive: true });
  for (let i = 1; i <= N_DUP; i++) {
    const f = `${tmpD0}/dup-${String(i).padStart(2, '0')}.jpg`;
    writeFileSync(f, makeBigCopy(i));
    utimesSync(f, dupWhen, dupWhen); // și mtime ieri (adb push îl păstrează): a doua plasă, dacă scanarea ar cădea pe el
  }
  await adb(['shell', 'mkdir', '-p', '/sdcard/Pictures/smoke']);
  for (let i = 1; i <= N_DUP; i++) await adb(['push', `${tmpD0}/dup-${String(i).padStart(2, '0')}.jpg`, '/sdcard/Pictures/smoke/']);
  await adb(['shell', 'content', 'call', '--method', 'scan_volume', '--uri', 'content://media', '--arg', 'external_primary']);
  await sleep(4000);
  const q0 = await adb(['shell', 'content', 'query', '--uri', 'content://media/external/images/media', '--projection', '_id:_display_name'], true);
  dupInStore = [...q0.matchAll(/_display_name=dup-\d+\.jpg/g)].length;
  say(`dubluri mari în MediaStore, înainte de pornirea aplicației: ${dupInStore}/${N_DUP}`);
  say(`dublurile sunt datate ieri (${dupDateStr}) — le ia raportul săptămânii, nu sortarea de azi`);
} catch (e) { warn(`însămânțarea timpurie a dublurilor: ${e.message.split('\n')[0]}`); }

const [device] = await android.devices();
if (!device) { console.log('::error::Promo: niciun emulator după repornire'); process.exit(1); }
await device.shell('wm size 720x1600');
await device.shell('wm density 300');
await device.shell(`am force-stop ${PKG}`);
await device.shell('logcat -c');
await device.shell(`am start -W -n ${PKG}/.MainActivity`);
const live = spawn('adb', ['logcat', '-v', 'time'], { stdio: ['ignore', openSync(`${OUT}/live-logcat.txt`, 'w'), 'ignore'] });
let webview = await device.webView({ pkg: PKG }, { timeout: 90_000 });
let page = await webview.page();
const errors = [];
const watch = p => {
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  p.on('pageerror', e => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
};
watch(page);
await sleep(8000);

// Etichetele în ambele limbi: turul merge pe ce găsește efectiv în pagină.
// Valorile sunt cele randate REAL de aplicația lx (verificate în surse, nu presupuse):
// navigarea din doc ia lx.nav.* (LuminApp), intrarea în sortare e lx.today.check
// (TodayScreen), iar deciziile iau aria-label-urile din SwipeSort — lx.keep,
// lx.notToday, lx.sort.later. „Candidat”/„Deoparte”/„Păstrează”/„Respinge” sunt din
// interfața veche (TikTokSort/inspector) și nu există pe ecranul filmat.
const L = {
  ro: {
    navToday: ['Azi'], navGallery: ['Galerie'], navClean: ['Curățenie'], navCreate: ['Creații'],
    navAssistant: ['Asistent'],
    homeRe: /Pozele de azi|Decide tu|Bună (dimineața|ziua|seara)/,
    chatRe: /Întreabă-ți galeria/,
    cleanRe: /Ce poți scoate din galerie|Curățenia gratuită a lunii|Clipuri video/,
    decide: ['Decide tu'], startRe: /^Începe \(\d+\)/,
    keep: ['Păstrez'], reject: ['Nu păstrez'], aside: ['Revin mâine'],
    viewDays: ['Zile'], seriesRe: /^Serie de \d+/,
    trashRe: /^Mută \d+ în coș/,
    freedRe: /Ai eliberat|Ziua e curată|Săptămâna e curată/,
    sortAllRe: /Adaugă și sortează toată galeria|Sortează tot/,
    pickGo: ['Păstrez asta'], resumeNew: ['Începe lotul de la capăt'],
    dismiss: ['Mai târziu', 'Nu acum', 'Am înțeles'],
    markers: ['Azi', 'Curățenie', 'Creații', 'Galerie', 'Începe', 'Setări'],
  },
  en: {
    navToday: ['Today'], navGallery: ['Gallery'], navClean: ['Cleanup'], navCreate: ['Create'],
    navAssistant: ['Assistant'],
    homeRe: /You decide|Good (morning|afternoon|evening)/,
    chatRe: /Ask your gallery/,
    cleanRe: /free cleanup of the month|Video clips/,
    decide: ['You decide'], startRe: /^Start \(\d+\)/,
    keep: ['Keep'], reject: ["Don't keep"], aside: ['Back tomorrow'],
    viewDays: ['Days'], seriesRe: /^Burst of \d+/,
    trashRe: /^Move \d+ to trash/,
    freedRe: /You freed|is clean/,
    sortAllRe: /Add and sort the whole gallery|Sort all/,
    pickGo: ['Keep this one'], resumeNew: ['Start the batch over'],
    dismiss: ['Later', 'Not now', 'Got it'],
    markers: ['Today', 'Cleanup', 'Create', 'Gallery', 'Settings'],
  },
};
let lang = 'en';
let labels = L.en;

const pageText = async () => {
  try { return await page.evaluate(() => (document.body ? document.body.innerText.slice(0, 6000) : '')); }
  catch { return ''; }
};
const waitText = async (re, timeoutMs = 30_000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (re.test(await pageText())) return true;
    await sleep(1500);
  }
  return false;
};
const detectLang = async () => {
  const txt = await pageText();
  const roHits = L.ro.markers.filter(w => txt.includes(w));
  const enHits = L.en.markers.filter(w => txt.includes(w));
  writeFileSync(`${OUT}/limba.txt`,
    `markeri RO găsiți (${roHits.length}): ${roHits.join(', ') || '—'}\nmarkeri EN găsiți (${enHits.length}): ${enHits.join(', ') || '—'}\n\n--- începutul textului paginii ---\n${txt.slice(0, 1500)}\n`);
  return roHits.length >= 2 && roHits.length > enHits.length ? 'ro' : 'en';
};

const clickBtn = async (names, { timeout = 12_000, first = false } = {}) => {
  for (const name of names) {
    const b = page.getByRole('button', { name, exact: true });
    try { await (first ? b.first() : b.last()).click({ timeout, force: true }); return name; } catch { /* următorul nume */ }
  }
  return null;
};
const clickBtnRe = async (re, { timeout = 15_000 } = {}) => {
  try { await page.getByRole('button', { name: re }).first().click({ timeout, force: true }); return String(re); } catch { return null; }
};
const clickText = async (names, { timeout = 10_000 } = {}) => {
  for (const name of names) {
    try { await page.getByText(name, { exact: true }).first().click({ timeout, force: true }); return name; } catch { /* următorul */ }
  }
  return null;
};
const dismiss = async () => {
  for (const label of [...L.ro.dismiss, ...L.en.dismiss]) {
    const b = page.getByRole('button', { name: label, exact: true });
    if (await b.count().catch(() => 0)) { await b.last().click({ timeout: 3000 }).catch(() => {}); await sleep(1200); }
  }
};
// Navigarea principală: EXACT rețeta rnav2 din turul de smoke (secțiunea
// redesign, dovedită pe același build): închide foile, apoi butonul după nume
// accesibil în toată pagina, .last(), clic forțat cu timeout de 30 s și o
// reîncercare după 6 s. După importul pozelor firul principal e ocupat minute
// întregi, iar clicurile scurte expiră fără ca eticheta să fie greșită.
const nav = async names => {
  for (const name of names) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await dismiss();
        await page.getByRole('button', { name, exact: true }).last().click({ timeout: 30_000, force: true });
        await sleep(2200);
        return;
      } catch { await sleep(6000); }
    }
  }
  throw new Error(`navigare negăsită: ${names.join('/')}`);
};
const shot = async name => {
  try { writeFileSync(`${OUT}/${name}.png`, await page.screenshot({ timeout: 20_000 })); }
  catch (e) { warn(`captură ${name}: ${e.message.split('\n')[0]}`); }
};
const step = async (name, fn, holdMs = 2200) => {
  try { await fn(); await sleep(holdMs); await shot(name); say(`pas ok: ${name}`); }
  catch (e) { warn(`${name}: ${e.message.split('\n')[0]}`); }
};
// Dialogul nativ Android (confirmarea mutării în coșul galeriei NU e în WebView:
// vine de la MediaStore, ca fereastră de sistem). Îl citim cu uiautomator și
// apăsăm butonul de confirmare după eticheta vizibilă, în română sau engleză.
const tapNativeConfirm = async (timeoutMs = 25_000) => {
  const want = ['Mută în coșul de gunoi', 'Mută în coș', 'Move to trash', 'Șterge definitiv', 'Șterge', 'Delete', 'Permite', 'Allow', 'OK'];
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    await device.shell('uiautomator dump /sdcard/ui.xml').catch(() => {});
    const xml = await adb(['shell', 'cat', '/sdcard/ui.xml'], true);
    if (xml) {
      const nodes = [...xml.matchAll(/<node[^>]*>/g)].map(m => m[0]);
      for (const label of want) {
        for (const n of nodes) {
          if (!n.includes(`text="${label}"`) && !n.includes(`content-desc="${label}"`)) continue;
          const b = n.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
          if (!b) continue;
          const cx = Math.round((+b[1] + +b[3]) / 2);
          const cy = Math.round((+b[2] + +b[4]) / 2);
          await preTap();
          await device.shell(`input tap ${cx} ${cy}`);
          say(`dialog nativ: am apăsat „${label}” la ${cx},${cy}`);
          return label;
        }
      }
    }
    await sleep(1500);
  }
  return null;
};

// ── 2. Primii pași (FirstRun) + verificarea limbii ──────────────────────────
// CAUZA scorului 0/8 de la rularea #1300: turul nu încheia NICIODATĂ primii
// pași ai aplicației. FirstRun (src/ui/FirstRun.tsx) e un dialog modal pe tot
// ecranul, deschis cât timp welcomeSeen e fals; pasul 0 se trece cu CTA-ul
// fr.start — „Începe" în română, „Start" în engleză (src/i18n/{ro,en}.ts).
// Scriptul apăsa textul englezesc „Start" pe o interfață românească, deci
// rămânea pe loc: modalul prindea apoi toate clicurile la coordonate (inclusiv
// pe docul de jos), iar sortarea automată a zilei — cea care produce cartea
// „Decide tu" de pe Azi — e condiționată de welcomeSeen în LuminApp.tsx, deci
// nu apărea nimic de sortat. Aici facem lanțul explicit, în ambele limbi, cu
// etichetele reale: fr.start („Începe”) → pasul 2 → fr.photos.readAll
// („Analizează galeria”), butonul care pornește citirea galeriei.
// ATENȚIE la pasul 2: „Mai târziu” de acolo NU e un pas al lanțului, e
// săritul peste tot (FirstRun.tsx: skip() = stopGalleryReader() +
// dismissWelcome) — apăsat, oprește cititorul cu flag persistent
// (lumin-gallery-read-stopped) și nicio citire de galerie nu mai pornește în
// tur. Așa au ratat rulările #1315–#1319: fără citire, nicio poză nu primea
// mediaUri, iar raportul de curățenie (weeklyReport.ts:26) rămânea gol.
// „Mai târziu” rămâne doar rezervă, dacă butonul citirii lipsește.
const frRoot = () => page.locator('.v3-screen.fr');
const firstRunOpen = async () => (await frRoot().count().catch(() => 0)) > 0;
const frClickText = async (names, timeout = 15_000) => {
  for (const name of names) {
    try { await frRoot().getByText(name, { exact: true }).first().click({ timeout, force: true }); return name; } catch { /* următorul nume */ }
  }
  return null;
};
const completeFirstRun = async (waitMs = 0) => {
  for (let waited = 0; !(await firstRunOpen()) && waited < waitMs; waited += 4000) await sleep(4000);
  if (!(await firstRunOpen())) return true;
  await frClickText(['Începe', 'Start']);
  await sleep(2500);
  if (await firstRunOpen()) {
    // Pasul 2 („Galeria ta”): butonul principal e citirea galeriei —
    // fr.photos.readAll, „Analizează galeria” / „Analyze my gallery”
    // (src/i18n/{ro,en}.ts), al cărui onClick e FirstRun.auto() →
    // readWholeGallery(true). El importă dublurile puse în MediaStore la
    // secțiunea 1b, CU mediaUri. NU apăsăm „Mai târziu” (vezi comentariul
    // de deasupra): ar opri cititorul și citirea n-ar mai porni deloc.
    const read = await frClickText(['Analizează galeria', 'Analyze my gallery']);
    say(`primii pași: butonul citirii galeriei din onboarding: ${read || 'NEGĂSIT'}`);
    await sleep(3000);
    if (!read && (await firstRunOpen())) { await frClickText(['Mai târziu', 'Later']); await sleep(2500); }
  }
  await dismiss();
  const done = !(await firstRunOpen());
  say(`primii pași (FirstRun): ${done ? 'parcurși' : 'ecranul a rămas deschis'}`);
  return done;
};
// Reconectarea la pagină după ce WebView-ul e recreat (intențiile SEND o fac),
// copiată din secțiunea redesign a turului de smoke („reconectare").
const reconnect = async () => {
  await device.shell(`am start -W -n ${PKG}/.MainActivity`); await sleep(4000);
  webview = await device.webView({ pkg: PKG }, { timeout: 60_000 });
  page = await webview.page(); watch(page); await sleep(3000);
};
// Cititorul face pauză la nesfârșit cu bateria sub 20% neîncărcată
// (galleryReader.lowBattery); un emulator raportat greșit ar bloca prima
// citire fără niciun semn. Îl punem pe priză, cu bateria plină.
await adb(['shell', 'dumpsys', 'battery', 'set', 'ac', '1']);
await adb(['shell', 'dumpsys', 'battery', 'set', 'level', '100']);
await step('bun-venit', async () => { await completeFirstRun(20_000); });
await dismiss();
lang = await detectLang();
say(`limba detectată după pornire: ${lang}`);
if (lang !== 'ro') {
  // Comutatorul din aplicație: Setări → Limbă/Language → Română.
  await step('comuta-limba', async () => {
    await clickBtn(['Settings', 'Setări'], { timeout: 10_000, first: true });
    await sleep(2500);
    await clickText(['Language', 'Limba'], { timeout: 8000 });
    await sleep(2000);
    await clickText(['Română'], { timeout: 8000 });
    await sleep(3500);
  });
  lang = await detectLang();
  say(`limba după comutarea din aplicație: ${lang}`);
  await device.shell('input keyevent 4').catch(() => {}); await sleep(2000);
}
labels = L[lang];
console.log(`Promo: interfața rulează în ${lang === 'ro' ? 'ROMÂNĂ' : 'ENGLEZĂ'} (vezi promo/limba.txt)`);

// ── 2b. Prima citire a galeriei: așteptarea ei și verificarea dublurilor ────
// Citirea pornită la FirstRun (secțiunea 2) importă pozele din MediaStore cu
// mediaUri. O așteptăm și o verificăm DIRECT în baza aplicației (IndexedDB
// „lumin-culler-v2”, tabela photos — src/core/db.ts): câte poze sunt în
// bibliotecă, câte au mediaUri și câte sunt dublurile mari (potrivire după
// nume dup-*.jpg sau după mărime > 15 MB — singurele fișiere mari din
// galerie; referința are cel mult ~46 KB). Dacă dublurile nu intră, jurnalul
// o spune explicit aici, nu abia la cardul lipsă din Curățenie.
// Citirea stării bibliotecii, întărită după contradicția din rularea #1323
// (verificarea de la 08:56 spunea 8/8 cu mediaUri, cea de dinaintea curățeniei
// spunea 0/8, fără cifrele din spate): până la 3 încercări, cursă de 45 s
// (firul principal e ocupat minute întregi de analiza din fundal, iar cursa
// veche de 20 s putea întoarce null fără ca baza să aibă vreo vină) și, pe
// lângă contoare, `dupRows` = câte rânduri potrivesc filtrul dublurilor
// INDIFERENT de mediaUri, plus primele nume — ca o contradicție viitoare să
// se diagnosticheze dintr-o singură linie: rânduri dispărute (dupRows=0),
// mediaUri șters (dupRows=8, dupsWithUri=0) sau verificare picată (null).
const libraryState = async () => {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const work = page.evaluate(async () => {
        const db = await new Promise((res, rej) => {
          const r = indexedDB.open('lumin-culler-v2');
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error);
        });
        const rows = await new Promise((res, rej) => {
          const q = db.transaction('photos', 'readonly').objectStore('photos').getAll();
          q.onsuccess = () => res(q.result);
          q.onerror = () => rej(q.error);
        });
        const dups = rows.filter(p => (p.fileName || '').startsWith('dup-') || (p.sizeBytes || 0) > 15_000_000);
        return {
          total: rows.length,
          withUri: rows.filter(p => !!p.mediaUri).length,
          dupRows: dups.length,
          dupsWithUri: dups.filter(p => !!p.mediaUri).length,
          names: dups.slice(0, 3).map(p => `${p.fileName || '?'}:${p.mediaUri ? 'uri' : 'fără-uri'}`),
        };
      });
      const st = await Promise.race([work, sleep(45_000).then(() => null)]);
      if (st) return st;
    } catch { /* încercarea următoare */ }
    if (attempt < 2) await sleep(5000);
  }
  return null;
};
const stateLine = st => st
  ? `${st.total} poze în bibliotecă, ${st.withUri} cu mediaUri, rânduri-dublură ${st.dupRows}, dubluri mari cu mediaUri: ${st.dupsWithUri}/${N_DUP} [${st.names.join(', ')}]`
  : 'verificarea bibliotecii a întors null (evaluate ocupat sau expirat la toate încercările)';
let dupRead = { total: 0, withUri: 0, dupsWithUri: 0 };
{
  const t0 = Date.now();
  while (Date.now() - t0 < 300_000) {
    const st = await libraryState();
    if (st) {
      dupRead = st;
      say(`citirea galeriei: ${stateLine(st)} (în MediaStore erau ${dupInStore}/${N_DUP})`);
      if (st.dupsWithUri >= N_DUP) break;
    }
    await sleep(15_000);
  }
  const board = (await pageText()).replace(/\s+/g, ' ').slice(0, 200);
  say(`starea ecranului după prima citire: „${board}”`);
  if (dupRead.dupsWithUri >= N_DUP) say('dublurile mari sunt în bibliotecă, cu mediaUri — raportul de curățenie le poate vedea');
  else warn(`dublurile NU au fost importate de prima citire (${dupRead.dupsWithUri}/${N_DUP} cu mediaUri) — raportul de curățenie nu le va vedea; ăsta e motivul ratării, dacă cardul lipsește`);
}

// ── Ajutoarele de înregistrare și de navigare verificată ────────────────────
// (mutate aici, înaintea scenariilor: curățenia rulează acum prima, la 2c)
const recStart = async file => {
  await device.shell(`rm -f /sdcard/${file}`).catch(() => {});
  spawn('adb', ['shell', 'screenrecord', '--size', '720x1600', '--bit-rate', '6000000', '--time-limit', '170', `/sdcard/${file}`], { stdio: 'ignore' });
  await sleep(1500);
  say(`înregistrare pornită: ${file}`);
};
const recStop = async file => {
  await device.shell('pkill -2 screenrecord').catch(() => {});
  await sleep(3000);
  await adb(['pull', `/sdcard/${file}`, `${OUT}/${file}`]);
  let size = 0;
  try { size = statSync(`${OUT}/${file}`).size; } catch { /* lipsă */ }
  say(`înregistrare oprită: ${file} — ${size} octeți`);
  if (!size) warn(`${file} nu a putut fi descărcat sau e gol; rămân capturile din promo/`);
  return size;
};
const pageAlive = async () => {
  try { return await Promise.race([page.evaluate(() => document.readyState), sleep(6000).then(() => null)]) !== null; }
  catch { return false; }
};
const ensureAlive = async () => {
  if (await pageAlive()) return;
  warn('pagina nu mai răspunde; încerc reconectarea');
  await reconnect().catch(e => warn(`reconectare: ${e.message.split('\n')[0]}`));
  await dismiss();
  await completeFirstRun().catch(() => {});
};
// Deciziile din sortare (SwipeSort.tsx, .lx-sort-actions): trei butoane rotunde
// doar cu pictogramă — button.drop (aria-label lx.notToday „Nu păstrez”),
// button.later (lx.sort.later „Revin mâine”), button.keep (lx.keep „Păstrez”).
// Apăsăm după NUMELE accesibil, .last(), clic forțat, 30 s (dovedit în turul de
// smoke), cu rezerva pe clasă, independentă de limbă.
const decideOnce = async kind => {
  const cls = kind === 'keep' ? 'keep' : kind === 'reject' ? 'drop' : 'later';
  const names = kind === 'keep' ? labels.keep : kind === 'reject' ? labels.reject : labels.aside;
  await preTap();
  try { await page.getByRole('button', { name: names[0], exact: true }).last().click({ timeout: 30_000, force: true }); return names[0]; } catch { /* rezerva pe clasă, mai jos */ }
  try { await page.locator(`.lx-sort-actions button.${cls}`).first().click({ timeout: 30_000, force: true }); return `.lx-sort-actions .${cls}`; } catch { /* rezerva generică, mai jos */ }
  return clickBtn(names, { timeout: 30_000 });
};
const scen = { 'prima-privire': 'nepornit', serii: 'nepornit', curatenie: 'nepornit' };
const sizes = {};
// Fiecare scenariu rulează învelit: o cădere (pagină moartă, clic imposibil)
// se consemnează ca verdict al scenariului, sesiunea se reînvie și turul
// merge la scenariul următor. La rularea #1321 pagina a murit în prima
// privire, iar reîncercarea neprotejată a clicului de zi din „serii”
// (rândul cu daycard.click din catch) a omorât tot procesul — curățenia
// n-a mai pornit deloc.
const runScenario = async (key, file, fn) => {
  try { await fn(); }
  catch (e) {
    const msg = e.message.split('\n')[0];
    warn(`scenariul ${key} a căzut: ${msg}`);
    if (scen[key] === 'nepornit') scen[key] = `eșuat (${msg.slice(0, 90)})`;
    await recStop(file).catch(() => {});
    await reconnect().catch(err => warn(`reconectare după cădere: ${err.message.split('\n')[0]}`));
    await dismiss().catch(() => {});
    await completeFirstRun().catch(() => {});
    lang = await detectLang().catch(() => lang);
    labels = L[lang];
  }
};
// ── Navigare verificată (reparația derivei din rularea #1323) ──────────────
// La #1323 navigarea oarbă a picat în trei feluri distincte: prima privire a
// filmat 170 s ecranul de chat „Întreabă-ți galeria” fără să intre vreodată
// în sortare; „serii” a filmat o poză deschisă, nu fluxul seriei; iar
// curățenia n-a găsit fila „Curățenie” deloc (ecranul rămas de la „serii”
// acoperea docul) și a așteptat 300 s cardul pe ecranul greșit. De aici,
// niciun scenariu nu mai pornește „pe încredere”:
//   goHome() — aduce aplicația pe un ecran principal cu docul VIZIBIL
//     (înapoi din ecranele pe tot ecranul, la nevoie relansare), verifică
//     prezența butoanelor docului și jurnalizează textul ecranului;
//   navTo() — apasă fila, apoi VERIFICĂ marcajul ecranului țintă; la eșec,
//     o dată de la capăt prin goHome, apoi scenariul pică cu ecranul în jurnal.
// Niciun clic nu mai e orb: fiecare pas de navigare își confirmă aterizarea.
const navButtonsPresent = async () => {
  const names = [...labels.navToday, ...labels.navGallery, ...labels.navAssistant, ...labels.navClean, ...labels.navCreate];
  let found = 0;
  for (const n of names) {
    if ((await page.getByRole('button', { name: n, exact: true }).count().catch(() => 0)) > 0) found++;
  }
  return found;
};
const screenTag = async () => (await pageText()).replace(/\s+/g, ' ').slice(0, 160);
const goHome = async () => {
  // Ecranele pe tot ecranul (chat-ul asistentului, o poză deschisă, o foaie)
  // acoperă docul: întâi Înapoi, de cel mult două ori; dacă docul tot nu se
  // vede, relansarea aduce aplicația pe ecranul principal.
  for (let i = 0; i < 2 && (await navButtonsPresent()) < 4; i++) {
    await device.shell('input keyevent 4').catch(() => {});
    await sleep(1800);
  }
  if ((await navButtonsPresent()) < 4) {
    warn('docul de navigare nu e vizibil; relansez aplicația spre ecranul de acasă');
    await reconnect().catch(e => warn(`relansare: ${e.message.split('\n')[0]}`));
    await dismiss().catch(() => {});
    await completeFirstRun().catch(() => {});
    lang = await detectLang().catch(() => lang);
    labels = L[lang];
  }
  await nav(labels.navToday).catch(() => {});
  await sleep(1500);
  const ok = (await navButtonsPresent()) >= 4;
  say(`ecran de acasă: doc vizibil=${ok}, ecran: „${await screenTag()}”`);
  return ok;
};
const navTo = async (names, verify, label) => {
  for (let attempt = 0; attempt < 2; attempt++) {
    await nav(names).catch(e => { if (attempt) throw e; });
    await sleep(1200);
    if (await verify().catch(() => false)) { say(`navigare ${label}: ecran confirmat`); return true; }
    warn(`navigare ${label}: marcajul lipsește (încercarea ${attempt + 1}); ecran: „${await screenTag()}”`);
    if (attempt === 0) await goHome();
  }
  throw new Error(`navigare ${label}: ecranul țintă nu s-a confirmat; ecran: „${await screenTag()}”`);
};

// ── 2c. Scenariul A: „Curățenie” — PRIMUL, pe starea proaspăt verificată ────
// Cardul de raport (WeeklyClean, [data-clean-report]) e pe ecranul Curățenie:
// titlul spune câte poze pleacă și cât se eliberează („Eliberezi {size}”),
// butonul primar e „Mută {count} în coș” (lx.weekly.go / lx.daily.go).
// Confirmarea trece prin dialogul NATIV Android (MediaStore), apăsat după
// etichetă prin uiautomator; rezultatul rămâne în card: „…e curată: {count}
// poze în coșul galeriei” + „Ai eliberat {size}” (lx.*.done + lx.weekly.freed).
//
// DE CE AU RATAT rulările #1315–#1319 (dovedit din cod și din jurnale, nu din
// cadre): raportul (weeklyReport.ts:26) își construiește lista DOAR din poze
// cu `mediaUri` — filtrul taie ambele drumuri (respinse și cadre în plus)
// înainte de orice altă verificare. Trei cauze, în lanț:
// (1) pozele intrate prin „Trimite către Cherrypic” nu au niciodată mediaUri:
//     DevicePlugin.kt le copiază în cache ca share-<milisecunde>-<i>.jpg și
//     întoarce doar calea; takeSharedFiles (core/device.ts) face File-uri
//     simple; modernPhone.ts cheamă runImport(files) FĂRĂ mediaUris, iar
//     importPipeline.ts pune mediaUri pe înregistrare doar dacă l-a primit;
// (2) lanțul vechi de primii pași apăsa la pasul 2 „Mai târziu” — skip() din
//     FirstRun.tsx, adică stopGalleryReader() cu flag persistent: cititorul
//     de galerie nu rula NICIODATĂ în tur, deci nimic nu intra cu mediaUri
//     (reparat la secțiunea 2: se apasă „Analizează galeria”);
// (3) butonul de rezervă din Galerie → Zile („Adaugă și sortează toată
//     galeria”, cardul .lx-coverage din DaysScreen.tsx) nu exista pe ecran
//     în starea aceea (#1319: „NICIUN buton găsit”) — nu ne mai bazăm pe el.
//
// STRATEGIA: dublurile mari sunt în MediaStore dinainte de pornirea
// aplicației (secțiunea 1b), iar prima citire — pornită din onboarding, ca la
// un utilizator real — le-a importat cu mediaUri; verificarea de la
// secțiunea 2b a consemnat câte au intrat. Restul porților trec de la sine:
// dHash identic (distanță 0 ≤ 10 în trustGuard.ts) și același număr de fețe
// trec safeSeriesExtra. Din rularea #1321, copiile sunt DATATE IERI în EXIF
// (secțiunea 1b): ziua lor nu e „azi”, deci seria lor nu deschide sortarea
// zilei, iar cardul care le ia e cel al SĂPTĂMÂNII (prag 3 poze în
// WeeklyClean.tsx; cleanReports din weeklyReport.ts ia săptămâna întreagă
// când ziua nu are nimic al ei). Rezultatul filmat e același: „Săptămâna e
// curată: {count} poze în coșul galeriei” + „Ai eliberat {size}”
// (lx.weekly.done / lx.weekly.freed, ro.ts).
//
// DE CE CURĂȚENIA RULEAZĂ PRIMA (rularea #1323, diagnostic din cod):
// verificarea de la 08:56 spunea 8/8 dubluri cu mediaUri; reverificarea de
// dinaintea curățeniei, la 09:11, spunea 0/8 — înregistrările dispăruseră
// între timp. Mecanismul capabil, dovedit în cod: sincronizarea ștergerilor
// din galerie — watchGalleryDeletions() pornit la modernPhone.ts:130 rulează
// syncGalleryDeletions() (lumin/gallerySync.ts) la pornire și la FIECARE
// revenire a aplicației în prim-plan (focus/visibilitychange, prag de 20 s);
// funcția ia toate pozele cu mediaUri, întreabă pluginul nativ care lipsesc
// din MediaStore (MediaLibraryPlugin.kt, missingPhotos: verificare după
// _ID) și le ȘTERGE din baza aplicației prin forgetGonePhotos
// (state/store.ts). Plasa ei de siguranță oprește ștergerea doar dacă
// lipsesc mai mult de max(20, 50%) dintre înregistrările cu mediaUri — cu
// exact 8 înregistrări cu mediaUri în bibliotecă, pierderea tuturor celor 8
// NU o declanșează (8 < 20). Între verificare și curățenie, turul vechi
// aducea aplicația în prim-plan de zeci de ori (36 de intenții SEND +
// reconectări), fiecare o ocazie de sincronizare, în aceeași fereastră cu
// rescanarea scan_volume a dosarului cu dubluri: o singură trecere cu o
// listare MediaStore tranzitoriu incompletă uită toate cele 8 înregistrări,
// definitiv. Suspecții eliminați cu dovezi: deduplicarea la import
// (core/alreadyImported.ts) doar SARE fișiere, nu șterge nimic, iar cheia ei
// nume+mărime nu potrivește niciodată o copie SEND (share-*, ~46 KB) cu o
// dublură (dup-*, ~19,5 MB); id-urile de import sunt crypto.randomUUID()
// (importPipeline.ts), deci nicio suprascriere; gruparea scrie înregistrările
// cu {...rec} (bulkPut), păstrând mediaUri. Neutralizarea e structurală, nu
// depinde de care trecere a lovit: curățenia rulează IMEDIAT după
// verificarea 2b, pe exact starea verificată — niciun SEND, nicio
// reconectare, nicio rescanare între verificare și filmare — iar poza de
// referință nr. 1 (baza dublurilor) e exclusă din setul SEND de la
// secțiunea 3, ca niciun import ulterior să nu mai aducă aceeași imagine
// pe altă cale.
await runScenario('curatenie', 'curatenie.mp4', async () => {
await ensureAlive();
{
  const st = await libraryState();
  say(`înainte de curățenie: ${stateLine(st)}`);
  if (!st || st.dupsWithUri < N_DUP) warn('dublurile mari NU sunt în bibliotecă cu mediaUri — raportul de curățenie nu le vede; dacă cardul lipsește, ăsta e motivul');
}
await goHome();
say(`scenariul curatenie pornește pe ecranul: „${await screenTag()}”`);
await navTo(labels.navClean, async () =>
  labels.cleanRe.test(await pageText())
  || (await page.locator('.rc-tile').count().catch(() => 0)) > 0
  || (await page.locator('[data-clean-report]').count().catch(() => 0)) > 0, 'Curățenie');
await sleep(1500);
{
  // Cardurile apar abia după ce cititorul importă copiile din MediaStore
  // (cu mediaUri), le analizează și le grupează: le așteptăm ACTIV până la
  // ~300 s și jurnalizăm la fiecare ~30 s placa mare a ecranului, ca o nouă
  // ratare să arate unde s-a oprit lanțul (citire în curs / cifre / card).
  // Dublurile sunt datate IERI: cardul lor e cel al SĂPTĂMÂNII
  // ([data-clean-report="weekly"]); cardul zilei poate exista în paralel, cu
  // alte poze ale zilei. Le citim pe toate și filmăm cardul cu eliberarea
  // cea mai mare — al dublurilor (~136 MB), nu primul din pagină.
  const cards = page.locator('[data-clean-report]');
  let hasCard = false;
  for (let waited = 0; waited < 300_000 && !hasCard; waited += 5000) {
    hasCard = (await cards.count().catch(() => 0)) > 0;
    if (!hasCard && waited > 0 && waited % 30_000 === 0) {
      const tile = page.locator('.rc-tile').first();
      const tileText = (await tile.count().catch(() => 0)) ? await tile.innerText({ timeout: 4000 }).catch(() => '') : '';
      say(`aștept cardul (${waited / 1000}s): placa mare = „${tileText.replace(/\s+/g, ' ').slice(0, 120)}”`);
    }
    if (!hasCard) await sleep(5000);
  }
  say(`card de curățenie prezent: ${hasCard}`);
  let card = cards.first();
  if (hasCard) {
    const sizeOf = text => {
      const m = text.replace(/\s+/g, ' ').match(/Eliberezi\s+([\d]+(?:[.,]\d+)?)\s*(KB|MB|GB)/i);
      if (!m) return 0;
      const v = parseFloat(m[1].replace(',', '.'));
      return m[2].toUpperCase() === 'GB' ? v * 1024 : m[2].toUpperCase() === 'KB' ? v / 1024 : v;
    };
    let best = -1;
    const nCards = await cards.count().catch(() => 0);
    for (let i = 0; i < nCards; i++) {
      const c = cards.nth(i);
      const kind = await c.getAttribute('data-clean-report').catch(() => '?');
      const text = await c.innerText({ timeout: 5000 }).catch(() => '');
      say(`card de curățenie [${kind}]: ${text.replace(/\s+/g, ' ').slice(0, 160)}`);
      const sz = sizeOf(text);
      if (sz > best) { best = sz; card = c; }
    }
    say(`cardul filmat: cel cu eliberarea de ~${best} MB`);
    await card.scrollIntoViewIfNeeded({ timeout: 10_000 }).catch(() => {});
  }
  await sleep(1500);
  await recStart('curatenie.mp4');
  await sleep(1200);
  await readPause(); // cardul se citește: câte poze, cât spațiu
  await shot('curatenie-card');
  let outcome = false;
  if (hasCard) {
    const goBtn = card.getByRole('button', { name: labels.trashRe });
    await preTap();
    const hit = (await goBtn.count().catch(() => 0))
      ? await goBtn.first().click({ timeout: 20_000, force: true }).then(() => 'Mută în coș').catch(() => null)
      : await clickBtnRe(labels.trashRe, { timeout: 20_000 });
    say(`butonul de curățenie: ${hit || 'NEGĂSIT'}`);
    if (hit) {
      const native = await tapNativeConfirm(25_000);
      say(`confirmarea nativă: ${native || 'niciun dialog găsit'}`);
      outcome = await waitText(labels.freedRe, 60_000);
      if (!outcome) {
        // Poarta Pro peste curățenia mare ar fi deschis foaia de abonare în
        // WebView, nu dialogul nativ: o închidem și consemnăm, fără rezultat.
        await dismiss();
        outcome = await waitText(labels.freedRe, 6_000);
      }
    }
  } else {
    // Rezervă filmată: cardul de criterii („poze în plus, aproape la fel”),
    // deschis și ținut pe ecran — fără rezultat de spațiu, o spunem clar.
    await smoothWheel(400).catch(() => {});
    await holdResult();
  }
  if (outcome) await holdResult();
  await shot('curatenie-rezultat');
  scen.curatenie = outcome ? 'ok (rezultatul „Ai eliberat” e pe ecran)' : 'fără rezultat vizibil de spațiu eliberat';
}
sizes['curatenie.mp4'] = await recStop('curatenie.mp4');
say(`scenariul curatenie: ${scen.curatenie}`);
});

// ── 3. Aceleași poze de test ca în turul de smoke: referința din docs/design ─
// (galerie populată + serii), importate prin „Trimite către Cherrypic”, ca acolo.
try {
  const adbRun = (...args) => new Promise(res => { const p = spawn('adb', args, { stdio: 'ignore' }); p.on('close', () => res()); p.on('error', () => res()); });
  const importCount = async () => (await device.shell('logcat -d').catch(() => Buffer.from(''))).toString().split('Cherrypic: shared import done').length - 1;
  const src = readFileSync('docs/design/referinta/photos.js', 'utf8');
  const uris = JSON.parse(src.replace(/^const P=/, '').replace(/;\s*$/, ''));
  const tmp = '/tmp/ref-photos'; mkdirSync(tmp, { recursive: true });
  uris.forEach((d, i) => writeFileSync(`${tmp}/ref-${String(i + 1).padStart(2, '0')}.jpg`, Buffer.from(d.split(',')[1], 'base64')));
  await device.shell('mkdir -p /sdcard/Pictures/smoke');
  for (let i = 1; i <= uris.length; i++) await adbRun('push', `${tmp}/ref-${String(i).padStart(2, '0')}.jpg`, '/sdcard/Pictures/smoke/');
  await device.shell('content call --method scan_volume --uri content://media --arg external_primary').catch(() => {});
  await sleep(4000);
  const q = (await device.shell('content query --uri content://media/external/images/media --projection _id:_display_name').catch(() => Buffer.from(''))).toString();
  const found = [...q.matchAll(/_id=(\d+)[^\n]*_display_name=(ref-\d+\.jpg)/g)].map(m => ({ id: m[1], name: m[2] }));
  // Poza de referință nr. 1 (ref-01.jpg = uris[0]) e BAZA dublurilor mari:
  // nu o importăm prin SEND. Înregistrările cititorului pentru dubluri sunt
  // singurele ale acestei imagini în bibliotecă, deci niciun import ulterior
  // nu mai poate aduce aceeași imagine pe calea fără mediaUri (neutralizarea
  // structurală de la secțiunea 2c). Seriile filmate nu o pierd: seria
  // dublurilor a fost deja consumată de curățenie, iar seriile de referință
  // rămân din celelalte 35 de poze.
  const ids = found.filter(f => f.name !== 'ref-01.jpg').map(f => f.id);
  say(`poze de referință în MediaStore: ${found.length}, importate prin SEND: ${ids.length} (ref-01.jpg, baza dublurilor, e sărită intenționat)`);
  let base = await importCount();
  for (const id of ids) {
    await device.shell(`am start -a android.intent.action.SEND -t image/jpeg --eu android.intent.extra.STREAM "content://media/external/images/media/${id}" -n ${PKG}/.MainActivity`).catch(() => {});
    for (let i = 0; i < 12 && (await importCount()) <= base; i++) await sleep(5000);
    base = await importCount();
  }
  await sleep(30000);
  await dismiss();
  await reconnect();
  const responsive = async () => {
    try { return await Promise.race([page.evaluate(() => document.readyState), sleep(6000).then(() => null)]) !== null; }
    catch { return false; }
  };
  let ok = 0;
  for (let i = 0; i < 30 && ok < 2; i++) { ok = (await responsive()) ? ok + 1 : 0; if (ok < 2) await sleep(8000); }
  say(`pagina răspunde după import (serii + analiză în fundal): ${ok >= 2}`);
  // Plasă de siguranță: dacă primii pași au reapărut între timp (sau n-au fost
  // parcurși înainte de import), îi încheiem acum — fără ei, filmarea ar bate
  // în modalul de bun-venit, ca la rularea #1300.
  await completeFirstRun();
  lang = await detectLang();
  labels = L[lang];
  say(`limba reconfirmată înainte de filmare: ${lang}`);
} catch (e) { warn(`import referință: ${e.message.split('\n')[0]}`); }

// ── 4. Scenariile filmate după import: prima privire, apoi serii ───────────
// (Curățenia a rulat deja, la secțiunea 2c — vezi acolo de ce ordinea e
// parte din corectitudine. Ajutoarele de înregistrare și navigarea
// verificată sunt definite înaintea secțiunii 2c.)

// ── Scenariul C: „Prima privire / Un minut azi” ─────────────────────────────
// Pregătirea (navigarea verificată la Azi + intrarea în sortare) se face
// ÎNAINTE de înregistrare și e CONFIRMATĂ, nu presupusă: la rularea #1323
// scenariul a filmat 170 s ecranul de chat al asistentului, fără să intre
// vreodată în sortare, iar toate cele 6 decizii au raportat „niciun buton
// găsit”. Acum intrarea se dovedește în afara camerei (butoanele
// .lx-sort-actions există și ecranul NU e chat-ul), cu o reîncercare de la
// ecranul de acasă; filmarea pornește în sortare, pe decizii reale.
await runScenario('prima-privire', 'prima-privire.mp4', async () => {
await goHome();
await navTo(labels.navToday, async () => labels.homeRe.test(await pageText()), 'Azi');
say(`scenariul prima-privire pornește pe ecranul: „${await screenTag()}”`);
await smoothWheel(600).catch(() => {});
await sleep(1200);
let entered = false;
for (let attempt = 0; attempt < 2 && !entered; attempt++) {
  const hit = await clickBtn(labels.decide, { timeout: 20_000, first: true })
    || await clickBtnRe(labels.startRe)
    || await clickText(labels.decide);
  say(`intrarea în sortare: ${hit || 'NEGĂSITĂ'}`);
  if (hit) {
    await sleep(1800);
    const onChat = labels.chatRe.test(await pageText());
    entered = !onChat && (await page.locator('.lx-sort-actions').count().catch(() => 0)) > 0;
    if (!entered && !onChat) {
      // Singurul ecran de sortare fără butoane, prin construcție: oferta de
      // reluare a unui lot neterminat — o trecem și reverificăm.
      const fresh = await clickBtn(labels.resumeNew, { timeout: 5000 }).catch(() => null);
      if (fresh) {
        say(`sortarea arăta oferta de reluare; am apăsat „${fresh}”`);
        await sleep(1500);
        entered = (await page.locator('.lx-sort-actions').count().catch(() => 0)) > 0;
      }
    }
    if (!entered) warn(`după „${hit}” nu văd butoanele de sortare${onChat ? ' (ecranul e chat-ul asistentului)' : ''}; ecran: „${await screenTag()}”`);
  }
  if (!entered && attempt === 0) {
    await goHome();
    await navTo(labels.navToday, async () => labels.homeRe.test(await pageText()), 'Azi');
  }
}
if (!entered) throw new Error('intrarea în sortare nu s-a confirmat (niciun .lx-sort-actions vizibil)');
await recStart('prima-privire.mp4');
await sleep(1200); // ecran stabil la început de segment
const decisions = ['keep', 'keep', 'reject', 'keep', 'aside', 'keep'];
let decided = 0;
let failures = 0;
for (const d of decisions) {
  await readPause(); // omul se uită la poză înainte să decidă
  const hit = await decideOnce(d);
  if (hit) { decided++; say(`decizie ${decided}: ${d} (buton „${hit}”)`); }
  else {
    failures++;
    warn(`decizie ${d}: niciun buton găsit`);
    if (failures === 1) {
      // Singurul ecran de sortare fără butoane de decizie, prin construcție,
      // e oferta de reluare a unui lot neterminat (SwipeSort: „if (offer)”):
      // dacă e ea, începem lotul de la capăt și continuăm deciziile.
      const fresh = await clickBtn(labels.resumeNew, { timeout: 5000 }).catch(() => null);
      if (fresh) say(`sortarea arăta oferta de reluare; am apăsat „${fresh}” și continui`);
    }
    if (failures === 2) {
      // Dovada pentru diagnostic, dacă blocajul nu e oferta: ce arată ecranul.
      say(`pagina la blocaj: „${(await pageText()).replace(/\s+/g, ' ').slice(0, 220)}”`);
      await shot('prima-privire-blocat');
    }
  }
  await dwell(600, 900); // trecerea la poza următoare
  if (decided === 3) await shot('prima-privire-mijloc');
}
await shot('prima-privire-final-lot');
await device.shell('input keyevent 4').catch(() => {}); await sleep(2000);
await holdResult(); // ecranul Azi, cu progresul zilei, rămâne citibil
await shot('prima-privire-rezultat');
sizes['prima-privire.mp4'] = await recStop('prima-privire.mp4');
scen['prima-privire'] = decided >= 4 ? `ok (${decided}/${decisions.length} decizii)` : `parțial (${decided}/${decisions.length} decizii)`;
say(`scenariul prima-privire: ${scen['prima-privire']}`);
});

// ── Scenariul B: „Serii” — cadrul bun dintr-o serie ──────────────────────────
// Pregătire pe nevăzute: Galerie → fila „Zile” → prima carte de zi. Pe cameră:
// deschiderea seriei (button.lx-series, aria-label lx.day.seriesOne „Serie de
// {count}”), privirea cadrelor și alegerea celui păstrat.
await runScenario('serii', 'serii.mp4', async () => {
await ensureAlive();
await goHome();
await navTo(labels.navGallery, async () =>
  (await page.locator('.lx-seg').count().catch(() => 0)) > 0
  || (await page.locator('button.lx-daycard').count().catch(() => 0)) > 0, 'Galerie');
say(`scenariul serii pornește pe ecranul: „${await screenTag()}”`);
{
  const tab = page.locator('.lx-seg').getByRole('tab', { name: labels.viewDays[0], exact: true });
  if (await tab.count().catch(() => 0)) { await tab.first().click({ timeout: 10_000, force: true }).catch(() => {}); await sleep(1800); }
  // Pregătire verificată (rularea #1323 a filmat o poză deschisă și a
  // consemnat „nicio serie găsită”): încercăm până la 3 cărți de zi și
  // pornim înregistrarea DOAR pe o zi în care butonul de serie există deja
  // pe ecran — întâi la deschidere, apoi și după o derulare în interiorul
  // zilei. Dacă nicio zi n-are serie, scenariul pică aici, cu ecranul în
  // jurnal, nu după 15 s de filmare inutilă.
  const seriesPresent = async () =>
    (await page.locator('button.lx-series').count().catch(() => 0)) > 0
    || (await page.getByRole('button', { name: labels.seriesRe }).count().catch(() => 0)) > 0;
  let dayReady = false;
  const nDays = Math.min(3, await page.locator('button.lx-daycard').count().catch(() => 0));
  for (let d = 0; d < nDays && !dayReady; d++) {
    const daycard = page.locator('button.lx-daycard').nth(d);
    try { await daycard.click({ timeout: 30_000, force: true }); }
    catch { await sleep(5000); await daycard.click({ timeout: 30_000, force: true }).catch(() => {}); }
    await sleep(2500);
    dayReady = await seriesPresent();
    if (!dayReady) { await smoothWheel(500).catch(() => {}); await sleep(1200); dayReady = await seriesPresent(); }
    say(`cartea de zi ${d + 1}: buton de serie prezent = ${dayReady}`);
    if (!dayReady && d < nDays - 1) { await device.shell('input keyevent 4').catch(() => {}); await sleep(2000); }
  }
  if (!dayReady) throw new Error(`nicio serie găsită în ${nDays} cărți de zi; ecran: „${await screenTag()}”`);
}
await recStart('serii.mp4');
await sleep(1200);
let seriesOpened = false;
{
  const series = page.locator('button.lx-series').first();
  if (await series.count().catch(() => 0)) {
    await preTap();
    await series.click({ timeout: 15_000, force: true });
    seriesOpened = true;
  } else {
    const byName = page.getByRole('button', { name: labels.seriesRe });
    if (await byName.count().catch(() => 0)) { await preTap(); await byName.first().click({ timeout: 15_000, force: true }); seriesOpened = true; }
  }
  say(`seria deschisă: ${seriesOpened}`);
  await sleep(2200);
  await shot('serii-deschisa');
  // Confirmarea că alegerea cadrului are pe ce apăsa (grupul „Păstrez asta”
  // sau butoanele de decizie) — consemnată, ca o ratare să arate ecranul,
  // nu doar verdictul.
  const pickUi = (await page.getByRole('button', { name: labels.pickGo[0], exact: true }).count().catch(() => 0)) > 0
    || (await page.locator('.lx-sort-actions').count().catch(() => 0)) > 0;
  say(`interfața de alegere a cadrului prezentă: ${pickUi}${pickUi ? '' : `; ecran: „${await screenTag()}”`}`);
  await smoothWheel(500).catch(() => {}); // privirea alunecă peste cadre
  await readPause();
  // Alegerea cadrului bun, pe scara de rezerve: (1) grupul „Alege din N” cu
  // butonul „Păstrez asta” (lx.sort.pickGo); (2) vizualizatorul cu butoanele
  // de decizie — „Păstrez” pe cadrul ales; (3) atingerea unui cadru, apoi (2).
  let picked = null;
  const pickGo = page.getByRole('button', { name: labels.pickGo[0], exact: true });
  if (await pickGo.count().catch(() => 0)) {
    const thumbs = page.locator('.lx-sort-pick img, .lx-pick img, [class*=pick] img');
    if ((await thumbs.count().catch(() => 0)) > 1) { await preTap(); await thumbs.nth(1).click({ timeout: 10_000, force: true }).catch(() => {}); await sleep(1200); }
    await preTap();
    picked = await clickBtn(labels.pickGo, { timeout: 15_000 });
  }
  if (!picked) {
    const keepHit = await decideOnce('keep').catch(() => null);
    if (keepHit) picked = keepHit;
  }
  if (!picked) {
    const frame = page.locator('.lx-wall-wrap img, main img').first();
    if (await frame.count().catch(() => 0)) {
      await preTap();
      await frame.click({ timeout: 10_000, force: true }).catch(() => {});
      await sleep(2000);
      picked = await decideOnce('keep').catch(() => null);
    }
  }
  say(`cadrul ales din serie: ${picked || 'NIMIC apăsat'}`);
  await holdResult(); // starea de după alegere rămâne pe ecran
  await shot('serii-rezultat');
  scen.serii = seriesOpened ? (picked ? 'ok' : 'parțial (seria s-a deschis, alegerea nu e confirmată)') : 'eșuat (nicio serie găsită)';
}
sizes['serii.mp4'] = await recStop('serii.mp4');
await device.shell('input keyevent 4').catch(() => {}); await sleep(2000);
say(`scenariul serii: ${scen.serii}`);
});

writeFileSync(`${OUT}/scenarii.txt`,
  `prima-privire: ${scen['prima-privire']}\nserii: ${scen.serii}\ncuratenie: ${scen.curatenie}\n`);


// ── 5. Verdict ca în turul de smoke: căderi/înghețuri = eșec, restul = material ─
const log = await device.shell('logcat -d').catch(() => Buffer.from('(emulatorul nu mai răspunde)'));
writeFileSync(`${OUT}/logcat.txt`, log);
const txt = log.toString();
const pid = (await device.shell(`pidof ${PKG}`).catch(() => Buffer.from('?'))).toString().trim();
let fail = false;
if (pid && /FATAL EXCEPTION[\s\S]{0,3000}com\.luminculler\.app/.test(txt)) { console.log('::error::Aplicația a căzut în turul de promovare'); fail = true; }
if (txt.includes(`ANR in ${PKG}`)) { console.log('::error::Aplicația a înghețat (ANR) în turul de promovare'); fail = true; }
console.log(`── Erori din pagină în promo (${errors.length}) ──`);
for (const e of [...new Set(errors)].slice(0, 20)) console.log(e);
console.log(`Promo gata: limba=${lang}, scenarii: prima-privire=${scen['prima-privire']}, serii=${scen.serii}, curatenie=${scen.curatenie}`);
for (const [name, size] of Object.entries(sizes)) console.log(`Promo: ${name} = ${size} octeți`);
// ── 6. Părțile video pe ramura ci-promo-video ───────────────────────────────
// Artefactele rulării nu pot fi descărcate prin conector, dar fișierele de pe
// ramuri da (așa se citesc și capturile ci-ecrane). Tăiem fiecare mp4 în bucăți
// de cel mult 750 KB și le punem, cu un manifest, într-un director temporar
// (NU în smoke-out, ca artefactele să rămână neschimbate), apoi le împingem
// proaspăt (force) pe o ramură separată, ca materialul să poată fi reasamblat
// în afara CI-ului. Publicarea NU are voie să schimbe verdictul sau ieșirea
// turului: orice eșec se consemnează într-o linie și se merge mai departe.
await (async () => {
  const run = (cmd, args, cwd) => new Promise(res => {
    const p = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', () => {});
    p.on('close', code => res({ code: code ?? -1, out }));
    p.on('error', () => res({ code: -1, out }));
  });
  try {
    const stage = `/tmp/promo-video-parts-${process.pid}`;
    await run('rm', ['-rf', stage]);
    mkdirSync(stage, { recursive: true });
    const files = [];
    let totalParts = 0;
    for (const name of ['prima-privire.mp4', 'serii.mp4', 'curatenie.mp4']) {
      let size = 0;
      try { size = statSync(`${OUT}/${name}`).size; } catch { /* lipsă: se sare */ }
      if (!size) continue;
      const sp = await run('split', ['-b', '750k', '-d', '-a', '3', `${OUT}/${name}`, `${stage}/${name}.part-`]);
      if (sp.code !== 0) throw new Error(`taierea lui ${name} a esuat`);
      const parts = [];
      for (let i = 0; ; i++) {
        const part = `${name}.part-${String(i).padStart(3, '0')}`;
        try { statSync(`${stage}/${part}`); } catch { break; }
        parts.push(part);
      }
      if (!parts.length) throw new Error(`taierea lui ${name} nu a produs parti`);
      files.push({ name, size, parts });
      totalParts += parts.length;
    }
    if (!files.length) throw new Error('niciun fisier video de publicat');
    writeFileSync(`${stage}/manifest.json`, JSON.stringify({ files }, null, 2));
    // Autentificarea push-ului: antetul lăsat de checkout în configurația git a
    // spațiului de lucru (nu se tipărește niciodată), cu rezerva adresei origin.
    const repoRoot = process.cwd();
    for (const [label, args] of [
      ['init', ['init', '-q', '-b', 'ci-promo-video']],
      ['config nume', ['config', 'user.name', 'github-actions[bot]']],
      ['config email', ['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com']],
      ['add', ['add', '.']],
      ['commit', ['commit', '-qm', 'Parti video promo (tur filmat)']],
    ]) {
      const r = await run('git', args, stage);
      if (r.code !== 0) throw new Error(`git ${label} a esuat (cod ${r.code})`);
    }
    const hdr = await run('git', ['config', '--get', 'http.https://github.com/.extraheader'], repoRoot);
    const header = hdr.code === 0 ? hdr.out.trim() : '';
    let pushed;
    if (header) {
      pushed = await run('git', ['-c', `http.extraheader=${header}`, 'push', '--force', 'https://github.com/Balty1991/Lumin-Culler.git', 'ci-promo-video'], stage);
    } else {
      const origin = (await run('git', ['config', '--get', 'remote.origin.url'], repoRoot)).out.trim();
      if (!origin) throw new Error('lipseste adresa origin si antetul de autentificare');
      pushed = await run('git', ['push', '--force', origin, 'ci-promo-video'], stage);
    }
    if (pushed.code !== 0) throw new Error(`git push a esuat (cod ${pushed.code})`);
    say(`parti video publicate pe ci-promo-video: ${totalParts} fisiere`);
  } catch (e) {
    say(`partile video NU au putut fi publicate: ${String(e.message || e).split('\n')[0].slice(0, 120)}`);
  }
})();
live.kill();
await device.close().catch(() => {});
process.exit(fail ? 1 : 0);
