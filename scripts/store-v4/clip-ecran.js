// Filmare cadru cu cadru: paginile se întorc după derulare, deci fiecare cadru e chiar ce desenează aplicația, fără interpolare.
const { open } = require('./lib'); const fs = require('fs');
(async () => { const { ctx, p } = await open({ dsf: 1.6, h: 700 }); fs.rmSync('clip/carte', { recursive: true, force: true }); fs.mkdirSync('clip/carte', { recursive: true });
  await p.evaluate(async () => { (await import('/src/state/store.ts')).useStore.setState({ premiumLocked: true }); (await import('/src/lumin/lxStore.ts')).useLx.getState().openMonthAlbum('2026-12'); }); await p.waitForTimeout(6000);
  let n = 0; const snap = async () => p.screenshot({ path: `clip/carte/${String(n++).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 93 });
  const set = x => p.evaluate(x => { const b = document.querySelector('.v40-book'); b.style.scrollSnapType = 'none'; b.scrollLeft = x * b.clientWidth; return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }, x);
  // încălzire: toate pozele încărcate
  for (let i = 0; i < 7; i++) { await set(i); await p.waitForTimeout(1200); } await set(0); await p.waitForTimeout(2500);
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, TURN = 34; await snap();
  for (let k = 0; k < 5; k++) { for (let i = 1; i <= TURN; i++) { await set(k + ease(i / TURN)); await snap(); } await p.waitForTimeout(1200); n--; await snap(); }
  await p.evaluate(() => document.querySelector('.v39-alb-foot .v38-cta').click()); await p.waitForTimeout(3500); await p.screenshot({ path: 'clip/trimite.jpg', type: 'jpeg', quality: 94 });
  console.log('cadre', n); await ctx.close(); })();
