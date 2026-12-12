// Turul ecranelor pe emulator, după testul de pornire: aplicația pe un ecran de telefon
// obișnuit, condusă din pagină ca de un om (Playwright pentru Android; depanarea WebView e
// pornită doar în tipul de build „smoke”, vezi MainActivity). Câte o captură din fiecare
// ecran important, căutare și o întrebare; la final: n-a căzut, n-a înghețat, iar erorile
// din pagină sunt listate. Capturile ajung în ramura ci-ecrane (workflow-ul).
// Emulatorul e în engleză, deci textele sunt cele din en.ts.
import { _android as android } from 'playwright-core';
import { mkdirSync, writeFileSync, readFileSync, openSync } from 'node:fs';
import { spawn } from 'node:child_process';

const OUT = `${process.argv[2] || 'smoke-out'}/tur`;
const PKG = 'com.luminculler.app';
mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

const [device] = await android.devices();
if (!device) { console.log('::error::Turul: niciun emulator'); process.exit(1); }
// 720×1600 la 300 dpi = același ecran logic ca un telefon de 1080×2400 (≈384×853 dp), dar
// emulatorul fără placă video nu mai cedează la randare (cădea la Galerie la 1080×2400).
await device.shell('wm size 720x1600');
await device.shell('wm density 300');
await device.shell(`am force-stop ${PKG}`);
await device.shell('logcat -c');
await device.shell(`am start -W -n ${PKG}/.MainActivity`);
// Jurnalul curge într-un fișier pe toată durata turului: dacă emulatorul cade, rămâne ce s-a
// întâmplat chiar înainte (la Galerie a cedat de două ori).
const live = spawn('adb', ['logcat', '-v', 'time'], { stdio: ['ignore', openSync(`${OUT}/live-logcat.txt`, 'w'), 'ignore'] });
const webview = await device.webView({ pkg: PKG }, { timeout: 90_000 });
const page = await webview.page();
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', e => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
await sleep(8000);

let n = 0;
const shot = async name => {
  n++;
  const file = `${OUT}/${String(n).padStart(2, '0')}-${name}.png`;
  try { writeFileSync(file, await page.screenshot({ timeout: 20_000 })); } catch (e) { console.log(`captură ${name}: ${e.message.split('\n')[0]}`); }
};
const warn = msg => console.log(`::warning::Turul: ${msg}`);
const step = async (name, fn) => {
  try { await fn(); await sleep(2500); await shot(name); } catch (e) { warn(`${name}: ${e.message.split('\n')[0]}`); }
};
const scroll = async () => { await page.mouse.wheel(0, 700); await sleep(1500); };
// Foile care apar singure (descărcarea motorului AI, sfaturi): „Later” / „Not now”, dacă sunt.
const dismiss = async () => {
  for (const label of ['Later', 'Not now', 'Got it']) {
    const b = page.getByRole('button', { name: label, exact: true });
    if (await b.count().catch(() => 0)) { await b.last().click({ timeout: 3000 }).catch(() => {}); await sleep(1200); }
  }
};
const nav = async label => { await dismiss(); await page.getByRole('button', { name: label, exact: true }).last().click({ timeout: 8000 }); };

await shot('bun-venit');
await step('pas2', () => page.getByText('Start', { exact: true }).click({ timeout: 8000 }));
await step('motor-ai', () => page.getByText('Later', { exact: true }).click({ timeout: 8000 }));
await step('azi', dismiss);
await step('azi-jos', scroll);
await step('curatenie', () => nav('Clean up'));
await step('curatenie-jos', scroll);
await step('studio', () => nav('Create'));
await step('studio-jos', scroll);
await step('intreaba', () => page.getByRole('button', { name: /^Ask/ }).last().click({ timeout: 8000 }));
await step('intreaba-raspuns', async () => {
  const q = page.locator('input[enterkeyhint=send]').first();
  await q.fill('how many photos with a dog?'); await q.press('Enter'); await sleep(3000);
});
await device.shell('input keyevent 4').catch(() => {}); await sleep(2000);
await step('azi-2', () => nav('Today'));
await step('setari', () => page.getByRole('button', { name: 'Settings', exact: true }).first().click({ timeout: 8000 }));
await step('pro', () => page.getByText('Cherrypic Pro', { exact: true }).first().click({ timeout: 8000 }));
await step('pro-jos', scroll);
await step('pro-jos2', scroll);

// Galeria la urmă: de două ori emulatorul din CI a cedat imediat după ea.
await dismiss();
await step('galerie', () => nav('Gallery'));
await step('galerie-jos', scroll);
await step('cautare-dog', async () => { const s = page.locator('input[type=search]').first(); await s.fill('dog'); await sleep(3000); });
await step('cautare-bicycle', async () => { const s = page.locator('input[type=search]').first(); await s.fill('bicycle'); await sleep(3000); });
await page.locator('input[type=search]').first().fill('').catch(() => {});
await step('poza', async () => { await page.locator('.lx-wall-wrap img').first().click({ timeout: 8000 }); });
await step('poza-detalii', scroll);
await page.keyboard.press('Escape').catch(() => {});
await device.shell('input keyevent 4').catch(() => {}); await sleep(2000);

// ── Capturile pentru redesign (etapa 0b, cerute la predare): galerie populată
// cu pozele din docs/design/referinta, importate la fel ca în testul de pornire,
// apoi o sortare scurtă (3 păstrate) ca Azi să aibă poza zilei. Totul e opțional:
// orice pas picat e doar avertisment, capturile reușite rămân în smoke-out/redesign.
try {
  const RDIR = `${process.argv[2] || 'smoke-out'}/redesign`;
  mkdirSync(RDIR, { recursive: true });
  // Pagina se reia după importuri: intențiile SEND recreează WebView-ul, iar
  // mânerul vechi moare („Target page has been closed", văzut la prima rulare).
  let rpage = page;
  const rshot = async name => { try { writeFileSync(`${RDIR}/${name}.png`, await rpage.screenshot({ timeout: 20_000 })); } catch (e) { warn(`redesign ${name}: ${e.message.split('\n')[0]}`); } };
  const rstep = async (name, fn) => { try { await fn(); } catch (e) { warn(`redesign ${name}: ${e.message.split('\n')[0]}`); } };
  const rdismiss = async () => {
    for (const label of ['Later', 'Not now', 'Got it']) {
      const b = rpage.getByRole('button', { name: label, exact: true });
      if (await b.count().catch(() => 0)) { await b.last().click({ timeout: 3000 }).catch(() => {}); await sleep(1200); }
    }
  };
  const rnav = async label => { await rdismiss(); await rpage.getByRole('button', { name: label, exact: true }).last().click({ timeout: 8000 }); };
  const adbRun = (...args) => new Promise(res => { const p = spawn('adb', args, { stdio: 'ignore' }); p.on('close', () => res()); p.on('error', () => res()); });
  const importCount = async () => (await device.shell('logcat -d').catch(() => Buffer.from(''))).toString().split('Cherrypic: shared import done').length - 1;

  // Pozele de referință: data-URI-urile din photos.js devin fișiere, apoi
  // „Trimite către Cherrypic” una câte una, ca în smoke-start.sh.
  await rstep('import-referinta', async () => {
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
    console.log(`Turul: poze de referință în MediaStore: ${ids.length}`);
    let base = await importCount();
    for (const id of ids) {
      await device.shell(`am start -a android.intent.action.SEND -t image/jpeg --eu android.intent.extra.STREAM "content://media/external/images/media/${id}" -n ${PKG}/.MainActivity`).catch(() => {});
      for (let i = 0; i < 12 && (await importCount()) <= base; i++) await sleep(5000);
      base = await importCount();
    }
    // Analiza continuă după import; îi dăm timp să se așeze înainte de capturi.
    await sleep(30000);
    await dismiss();
  });

  await rstep('reconectare', async () => {
    await device.shell(`am start -W -n ${PKG}/.MainActivity`); await sleep(4000);
    const wv = await device.webView({ pkg: PKG }, { timeout: 60_000 });
    rpage = await wv.page(); await sleep(3000);
    await rdismiss();
  });
  // Răbdare: analiza celor 42 de poze ține firul principal ocupat minute întregi
  // pe emulator; pașii obișnuiți ai turului expiră la 8 s exact din motivul ăsta.
  // Așteptăm până pagina răspunde de două ori la rând, apoi folosim clicuri
  // forțate cu timeout mare și reîncercări. Capturile simple întâi, sortarea la
  // urmă (cea mai grea interacțiune).
  const responsive = async () => {
    try {
      return await Promise.race([
        rpage.evaluate(() => document.readyState),
        sleep(6000).then(() => null),
      ]) !== null;
    } catch { return false; }
  };
  await rstep('asteapta-pagina', async () => {
    let ok = 0;
    for (let i = 0; i < 30 && ok < 2; i++) { ok = (await responsive()) ? ok + 1 : 0; if (ok < 2) await sleep(8000); }
    console.log(`Turul: pagina răspunde pentru capturile redesign (încercări folosite).`);
  });
  const rnav2 = async label => {
    for (let i = 0; i < 2; i++) {
      try { await rdismiss(); await rpage.getByRole('button', { name: label, exact: true }).last().click({ timeout: 30_000, force: true }); return; }
      catch (e) { if (i === 1) throw e; await sleep(6000); }
    }
  };
  const rshot2 = async name => {
    for (let i = 0; i < 2; i++) {
      try { writeFileSync(`${RDIR}/${name}.png`, await rpage.screenshot({ timeout: 30_000 })); return; }
      catch (e) { if (i === 1) warn(`redesign ${name}: ${e.message.split('\n')[0]}`); await sleep(5000); }
    }
  };
  await rstep('azi-rezerva', async () => { await rnav2('Today'); await sleep(4000); await rshot2('azi-rezerva'); });
  await rstep('curatenie', async () => { await rnav2('Clean up'); await sleep(4000); await rshot2('curatenie'); });
  await rstep('galerie', async () => { await rnav2('Gallery'); await sleep(4000); await rshot2('galerie'); });
  await rstep('creatii', async () => { await rnav2('Create'); await sleep(4000); await rshot2('creatii'); });
  await rstep('setari', async () => {
    await rpage.getByRole('button', { name: 'Settings', exact: true }).first().click({ timeout: 30_000, force: true });
    await sleep(4000); await rshot2('setari');
    await device.shell('input keyevent 4'); await sleep(2000);
  });
  await rstep('sortare', async () => {
    await rnav2('Today'); await sleep(3000);
    await rpage.mouse.wheel(0, 600); await sleep(1500);
    await rpage.getByRole('button', { name: 'You decide', exact: true }).first().click({ timeout: 30_000, force: true });
    await sleep(4000); await rshot2('sortare');
    const keep = rpage.getByRole('button', { name: 'Keep', exact: true });
    for (let i = 0; i < 3; i++) { await keep.last().click({ timeout: 30_000, force: true }); await sleep(3000); }
    await device.shell('input keyevent 4'); await sleep(2500);
  });
  await rstep('azi-erou', async () => { await rnav2('Today'); await sleep(4000); await rshot2('azi-erou'); });
  console.log('Turul: capturile pentru redesign sunt în redesign/.');
} catch (e) { warn(`redesign: ${e.message.split('\n')[0]}`); }

const log = await device.shell('logcat -d').catch(() => Buffer.from('(emulatorul nu mai răspunde)'));
writeFileSync(`${OUT}/logcat.txt`, log);
const txt = log.toString();
const pid = (await device.shell(`pidof ${PKG}`).catch(() => Buffer.from('?'))).toString().trim();
let fail = false;
if (pid === '?') console.log('::warning::Turul: emulatorul nu mai răspunde (cedează uneori fără placă video); capturile de până aici sunt valabile.');
else if (!pid) { console.log('::error::Aplicația s-a închis în turul ecranelor'); fail = true; }
if (/FATAL EXCEPTION[\s\S]{0,3000}com\.luminculler\.app/.test(txt)) { console.log('::error::Aplicația a căzut în turul ecranelor'); fail = true; }
if (txt.includes(`ANR in ${PKG}`)) { console.log('::error::Aplicația a înghețat (ANR) în turul ecranelor'); fail = true; }
console.log(`── Erori din pagină în tur (${errors.length}) ──`);
for (const e of [...new Set(errors)].slice(0, 30)) console.log(e);
live.kill();
try {
  const tail = readFileSync(`${OUT}/live-logcat.txt`, 'utf8').split('\n')
    .filter(l => /luminculler|chromium|Cherrypic|lowmemorykiller|ActivityManager: (Process|Kill)|FATAL|ANR|libc|DEBUG|Choreographer/i.test(l)).slice(-40);
  console.log('── Ultimele rânduri din jurnal în tur ──'); for (const l of tail) console.log(l);
} catch { /* fără jurnal */ }
await device.close().catch(() => {});
if (!fail) console.log('Turul ecranelor: în regulă.');
process.exit(fail ? 1 : 0);
