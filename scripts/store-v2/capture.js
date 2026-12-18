// Ecranele pentru capturile din magazin: aplicația construită cu __st/__lx expuse (vezi shotpatch2.sh din istoricul sesiunii), servită pe :5199, pozele de prezentare generate în ./demo3. Rulează: node capture.js <ieșire> ro|en
const { chromium, devices } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2]; const LOC = process.argv[3] || 'ro'; fs.mkdirSync(OUT, { recursive: true });
const tabs = LOC === 'ro' ? ['Azi', 'Galerie', 'Curățenie', 'Creații'] : ['Today', 'Gallery', 'Clean up', 'Create'];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 3, timezoneId: 'Pacific/Honolulu', locale: LOC === 'ro' ? 'ro-RO' : 'en-US' });
  const p = await ctx.newPage();
  await p.addInitScript(() => { try { localStorage.setItem('lumin-welcome-seen', '1'); localStorage.setItem('lumin-theme', 'dark'); } catch (e) {} });
  await p.goto('http://localhost:5199/', { waitUntil: 'load' }); await p.waitForTimeout(3000);
  const files = fs.readdirSync('demo3').sort().map(f => ({ name: f, mimeType: 'image/jpeg', buffer: fs.readFileSync('demo3/' + f) }));
  await (await p.$('input[type=file]')).setInputFiles(files);
  await p.waitForTimeout(50000);
  await p.evaluate(() => globalThis.__st.setState({ progress: null }));
  await p.waitForTimeout(1500);
  const shot = async n => p.screenshot({ path: `${OUT}/${n}.png` });
  const tab = async i => { await p.locator('.lx-dock button').filter({ hasText: tabs[i] }).first().click().catch(() => {}); await p.waitForTimeout(2500); };
  await tab(0); await shot('today');
  await tab(3); await shot('create');
  await tab(0);
  await p.evaluate(() => {
    const st = globalThis.__st; const ph = st.getState().photos;
    const by = n => ph.find(x => x.fileName === n);
    const cake = ['PXL_034.jpg', 'PXL_035.jpg', 'PXL_036.jpg', 'PXL_037.jpg'].map(by).filter(Boolean);
    st.setState({ photos: ph.map(x => cake.some(c => c.id === x.id) ? { ...x, groupId: 'g-cake', status: x.id === cake[0].id ? 'selected' : 'rejected' } : x) });
    const rest = ['PXL_006.jpg', 'PXL_024.jpg', 'PXL_012.jpg'].map(by).filter(Boolean);
    globalThis.__lx.getState().openSort([cake[0].id, ...rest.map(x => x.id)], null, true, true);
  });
  await p.waitForTimeout(3000); await shot('sort');
  const btn = await p.$('.lx-compare-btn'); if (btn) { await btn.click(); await p.waitForTimeout(2500); await shot('series'); }
  await p.evaluate(() => globalThis.__lx.getState().closeSort()); await p.waitForTimeout(1500);
  await p.evaluate(() => { const ph = globalThis.__st.getState().photos; const x = ph.find(q => q.fileName === 'PXL_022.jpg'); globalThis.__lx.getState().openViewer([x.id], 0); });
  await p.waitForTimeout(3000); await shot('viewer');
  await b.close();
})();
