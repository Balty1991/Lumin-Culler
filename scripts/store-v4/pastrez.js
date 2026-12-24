// Două poze păstrate de „om”, prin butonul din aplicație (ca albumul să aibă 12).
const { open, map, list } = require('./lib');
(async () => { const { ctx, p } = await open({ dsf: 1, h: 780 });
  const ids = await p.evaluate(async fs => { const ph = (await import('/src/state/store.ts')).useStore.getState().photos; return fs.map(f => ph.find(x => x.fileName === f).id); }, ['B17', 'D32'].map(k => Object.keys(map).find(f => map[f].startsWith(k))));
  await p.evaluate(async i => (await import('/src/lumin/lxStore.ts')).useLx.getState().openSort(i, null, false, false), ids); await p.waitForTimeout(3000);
  for (let i = 0; i < 2; i++) { await p.locator('.lx-round.keep, button[aria-label="Păstrez"], button:has-text("Păstrez")').last().click(); await p.waitForTimeout(2500); }
  await p.screenshot({ path: 'keep.png' }); await p.reload(); await p.waitForTimeout(5000);
  for (const x of await list(p)) if (/^(B17|D32)/.test(map[x.f])) console.log(map[x.f], x.s);
  await p.evaluate(async () => (await import('/src/lumin/lxStore.ts')).useLx.getState().openMonthAlbum('2026-12')); await p.waitForTimeout(6000); await p.screenshot({ path: 'alb12.png' });
  console.log(await p.evaluate(() => document.querySelector('.v39-alb-sub, [role=dialog] h1+p')?.innerText)); await ctx.close(); })();
