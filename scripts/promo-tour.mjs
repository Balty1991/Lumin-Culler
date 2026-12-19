// Turul de PROMOVARE v2 (pentru material video TikTok), separat de turul de smoke:
// același emulator și aceleași poze de test, dar filmat ca utilizare reală, în
// ritm uman, în TREI scenarii scurte, fiecare construit în jurul UNUI rezultat
// vizibil, ținut pe ecran destul cât să se citească:
//   C „prima-privire.mp4” — „Un minut azi”: intri în sortarea zilei, iei decizii
//       reale (Păstrez / Nu păstrez / Revin mâine) cu pauze de citire între ele;
//   B „serii.mp4” — Galerie → Zile → o serie: alegi cadrul bun din serie;
//   A „curatenie.mp4” — Curățenie: cardul „Curățenia zilei/săptămânii”, apeși
//       „Mută N în coș”, confirmi dialogul Android, iar rezultatul „Ai eliberat
//       {size}” rămâne pe ecran.
// Navigarea și încărcările se fac ÎNAINTE de pornirea înregistrării fiecărui
// scenariu, ca materialul să nu conțină așteptări moarte. Interfața e pusă
// întâi pe română (locala sistemului + repornirea emulatorului; aplicația își
// ia limba din navigator.languages când omul n-a ales una explicit — vezi
// src/i18n/index.ts). Dacă româna nu prinde, turul continuă în engleză și
// spune asta în jurnal și în promo/limba.txt.
// Ieșirea merge în <argv[2]>/promo: cele trei mp4-uri, capturi și jurnale.
import { _android as android } from 'playwright-core';
import { mkdirSync, writeFileSync, readFileSync, openSync, statSync } from 'node:fs';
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
    decide: ['Decide tu'], startRe: /^Începe \(\d+\)/,
    keep: ['Păstrez'], reject: ['Nu păstrez'], aside: ['Revin mâine'],
    viewDays: ['Zile'], seriesRe: /^Serie de \d+/,
    trashRe: /^Mută \d+ în coș/,
    freedRe: /Ai eliberat|Ziua e curată|Săptămâna e curată/,
    sortAllRe: /Adaugă și sortează toată galeria|Sortează tot/,
    pickGo: ['Păstrez asta'],
    dismiss: ['Mai târziu', 'Nu acum', 'Am înțeles'],
    markers: ['Azi', 'Curățenie', 'Creații', 'Galerie', 'Începe', 'Setări'],
  },
  en: {
    navToday: ['Today'], navGallery: ['Gallery'], navClean: ['Cleanup'], navCreate: ['Create'],
    decide: ['You decide'], startRe: /^Start \(\d+\)/,
    keep: ['Keep'], reject: ["Don't keep"], aside: ['Back tomorrow'],
    viewDays: ['Days'], seriesRe: /^Burst of \d+/,
    trashRe: /^Move \d+ to trash/,
    freedRe: /You freed|is clean/,
    sortAllRe: /Add and sort the whole gallery|Sort all/,
    pickGo: ['Keep this one'],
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
// etichetele reale: fr.start → fr.later (sărit) → fereastra motoarelor.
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
  if (await firstRunOpen()) { await frClickText(['Mai târziu', 'Later']); await sleep(2500); }
  if (await firstRunOpen()) { await frClickText(['Analizează galeria', 'Analyze my gallery']); await sleep(3000); }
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
  const ids = [...q.matchAll(/_id=(\d+)[^\n]*_display_name=ref-\d+\.jpg/g)].map(m => m[1]);
  say(`poze de referință în MediaStore: ${ids.length}`);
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

// ── 4. Înregistrarea: trei scenarii, fiecare pornit pe un ecran deja încărcat ─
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

// ── Scenariul C: „Prima privire / Un minut azi” ─────────────────────────────
// Pregătirea (navigarea la Azi, derularea până la cartea de decizie) se face
// ÎNAINTE de înregistrare; pe cameră rămân doar intrarea în sortare și deciziile.
await nav(labels.navToday).catch(e => warn(`nav Azi: ${e.message.split('\n')[0]}`));
await sleep(1500);
await smoothWheel(600).catch(() => {});
await sleep(1200);
await recStart('prima-privire.mp4');
await sleep(1200); // ecran stabil la început de segment
{
  const hit = await clickBtn(labels.decide, { timeout: 20_000, first: true })
    || await clickBtnRe(labels.startRe)
    || await clickText(labels.decide);
  say(`intrarea în sortare: ${hit || 'NEGĂSITĂ'}`);
  await sleep(1800);
}
const decisions = ['keep', 'keep', 'reject', 'keep', 'aside', 'keep'];
let decided = 0;
for (const d of decisions) {
  await readPause(); // omul se uită la poză înainte să decidă
  const hit = await decideOnce(d);
  if (hit) { decided++; say(`decizie ${decided}: ${d} (buton „${hit}”)`); } else warn(`decizie ${d}: niciun buton găsit`);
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

// ── Scenariul B: „Serii” — cadrul bun dintr-o serie ──────────────────────────
// Pregătire pe nevăzute: Galerie → fila „Zile” → prima carte de zi. Pe cameră:
// deschiderea seriei (button.lx-series, aria-label lx.day.seriesOne „Serie de
// {count}”), privirea cadrelor și alegerea celui păstrat.
await ensureAlive();
await nav(labels.navGallery).catch(e => warn(`nav Galerie: ${e.message.split('\n')[0]}`));
{
  const tab = page.locator('.lx-seg').getByRole('tab', { name: labels.viewDays[0], exact: true });
  if (await tab.count().catch(() => 0)) { await tab.first().click({ timeout: 10_000, force: true }).catch(() => {}); await sleep(1800); }
  const daycard = page.locator('button.lx-daycard').first();
  try { await daycard.click({ timeout: 30_000, force: true }); }
  catch { await sleep(5000); await daycard.click({ timeout: 30_000, force: true }); }
  await sleep(2500);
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

// ── Scenariul A: „Curățenie” — spațiul eliberat, pe ecran ────────────────────
// Cardul de raport (WeeklyClean, [data-clean-report]) e pe ecranul Curățenie:
// titlul spune câte poze pleacă și cât se eliberează („Eliberezi {size}”),
// butonul primar e „Mută {count} în coș” (lx.weekly.go / lx.daily.go).
// Confirmarea trece prin dialogul NATIV Android (MediaStore), apăsat după
// etichetă prin uiautomator; rezultatul rămâne în card: „…e curată: {count}
// poze în coșul galeriei” + „Ai eliberat {size}” (lx.*.done + lx.weekly.freed).
//
// CAUZA REALĂ a eșecurilor (dovedită din cod, nu din cadre — ipoteza veche cu
// safeSeriesExtra era greșită): raportul NU vede nicio poză fără `mediaUri`.
// weeklyReport.ts:26 își construiește lista doar din poze cu URI-ul nativ
// MediaStore (raportul propune ștergeri reale, deci cere poze ștergibile
// nativ), iar filtrul ăsta taie AMBELE drumuri (respinse și cadre în plus)
// înainte de orice altă verificare. Or, pozele intrate prin „Trimite către
// Cherrypic” nu au niciodată mediaUri: DevicePlugin.kt le copiază în cache ca
// share-<milisecunde>-<i>.jpg și întoarce doar calea; takeSharedFiles
// (core/device.ts) face File-uri simple; importShared (modernPhone.ts) cheamă
// runImport(files) FĂRĂ mediaUris, iar processOne (importPipeline.ts) pune
// mediaUri pe înregistrare doar dacă l-a primit. Deci dublurile importate prin
// SEND erau invizibile pentru raport oricât am fi așteptat — cardul nu avea
// cum să existe. Restul porților treceau: fără EXIF, data copiei = momentul
// importului (azi); dHash identic (distanță 0 ≤ 10 în trustGuard.ts) și
// același număr de fețe trec safeSeriesExtra; cardul zilnic cere o singură
// poză (WeeklyClean.tsx).
//
// REPARAȚIA: dublurile mari de mai jos intră prin SEND ca până acum (acoperă
// calea „Trimite”), dar sunt împinse ȘI în MediaStore, iar după însămânțare
// declanșăm citirea galeriei din butonul real al aplicației („Adaugă și
// sortează toată galeria” din Galerie → Zile; DaysScreen.tsx →
// readWholeGallery). Cititorul (galleryReader.ts) listează MediaStore, vede
// URI-urile ca neimportate (înregistrările SEND se numesc share-…, deci
// deduplicarea nume+dimensiune din alreadyImported.ts nu le oprește) și le
// importă CU mediaUri, cele mai noi întâi — adică tocmai copiile. Abia
// înregistrările astea umplu raportul: ~7 cadre în plus × ~19 MB ≈ 130 MB.
try {
  const adbRun2 = (...args) => new Promise(res => { const p = spawn('adb', args, { stdio: 'ignore' }); p.on('close', () => res()); p.on('error', () => res()); });
  const importCount2 = async () => (await device.shell('logcat -d').catch(() => Buffer.from(''))).toString().split('Cherrypic: shared import done').length - 1;
  const srcD = readFileSync('docs/design/referinta/photos.js', 'utf8');
  const urisD = JSON.parse(srcD.replace(/^const P=/, '').replace(/;\s*$/, ''));
  const baseJpeg = Buffer.from(urisD[0].split(',')[1], 'base64');
  const makeBigCopy = idx => {
    const parts = [baseJpeg.subarray(0, 2)]; // SOI
    for (let s = 0; s < 300; s++) {
      const seg = Buffer.alloc(65_004);
      seg[0] = 0xFF; seg[1] = 0xFE; // COM
      seg.writeUInt16BE(65_002, 2);
      seg.fill(0x61 + (idx % 20), 4);
      if (s === 0) seg.write(`cherrypic-promo-dup-${idx}`, 4, 'ascii');
      parts.push(seg);
    }
    parts.push(baseJpeg.subarray(2));
    return Buffer.concat(parts);
  };
  const tmpD = '/tmp/dup-photos'; mkdirSync(tmpD, { recursive: true });
  const N_DUP = 8;
  for (let i = 1; i <= N_DUP; i++) writeFileSync(`${tmpD}/dup-${String(i).padStart(2, '0')}.jpg`, makeBigCopy(i));
  await device.shell('mkdir -p /sdcard/Pictures/smoke');
  for (let i = 1; i <= N_DUP; i++) await adbRun2('push', `${tmpD}/dup-${String(i).padStart(2, '0')}.jpg`, '/sdcard/Pictures/smoke/');
  await device.shell('content call --method scan_volume --uri content://media --arg external_primary').catch(() => {});
  await sleep(4000);
  const qD = (await device.shell('content query --uri content://media/external/images/media --projection _id:_display_name').catch(() => Buffer.from(''))).toString();
  const idsD = [...qD.matchAll(/_id=(\d+)[^\n]*_display_name=dup-\d+\.jpg/g)].map(m => m[1]);
  say(`dubluri mari în MediaStore: ${idsD.length}/${N_DUP}`);
  let baseD = await importCount2();
  for (const id of idsD) {
    await device.shell(`am start -a android.intent.action.SEND -t image/jpeg --eu android.intent.extra.STREAM "content://media/external/images/media/${id}" -n ${PKG}/.MainActivity`).catch(() => {});
    for (let i = 0; i < 12 && (await importCount2()) <= baseD; i++) await sleep(5000);
    baseD = await importCount2();
  }
  await sleep(20000);
  await dismiss();
  await reconnect();
  await completeFirstRun();
  lang = await detectLang();
  labels = L[lang];
  say(`limba reconfirmată înainte de curățenie: ${lang}`);
} catch (e) { warn(`însămânțarea dublurilor mari: ${e.message.split('\n')[0]}`); }
await ensureAlive();
// Declanșatorul citirii galeriei (vezi explicația de mai sus): Galerie → Zile,
// butonul „Adaugă și sortează toată galeria (N)” de pe cardul de acoperire
// (.lx-coverage, DaysScreen.tsx). Jurnalul spune ce arăta acoperirea înainte
// și ce s-a apăsat, ca rularea să se diagnosticheze dintr-o privire.
try {
  await nav(labels.navGallery).catch(() => {});
  await sleep(1500);
  const tabD = page.locator('.lx-seg').getByRole('tab', { name: labels.viewDays[0], exact: true });
  if (await tabD.count().catch(() => 0)) { await tabD.first().click({ timeout: 10_000, force: true }).catch(() => {}); await sleep(1800); }
  for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -700).catch(() => {}); await sleep(300); }
  const coverage = page.locator('.lx-coverage').first();
  if (await coverage.count().catch(() => 0)) {
    const covText = await coverage.innerText({ timeout: 5000 }).catch(() => '');
    say(`acoperirea galeriei înainte de citire: ${covText.replace(/\s+/g, ' ').slice(0, 160)}`);
  } else say('acoperirea galeriei: cardul .lx-coverage NEGĂSIT pe ecranul Zile');
  let readHit = null;
  const sortBtn = page.getByRole('button', { name: labels.sortAllRe });
  if (await sortBtn.count().catch(() => 0)) {
    await preTap();
    readHit = await sortBtn.first().click({ timeout: 15_000, force: true }).then(() => 'butonul de acoperire').catch(() => null);
  }
  if (!readHit) {
    const item = page.getByRole('menuitem', { name: labels.sortAllRe });
    if (await item.count().catch(() => 0)) { await preTap(); readHit = await item.first().click({ timeout: 10_000, force: true }).then(() => 'meniul ⋯').catch(() => null); }
  }
  say(`citirea galeriei declanșată: ${readHit || 'NICIUN buton găsit (rămâne doar citirea automată)'}`);
  if (readHit) await sleep(5000);
} catch (e) { warn(`declanșarea citirii galeriei: ${e.message.split('\n')[0]}`); }
await nav(labels.navClean).catch(e => warn(`nav Curățenie: ${e.message.split('\n')[0]}`));
await sleep(1500);
{
  // Cardul apare abia după ce cititorul importă copiile din MediaStore (cu
  // mediaUri), le analizează și le grupează: îl așteptăm ACTIV până la ~300 s
  // și jurnalizăm la fiecare ~30 s placa mare a ecranului, ca o nouă ratare să
  // arate unde s-a oprit lanțul (citire în curs / cifre nemișcate / card).
  const card = page.locator('[data-clean-report]').first();
  let hasCard = false;
  for (let waited = 0; waited < 300_000 && !hasCard; waited += 5000) {
    hasCard = (await card.count().catch(() => 0)) > 0;
    if (!hasCard && waited > 0 && waited % 30_000 === 0) {
      const tile = page.locator('.rc-tile').first();
      const tileText = (await tile.count().catch(() => 0)) ? await tile.innerText({ timeout: 4000 }).catch(() => '') : '';
      say(`aștept cardul (${waited / 1000}s): placa mare = „${tileText.replace(/\s+/g, ' ').slice(0, 120)}”`);
    }
    if (!hasCard) await sleep(5000);
  }
  say(`card de curățenie prezent: ${hasCard}`);
  if (hasCard) {
    await card.scrollIntoViewIfNeeded({ timeout: 10_000 }).catch(() => {});
    const cardText = await card.innerText({ timeout: 5000 }).catch(() => '');
    say(`card de curățenie: ${cardText.replace(/\s+/g, ' ').slice(0, 160)}`);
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
