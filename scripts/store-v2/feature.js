const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const NM = path.resolve('rc/node_modules/@fontsource-variable');
const T = { ro: ['Sortează pozele <em>ca tine</em>', 'Păstrează amintirile, pune deoparte restul. Totul pe telefon.'],
            en: ['Sorts your photos <em>like you</em>', 'Keep the memories, set the rest aside. All on your phone.'] };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1024, height: 500 } });
  for (const l of ['ro', 'en']) {
    fs.writeFileSync('feat.html', `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="file://${NM}/fraunces/wght.css"><link rel="stylesheet" href="file://${NM}/inter/wght.css">
<style>*{margin:0;box-sizing:border-box}body{width:1024px;height:500px;overflow:hidden;background:#100d0b;color:#f6efe5;font-family:'Inter Variable';position:relative}
.g{position:absolute;inset:0;background:radial-gradient(600px 420px at 0% 0%,rgba(201,47,71,.45),transparent 70%),radial-gradient(500px 400px at 100% 100%,rgba(236,90,111,.18),transparent 70%)}
.t{position:absolute;left:64px;top:70px;width:520px}
.ic{width:96px;height:96px;border-radius:24px;box-shadow:0 16px 40px rgba(0,0,0,.5)}
.n{font-family:'Fraunces Variable';font-weight:600;font-size:40px;margin:22px 0 0}
h1{font-family:'Fraunces Variable';font-weight:560;font-size:54px;line-height:1.05;margin-top:10px;text-wrap:balance}h1 em{font-style:normal;color:#ec5a6f}
p{font-size:21px;color:#c9bcae;margin-top:16px;line-height:1.4;text-wrap:balance}
.ph{position:absolute;right:70px;top:46px;width:270px;padding:8px;border-radius:40px;background:#2a231f;box-shadow:0 30px 80px rgba(0,0,0,.7);transform:rotate(4deg)}
.ph img{display:block;width:100%;border-radius:32px}</style>
<div class="g"></div><div class="t"><img class="ic" src="file://${path.resolve('rc/store/incarcare/icon-512.png')}"><h1>${T[l][0]}</h1><p>${T[l][1]}</p></div>
<div class="ph"><img src="file://${path.resolve('final-' + l + '/series.png')}"></div>`);
    await p.goto('file://' + path.resolve('feat.html')); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
    await p.screenshot({ path: `store-final/feature-graphic-${l}.png` });
  }
  await b.close();
})();
