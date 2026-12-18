// Compune capturile Play (1080×1920): titlul pe două rânduri cu fonturile aplicației și ecranul real, întreg, în ramă. Rulează după capture.js: node compose.js
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const NM = path.resolve('rc/node_modules/@fontsource-variable');
const T = {
  ro: [
    ['today', 'AI-ul tău de poze', 'Sortează pozele <em>ca tine</em>', 'Păstrează amintirile, pune deoparte restul. Un minut pe zi.'],
    ['sort', 'Fără cutie neagră', 'Îți spune <em>de ce</em>', 'Fiecare alegere explicată: claritate, lumină, ochi, zâmbet.'],
    ['series', 'Serii', 'Din 4 la fel, rămâne <em>cea mai bună</em>', 'Celelalte trec deoparte. Nimic nu se șterge fără tine.'],
    ['create', 'Creații', 'Colaje și filme, <em>gata de trimis</em>', 'Din cele mai reușite poze ale tale, pentru cei dragi.'],
    ['viewer', 'Confidențialitate', 'Nicio poză nu <em>pleacă</em> de pe telefon', 'Tot AI-ul rulează pe telefon. Fără cont, fără reclame.']
  ],
  en: [
    ['today', 'Your photo AI', 'Sorts your photos <em>like you</em>', 'Keep the memories, set the rest aside. One minute a day.'],
    ['sort', 'No black box', 'It tells you <em>why</em>', 'Every pick explained: sharpness, light, eyes, smiles.'],
    ['series', 'Bursts', 'Of 4 alike, <em>the best one</em> stays', 'The others go aside. Nothing is deleted without you.'],
    ['create', 'Create', 'Collages and films, <em>ready to send</em>', 'From your best photos, for the people you love.'],
    ['viewer', 'Privacy', 'No photo ever <em>leaves</em> your phone', 'All the AI runs on your phone. No account, no ads.']
  ]
};
const html = (lang, [scr, kicker, title, sub]) => `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="file://${NM}/fraunces/wght.css"><link rel="stylesheet" href="file://${NM}/inter/wght.css">
<style>
*{margin:0;box-sizing:border-box}
body{width:1080px;height:1920px;overflow:hidden;background:#100d0b;font-family:'Inter Variable';color:#f6efe5;position:relative}
.glow{position:absolute;inset:0;background:radial-gradient(900px 700px at 50% 0%,rgba(201,47,71,.38),transparent 70%),radial-gradient(800px 900px at 50% 105%,rgba(236,90,111,.16),transparent 70%)}
.txt{position:absolute;top:100px;left:80px;right:80px;text-align:center}
.k{font-weight:650;font-size:30px;letter-spacing:.22em;text-transform:uppercase;color:#ec5a6f}
h1{text-wrap:balance;font-family:'Fraunces Variable';font-weight:560;font-size:92px;line-height:1.04;letter-spacing:-.015em;margin-top:30px}
h1 em{font-style:normal;color:#ec5a6f}
p{text-wrap:balance;font-size:36px;line-height:1.38;color:#c9bcae;margin-top:30px;font-weight:450}
.ph{position:absolute;left:50%;top:540px;width:620px;transform:translateX(-50%);padding:12px;border-radius:72px;background:#2a231f;box-shadow:0 50px 120px rgba(0,0,0,.65),0 0 0 2px rgba(246,239,229,.07) inset}
.ph img{display:block;width:100%;border-radius:60px}
.brand{position:absolute;bottom:0;left:0;right:0;height:0}
</style></head><body><div class="glow"></div>
<div class="txt"><div class="k">${kicker}</div><h1>${title}</h1><p>${sub}</p></div>
<div class="ph"><img src="file://${path.resolve('final-' + lang + '/' + scr + '.png')}"></div>
</body></html>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  for (const lang of ['ro', 'en']) {
    fs.mkdirSync(`store-final/${lang}`, { recursive: true });
    for (const [i, row] of T[lang].entries()) {
      fs.writeFileSync('slide.html', html(lang, row));
      await p.goto('file://' + path.resolve('slide.html')); await p.waitForTimeout(800);
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: `store-final/${lang}/0${i + 1}-${row[0]}.png` });
    }
  }
  await b.close();
})();
