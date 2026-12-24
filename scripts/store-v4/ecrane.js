// Ecranele aplicației pentru magazin. Folosire: node ecrane.js ro|en [ecran,ecran] [densitate]
const { open, map } = require('./lib'); const fs = require('fs'); const L = process.argv[2] || 'ro', only = (process.argv[3] || '').split(',').filter(Boolean), DSF = +(process.argv[4] || 3);
const want = k => !only.length || only.includes(k); const OUT = 'ecrane/' + L; fs.mkdirSync(OUT, { recursive: true });
let bad = 0;
(async () => { const o = { dsf: DSF, h: 700, locale: L }; let ctx, p;
  const shot = n => p.screenshot({ path: `${OUT}/${n}.png` });
  const id = k => p.evaluate(async f => (await import('/src/state/store.ts')).useStore.getState().photos.find(x => x.fileName === f).id, Object.keys(map).find(f => map[f].startsWith(k)));
  const lx = (fn, ...a) => p.evaluate(async ([fn, a]) => (await import('/src/lumin/lxStore.ts')).useLx.getState()[fn](...a), [fn, a]);
  // Fiecare ecran pornește de la aplicația proaspăt deschisă, ca unul greșit să nu le strice pe celelalte.
  const step = async (n, f, extra = {}) => { if (!want(n)) return; ({ ctx, p } = await open({ ...o, ...extra })); try { await f(); await p.waitForTimeout(600); await shot(n); } catch (e) { bad++; console.log('NU A MERS', n, e.message.slice(0, 300)); await shot(n + '-gresit'); } await ctx.close(); };
  await step('serie', async () => { await lx('openSort', [await id('A1a')], null, true, false); await p.waitForTimeout(3000);
    await p.locator('button', { hasText: /Alege din|Pick from|Choose from|Pick one|Compare/ }).first().click({ timeout: 5000 }); await p.waitForTimeout(3500);
    const f = p.locator('.v38s-frames.big button'); if (await f.count() !== 4) throw new Error('seria nu are 4 cadre'); await f.filter({ has: p.locator('.v38s-star') }).first().click(); await p.waitForTimeout(2000); });
  await step('dece', async () => { await lx('openViewer', [await id('B10')], 0); await p.waitForTimeout(1500); });
  await step('album', async () => { await lx('openMonthAlbum', '2026-12'); await p.waitForTimeout(6000); await shot('album-coperta');
    await p.locator('button', { hasText: /Toate paginile|All pages/ }).first().click(); await p.waitForTimeout(4500); });
  await step('trimite', async () => { await lx('openMonthAlbum', '2026-12'); await p.waitForTimeout(5000); await p.click('.v39-alb-foot .v38-cta'); await p.waitForTimeout(3500); });
  await step('copil', async () => { // ziua de naștere e scrisă de om: aici, direct în locul unde o ține aplicația
    await p.evaluate(() => localStorage.setItem('lumin-birthdays', JSON.stringify({ Mia: { day: 13, month: 12, year: 2021 } }))); await p.reload(); await p.waitForTimeout(4000);
    await lx('openKidStory', 'per-mia'); await p.waitForTimeout(5000);
    const alta = p.locator('button', { hasText: /^(Altă dată|Another time|Not now|Later|Some other time)$/ }); if (await alta.count()) { await alta.first().click(); await p.waitForTimeout(1500); } else console.log('întrebarea lunii: butonul de amânare nu s-a găsit');
    for (let i = 0; i < 9; i++) { const t = await p.evaluate(() => document.querySelector('[role=dialog] .v39-alb-count, [role=dialog] [aria-live]')?.parentElement?.innerText || ''); if (i === +(process.env.PAG || 5)) break; const nx = p.locator('button[aria-label="Pagina următoare"], button[aria-label="Next page"]'); if (!(await nx.count()) || await nx.isDisabled()) break; await nx.click(); await p.waitForTimeout(1800); if (process.env.TOATE) await shot('copil-' + (i + 1)); } await p.evaluate(() => document.querySelector('.v39-alb-scroll').scrollTo(0, 0)); await p.waitForTimeout(1500); });
  await step('card', async () => { await p.click('.lx-dock button:last-child'); await p.waitForTimeout(3000); await p.locator('.v38-tool-open').filter({ hasText: /Felicitare|Card|Greeting/ }).first().click({ timeout: 5000 }); await p.waitForTimeout(4500); }, { at: new Date('2026-12-24T19:00:00+02:00').getTime() });
  await step('curat', async () => { await p.click('.lx-dock button:nth-child(4)'); await p.waitForTimeout(4500); });
  await step('local', async () => { await p.evaluate(() => document.querySelector('.lx-local-badge').click()); await p.waitForTimeout(1500); }, { h: 560 });
  await step('pro', async () => { await p.evaluate(async () => (await import('/src/state/store.ts')).useStore.getState().setPremiumOpen(true)); await p.waitForTimeout(3500); await p.evaluate(() => { const s = document.querySelector('.v38p-pro-scroll'), a = s.querySelector('.v38p-visuals'); s.scrollTo(0, a.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop - 14); }); await p.waitForTimeout(2000); });
  process.exit(bad ? 1 : 0);
})();
