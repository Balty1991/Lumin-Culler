// Titlul mare + ecranul real, 1080×1920 (9:16). 1080×2400 nu trece: Play cere ca latura mare să fie cel mult dublul celei mici.
const { chromium } = require('playwright'); const { execFileSync } = require('child_process'); const fs = require('fs'); const S = __dirname + '/';
const T = {
 ro: [['serie', 'Din 4 la fel, rămâne <em>cea bună</em>', 'O găsește singur. Tu doar confirmi.'],
  ['dece', 'Îți spune <em>de ce</em>', 'La fiecare poză, un motiv scurt. Ultimul cuvânt e al tău.'],
  ['album-coperta', 'Albumul lunii, <em>gata făcut</em>', 'Din pozele pe care le-ai păstrat. Schimbi ce vrei.'],
  ['copil', 'Povestea <em>copilului</em>', 'Câte o poză pe lună și zilele de naștere, la locul lor.'],
  ['card', 'Felicitări cu <em>pozele voastre</em>', 'Poza e aleasă. Tu scrii două rânduri.'],
  ['curat', 'Curățenie <em>fără emoții</em>', 'Vezi ce pleacă. Nimic nu se șterge fără tine.'],
  ['local', 'Pe telefon. Fără cont, <em>fără reclame</em>', 'Pozele rămân la tine.'],
  ['pro', 'Pro adaugă. <em>Nu ia nimic</em>', 'Sortarea, felicitările și filmele rămân gratuite.']],
 en: [['serie', 'Of 4 alike, keep <em>the good one</em>', 'It finds it for you. You just confirm.'],
  ['dece', 'It tells you <em>why</em>', 'A short reason for every photo. The last word is yours.'],
  ['album-coperta', 'Your month, <em>already an album</em>', 'Made from the photos you kept. Change what you like.'],
  ['copil', 'Your <em>child’s story</em>', 'One photo a month and every birthday, in its place.'],
  ['card', 'Cards with <em>your own photos</em>', 'The photo is picked. You write two lines.'],
  ['curat', 'Clean up <em>without worry</em>', 'See what goes. Nothing is deleted without you.'],
  ['local', 'On your phone. No account, <em>no ads</em>', 'Your photos stay with you.'],
  ['pro', 'Pro adds. <em>It takes nothing away</em>', 'Sorting, cards and films stay free.']] };
const NAME = ['din-4-la-fel', 'de-ce', 'albumul-lunii', 'povestea-copilului', 'felicitari', 'curatenie', 'pe-telefon', 'pro-cinstit'];
(async () => { const b = await chromium.launch({ args: ['--allow-file-access-from-files'] });
 for (const l of process.argv[2] ? [process.argv[2]] : ['ro', 'en']) { fs.mkdirSync(`${S}../capturi/${l}`, { recursive: true }); for (const [i, [k, t, s]] of T[l].entries()) {
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await p.goto('file://' + S + 'store.html#' + encodeURIComponent(JSON.stringify({ t, s, img: `ecrane/${l}/${k}.png` }))); console.log(l, k, await p.evaluate(() => window.go())); await p.waitForTimeout(200);
  await p.screenshot({ path: S + 'x.png' }); execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', S + 'x.png', '-pix_fmt', 'rgb24', `${S}../capturi/${l}/0${i + 1}-${NAME[i]}.png`]); await p.close(); } }
 await b.close(); })();
