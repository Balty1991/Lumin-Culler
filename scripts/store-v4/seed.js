const { open, list, map, S } = require('./lib'); const fs = require('fs');
(async () => {
  const { ctx, p } = await open({ dsf: 1, at: null });
  await (await p.$('input[type=file]')).setInputFiles(fs.readdirSync(S + 'creste/lucru/poze').sort().map(f => S + 'creste/lucru/poze/' + f));
  let q = 0; for (let i = 0; i < 300 && q < 3; i++) { await p.waitForTimeout(4000); const s = await p.evaluate(async () => { const s = (await import('/src/state/store.ts')).useStore.getState(); return { n: s.photos.length, prog: s.progress && s.progress.phase, pend: s.photos.filter(x => x.facesPending).length }; }); if (i % 15 === 0) console.log(JSON.stringify(s)); q = s.n > 30 && !s.prog && !s.pend ? q + 1 : 0; }
  for (const x of (await list(p)).sort((a, b) => map[a.f] < map[b.f] ? -1 : 1)) console.log(map[x.f].padEnd(38), x.s, x.aside || '-', (x.g || '-').slice(0, 5), x.sc, 'fete', x.fc, x.fp, 'clar', x.sh, x.at, x.ex);
  await p.screenshot({ path: 'seed.png' }); await ctx.close();
})();
