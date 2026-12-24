const { chromium } = require('playwright'); const S = '@S@/';
exports.S = S; exports.map = require('./map.json');
exports.open = async ({ prof = 'prof', theme = 'dark', at = new Date('2027-01-03T15:00:00+02:00').getTime(), locale = 'ro', dsf = 3, w = 360, h = 780, nou = false } = {}) => {
  const ctx = await chromium.launchPersistentContext(S + 'creste/lucru/' + prof, { viewport: { width: w, height: h }, locale: locale === 'ro' ? 'ro-RO' : 'en-US', timezoneId: 'Europe/Bucharest', isMobile: true, hasTouch: true, bypassCSP: true, deviceScaleFactor: dsf, acceptDownloads: true });
  await ctx.addInitScript(({ theme, at, locale, nou }) => {
    try { if (!nou) localStorage.setItem('lumin-welcome-seen', '1'); localStorage.setItem('lumin-tour-done', '1'); localStorage.setItem('lumin-theme', theme); localStorage.setItem('lumin-locale', locale); } catch (e) {}
    if (at) { const R = Date, off = at - R.now(); class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } } window.Date = D; }
  }, { theme, at, locale, nou });
  const p = ctx.pages()[0] || await ctx.newPage(); p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto('http://localhost:5256/'); await p.waitForSelector(nou ? 'button' : '.lx-dock', { timeout: 60000 }); await p.waitForTimeout(3000);
  return { ctx, p };
};
exports.list = p => p.evaluate(async () => (await import('/src/state/store.ts')).useStore.getState().photos.map(x => ({ id: x.id, f: x.fileName, s: x.status, aside: x.aside, g: x.groupId, sc: Math.round(x.aiScore), fc: x.faceCount, fp: x.facesPending, sh: Math.round(x.sharpness), at: new Date(x.capturedAt).toISOString().slice(0, 16), ex: x.capturedAtExact, n: x.personNames, r: x.reasons || x.aiReasons })));
