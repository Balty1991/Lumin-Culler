// Turul de PROMOVARE (pentru material video TikTok), separat de turul de smoke:
// același emulator și aceleași poze de test, dar condus în ritm natural, cu
// ecranul înregistrat (adb screenrecord) cât timp parcurge fluxul de prezentare:
// „Azi” → sortarea zilei cu decizii reale → o serie din „Galerie” → „Curățenie” →
// „Creații”. Interfața e pusă întâi pe română (locala sistemului + repornirea
// emulatorului; aplicația își ia limba din navigator.languages când omul n-a
// ales una explicit — vezi src/i18n/index.ts). Dacă româna nu prinde, turul
// continuă în engleză și spune asta în jurnal și în promo/limba.txt.
// Ieșirea merge în <argv[2]>/promo: promo-1.mp4, promo-2.mp4, capturi și jurnale.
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
    dismiss: ['Mai târziu', 'Nu acum', 'Am înțeles'],
    markers: ['Azi', 'Curățenie', 'Creații', 'Galerie', 'Începe', 'Setări'],
  },
  en: {
    navToday: ['Today'], navGallery: ['Gallery'], navClean: ['Cleanup'], navCreate: ['Create'],
    decide: ['You decide'], startRe: /^Start \(\d+\)/,
    keep: ['Keep'], reject: ["Don't keep"], aside: ['Back tomorrow'],
    viewDays: ['Days'], seriesRe: /^Burst of \d+/,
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
// (Varianta anterioară căuta doar în nav.lx-dock cu .first() — altă rețetă
// decât cea dovedită, fără motiv.)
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

// ── 2. Primii pași (FirstRun) + verificarea limbii ──────────────────────────
// CAUZA scorului 0/8 de la rularea #1300: turul nu încheia NICIODATĂ primii
// pași ai aplicației. FirstRun (src/ui/FirstRun.tsx) e un dialog modal pe tot
// ecranul, deschis cât timp welcomeSeen e fals; pasul 0 se trece cu CTA-ul
// fr.start — „Începe" în română, „Start" în engleză (src/i18n/{ro,en}.ts).
// Scriptul apăsa textul englezesc „Start" pe o interfață românească, deci
// rămânea pe loc: modalul prindea apoi toate clicurile la coordonate (inclusiv
// pe docul de jos), iar sortarea automată a zilei — cea care produce cartea
// „Decide tu" de pe Azi — e condiționată de welcomeSeen în LuminApp.tsx, deci
// nu apărea nimic de sortat. Turul de smoke reușește pentru că, în engleză,
// clicurile lui generice pe text („Start", apoi „Later") parcurg din întâmplare
// tot lanțul: fr.start → pasul 2 → fr.later (sărit) → fereastra motoarelor
// (lx.intro.later, în EnginesIntro.tsx). Aici facem același lanț, explicit, în
// ambele limbi, cu etichetele reale.
const frRoot = () => page.locator('.v3-screen.fr');
const firstRunOpen = async () => (await frRoot().count().catch(() => 0)) > 0;
const frClickText = async (names, timeout = 15_000) => {
  for (const name of names) {
    try { await frRoot().getByText(name, { exact: true }).first().click({ timeout, force: true }); return name; } catch { /* următorul nume */ }
  }
  return null;
};
const completeFirstRun = async (waitMs = 0) => {
  // La prima apelare, dialogul poate să nu fie desenat încă (pornirea pe
  // emulator e lentă): îl așteptăm puțin înainte de a declara că nu există.
  for (let waited = 0; !(await firstRunOpen()) && waited < waitMs; waited += 4000) await sleep(4000);
  if (!(await firstRunOpen())) return true;
  // Pasul 0 → pasul 2 (CTA-ul fr.start), apoi „Mai târziu" (fr.later) = sărit
  // peste citirea galeriei: exact ieșirea turului de smoke. Pozele filmate vin
  // oricum prin importurile „Trimite către Cherrypic", nu din citirea galeriei.
  await frClickText(['Începe', 'Start']);
  await sleep(2500);
  if (await firstRunOpen()) { await frClickText(['Mai târziu', 'Later']); await sleep(2500); }
  // Rezervă: CTA-ul pasului 2, „Analizează galeria" (fr.photos.readAll), care
  // închide la fel bun-venitul (pornește citirea în loc s-o sară).
  if (await firstRunOpen()) { await frClickText(['Analizează galeria', 'Analyze my gallery']); await sleep(3000); }
  // Fereastra motoarelor AI (EnginesIntro) apare abia după welcomeSeen:
  // „Mai târziu" (lx.intro.later) o amână, ca în turul de smoke.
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
  // Pagina se reia după importuri (WebView recreat) — reconectare ca în turul de smoke.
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

// ── 4. Înregistrarea ecranului, în două bucăți (limita screenrecord: 180 s) ──
const recStart = async file => {
  await device.shell(`rm -f /sdcard/${file}`).catch(() => {});
  spawn('adb', ['shell', 'screenrecord', '--size', '720x1600', '--bit-rate', '4000000', '--time-limit', '170', `/sdcard/${file}`], { stdio: 'ignore' });
  await sleep(1800);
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

// Bucata 1: „Azi” + sortarea zilei, cu decizii reale.
await nav(labels.navToday).catch(e => warn(`nav Azi: ${e.message.split('\n')[0]}`));
await sleep(2000); await shot('azi');
await recStart('promo-1.mp4');
await sleep(2000); // ecran static la început de segment
await step('incepe', async () => {
  // Intrarea în sortare de pe „Azi” e „Decide tu” (lx.today.check, TodayScreen) —
  // exact intrarea folosită și de turul de smoke. Întâi derulăm puțin (cartea de
  // decizie e sub rândul de povești), apoi, dacă nu există lot de azi, rămâne butonul
  // mare al ritualului de un minut: „Începe (N)” — lx.minute.go + numărul de poze,
  // deci numele are sufix și se caută prin expresie, nu exact. „Începe” simplu nu
  // există ca buton pe acest ecran.
  await page.mouse.wheel(0, 600); await sleep(1500);
  const hit = await clickBtn(labels.decide, { timeout: 30_000, first: true })
    || await clickBtnRe(labels.startRe)
    || await clickText(labels.decide);
  if (!hit) throw new Error('butonul de pornire a sortării nu a fost găsit');
}, 3000);
// Deciziile din sortare (SwipeSort.tsx, .lx-sort-actions): trei butoane rotunde
// doar cu pictogramă — button.drop (aria-label lx.notToday „Nu păstrez”),
// button.later (lx.sort.later „Revin mâine”), button.keep (lx.keep „Păstrez”).
// Turul de smoke apasă „Keep” după NUMELE accesibil, .last(), clic forțat, 30 s:
// facem la fel ca ancoră principală (e același buton, dovedit), iar clasa rămâne
// rezerva independentă de limbă. Timeout 30 s: dialogul se deschide greu sub sarcină.
const decideOnce = async kind => {
  const cls = kind === 'keep' ? 'keep' : kind === 'reject' ? 'drop' : 'later';
  const names = kind === 'keep' ? labels.keep : kind === 'reject' ? labels.reject : labels.aside;
  try { await page.getByRole('button', { name: names[0], exact: true }).last().click({ timeout: 30_000, force: true }); return names[0]; } catch { /* rezerva pe clasă, mai jos */ }
  try { await page.locator(`.lx-sort-actions button.${cls}`).first().click({ timeout: 30_000, force: true }); return `.lx-sort-actions .${cls}`; } catch { /* rezerva generică, mai jos */ }
  return clickBtn(names, { timeout: 30_000 });
};
const decisions = ['keep', 'keep', 'reject', 'keep', 'aside', 'keep', 'reject', 'aside'];
let decided = 0;
for (const d of decisions) {
  const names = d === 'keep' ? labels.keep : d === 'reject' ? labels.reject : labels.aside;
  const hit = await decideOnce(d);
  if (hit) { decided++; say(`decizie ${decided}: ${d} (buton „${hit}”)`); } else warn(`decizie ${d}: niciun buton găsit (${names.join('/')})`);
  await sleep(3000);
  if (decided === 3 || decided === 6) await shot(`sortare-${decided}`);
}
await shot('sortare-final');
await device.shell('input keyevent 4').catch(() => {}); await sleep(2500);
const size1 = await recStop('promo-1.mp4');
say(`sortare: ${decided}/${decisions.length} decizii reușite`);

// Bucata 2: serie din Galerie, Curățenie, Creații.
// Dacă mânerul paginii a murit între bucăți („Target page, context or browser
// has been closed”, văzut la rularea #1300 după pașii grei), o reconectare ca
// după import e singura continuare posibilă; fără ea, fiecare clic aruncă și
// bucata a doua se pierde întreagă.
const pageAlive = async () => {
  try { return await Promise.race([page.evaluate(() => document.readyState), sleep(6000).then(() => null)]) !== null; }
  catch { return false; }
};
if (!(await pageAlive())) {
  warn('pagina nu mai răspunde înainte de bucata a doua; încerc reconectarea');
  await reconnect().catch(e => warn(`reconectare: ${e.message.split('\n')[0]}`));
  await dismiss();
  await completeFirstRun().catch(() => {});
}
await recStart('promo-2.mp4');
await sleep(1500);
await step('galerie', () => nav(labels.navGallery), 2500);
await step('serie-deschisa', async () => {
  // Seria stă în vederea unei zile (DayView din DaysScreen), nu pe peretele implicit:
  // Galerie → fila „Zile” (lx.days.view.days) → prima carte de zi (button.lx-daycard)
  // → primul buton de serie (button.lx-series, aria-label lx.day.seriesOne:
  // „Serie de {count}”). Pe perete nu există niciun text „Serie de N”.
  const tab = page.locator('.lx-seg').getByRole('tab', { name: labels.viewDays[0], exact: true });
  if (await tab.count().catch(() => 0)) { await tab.first().click({ timeout: 10_000, force: true }).catch(() => {}); await sleep(1800); }
  const daycard = page.locator('button.lx-daycard').first();
  try { await daycard.click({ timeout: 30_000, force: true }); }
  catch { await sleep(5000); await daycard.click({ timeout: 30_000, force: true }); }
  await sleep(2500);
  const series = page.locator('button.lx-series').first();
  if (await series.count().catch(() => 0)) await series.click({ timeout: 15_000, force: true });
  else {
    const byName = page.getByRole('button', { name: labels.seriesRe });
    if (await byName.count().catch(() => 0)) await byName.first().click({ timeout: 15_000, force: true });
    else await page.locator('.lx-wall-wrap img').first().click({ timeout: 10_000 });
  }
}, 3000);
await step('serie-derulare', async () => { await page.mouse.wheel(0, 700); await sleep(1800); await page.mouse.wheel(0, 700); }, 2500);
await device.shell('input keyevent 4').catch(() => {}); await sleep(2000);
await step('curatenie', () => nav(labels.navClean), 3000);
await step('curatenie-jos', async () => { await page.mouse.wheel(0, 600); }, 2500);
await step('creatii', () => nav(labels.navCreate), 2500);
await step('creatie-deschisa', async () => {
  // Uneltele din Studio sunt plăci button.lx-studio-tile (Studio.tsx): prima placă
  // deschide o creație, indiferent de limbă. Căutarea pe text rămâne rezerva.
  const tile = page.locator('button.lx-studio-tile').first();
  if (await tile.count().catch(() => 0)) await tile.click({ timeout: 15_000, force: true });
  else {
    const cover = page.getByText(/Coperta|Cover|Colaj|Collage/).first();
    if (await cover.count().catch(() => 0)) await cover.click({ timeout: 10_000, force: true });
    else await page.locator('main img, .lx-wall-wrap img').first().click({ timeout: 10_000 });
  }
}, 3500);
const size2 = await recStop('promo-2.mp4');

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
console.log(`Promo gata: limba=${lang}, decizii=${decided}/${decisions.length}, promo-1.mp4=${size1} octeți, promo-2.mp4=${size2} octeți`);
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
    for (const name of ['promo-1.mp4', 'promo-2.mp4']) {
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
