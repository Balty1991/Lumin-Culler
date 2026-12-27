/**
 * lumin/cards.ts
 * Felicitarea: când se propune (Crăciun, Anul Nou, Paște, 8 Martie, Ziua Mamei, 1 Iunie, 1 Decembrie, ziua cuiva), ce poză i se
 * potrivește și cum se desenează, în trei stiluri tipografice. Totul pe telefon; fișierul pleacă
 * doar când îl trimite omul. Gratuită; cu Pro iese fără semnătură.
 */
import type { PhotoView } from '../state/store';
import { isPremium } from '../core/entitlement';
import { beautyScore } from './beauty';
import { nextBirthday, type Birthday } from './birthdays';
import { photoTime } from './days';
import { drawFaceCover, facesOf } from './faceCover';
import { withoutHidden } from './hiddenPeople';

export type Occasion = 'christmas' | 'newyear' | 'easter' | 'march8' | 'mother' | 'children' | 'national' | 'birthday';
export const OCCASIONS: Occasion[] = ['christmas', 'newyear', 'easter', 'march8', 'mother', 'children', 'national', 'birthday'];
/** Ce se poate alege în limba asta: 1 Decembrie are rost doar în română. */
export const occasionsFor = (locale: string): Occasion[] => OCCASIONS.filter(o => o !== 'national' || locale === 'ro');
export type CardStyle = 'album' | 'paper' | 'cherry';
export const CARD_STYLES: CardStyle[] = ['album', 'paper', 'cherry'];
export type CardFormat = 'portrait' | 'story';
export const cardSize = (f: CardFormat) => (f === 'story' ? { w: 1080, h: 1920 } : { w: 1080, h: 1350 });

const DAY = 86_400_000;

/** Paștele ortodox (Meeus, calendar iulian, mutat cu 13 zile; valabil 1900–2099). */
export function orthodoxEaster(year: number): Date {
  const d = (19 * (year % 19) + 15) % 30;
  const e = (2 * (year % 4) + 4 * (year % 7) - d + 34) % 7;
  const n = d + e + 114;
  return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1 + 13);
}

/** Paștele apusean (calendar gregorian). */
export function westernEaster(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** A câta duminică din mai: în România Ziua Mamei e prima, în cele mai multe țări a doua. */
export function mothersDay(year: number, locale: string): Date {
  const first = new Date(year, 4, 1);
  return new Date(year, 4, 1 + (7 - first.getDay()) % 7 + (locale === 'ro' ? 0 : 7));
}

const dayStart = (t: number | Date) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; };
// Rotunjit: între două miezuri de noapte pot fi 23 sau 25 de ore (schimbarea orei).
const daysUntil = (day: Date, now: number) => Math.round((dayStart(day).getTime() - dayStart(now).getTime()) / DAY);

/** Cu câte zile înainte se propune și câte zile după mai are rost. */
const WINDOW: Record<Exclude<Occasion, 'birthday'>, [number, number]> = { christmas: [12, 1], newyear: [5, 3], easter: [7, 1], march8: [4, 0], mother: [5, 0], children: [5, 0], national: [3, 0] };
const BIRTHDAY_BEFORE = 5;

export interface DueCard { occasion: Occasion; days: number; /** Anul sărbătorii (pentru „Un 2027 cu sănătate”). */ year: number; name?: string }

/** Ce felicitări își au rostul azi, cea mai apropiată întâi. */
export function dueCards(now: number, locale: string, birthdays: Record<string, Birthday> = {}): DueCard[] {
  const y = new Date(now).getFullYear();
  const easter = locale === 'ro' ? orthodoxEaster : westernEaster;
  const on: Record<keyof typeof WINDOW, (year: number) => Date> = {
    christmas: v => new Date(v, 11, 25), newyear: v => new Date(v, 0, 1), easter, march8: v => new Date(v, 2, 8),
    mother: v => mothersDay(v, locale), children: v => new Date(v, 5, 1), national: v => new Date(v, 11, 1)
  };
  const out: DueCard[] = [];
  for (const o of Object.keys(WINDOW) as (keyof typeof WINDOW)[]) {
    // Nu se propun singure unde nu se sărbătoresc.
    if ((o === 'national' || o === 'children') && locale !== 'ro') continue;
    for (const year of [y, y + 1]) {
      const days = daysUntil(on[o](year), now);
      if (days <= WINDOW[o][0] && days >= -WINDOW[o][1]) out.push({ occasion: o, days, year });
    }
  }
  for (const [name, b] of Object.entries(birthdays)) {
    const { days } = nextBirthday(b, now);
    if (days <= BIRTHDAY_BEFORE) out.push({ occasion: 'birthday', days, name, year: new Date(now + days * DAY).getFullYear() });
  }
  return out.sort((a, b) => Math.abs(a.days) - Math.abs(b.days));
}

/** Ce se caută în descrierea pozei (scrisă în engleză de model) pentru fiecare ocazie. */
const SCENE: Partial<Record<Occasion, RegExp>> = {
  christmas: /\b(christmas|santa|gift|present|snow|snowman|ornament)/i,
  newyear: /\b(firework|champagne|toast|party|celebrat|sparkler)/i,
  easter: /\b(easter|egg|spring|blossom|lamb|church)/i,
  march8: /\b(flower|bouquet|tulip|rose|blossom)/i,
  mother: /\b(mother|mom|flower|bouquet|hug)/i,
  children: /\b(child|children|kid|toddler|boy|girl|playground|toy|balloon)/i,
  national: /\b(flag|traditional|folk|costume|embroider)/i,
  birthday: /\b(birthday|cake|candle|balloon)/i
};

/** Cum își trece omul mama la „Oameni”. */
const MUM = /^(mama|mami|mămica|mamica|mom|mum|mommy|mummy|mother)$/i;

/** Pozele potrivite pentru felicitare, cea mai bună întâi (una din fiecare serie). */
export function cardPicks(all: readonly PhotoView[], card: Pick<DueCard, 'occasion' | 'name'>, now = Date.now(), max = 24): string[] {
  const pool = withoutHidden(all).filter(p => !p.aside && !p.poster && p.status !== 'rejected');
  // De ziua cuiva, poza e cu el; dacă nu l-am recunoscut nicăieri, rămân toate.
  const his = card.name ? pool.filter(p => p.personNames.includes(card.name!)) : [];
  const from = his.length ? his : pool;
  const re = SCENE[card.occasion];
  const mum = (p: PhotoView) => card.occasion === 'mother' && p.personNames.some(n => MUM.test(n.trim()));
  const score = (p: PhotoView) => {
    const people = Math.max(p.faceCount ?? 0, p.personNames.length);
    const age = now - photoTime(p);
    return (people > 0 ? 3 : 0) + (people > 1 && card.occasion !== 'birthday' ? 1.5 : 0)
      + (mum(p) ? 4 : 0) + (people > 0 && p.allEyesOpen ? 0.5 : 0) + (p.bestSmile ?? 0) * 1.5 + beautyScore(p) / 5
      + (p.status === 'selected' ? 1 : 0) + (age < 45 * DAY ? 1.5 : age < 365 * DAY ? 0.5 : 0)
      + (re?.test(`${p.aiDescription ?? ''} ${p.sceneSemantic ?? ''} ${(p.sceneTags ?? []).join(' ')}`) ? 2 : 0);
  };
  const seen = new Set<string>();
  return [...from].map(p => ({ p, s: score(p) })).sort((a, b) => b.s - a.s)
    .filter(({ p }) => !p.groupId || (!seen.has(p.groupId) && !!seen.add(p.groupId))).slice(0, max).map(x => x.p.id);
}

/* ───────────── Desenul ───────────── */

export interface CardSpec { style: CardStyle; occasion: Occasion; title: string; message: string }

// Culorile temei „Album de familie” (redesign-c.css), scrise aici fiindcă felicitarea nu urmează tema telefonului.
const INK = '#1d1714', DIM = '#6b5f55', PAPER = '#f7f2ea', CREAM = '#f6efe5', CHERRY = '#c92f47', NIGHT = '16 13 11';
const DISPLAY = '"Fraunces Variable", Georgia, serif', TEXT = '"Inter Variable", system-ui, sans-serif';

/** Fonturile felicitării, cerute înainte de desen: pe canvas, un font neîncărcat iese ca Times. */
export async function loadCardFonts(text: string): Promise<void> {
  try {
    await Promise.all([`560 80px ${DISPLAY}`, `italic 460 80px ${DISPLAY}`, `500 34px ${TEXT}`].map(f => document.fonts.load(f, `${text}Cherrypic`)));
  } catch { /* fără fonturile noastre: Georgia și fontul telefonului */ }
}

type Font = (size: number) => string;
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let row = '';
  // Spațiul legat (\u00a0) rămâne legat: „1 Iunie” nu se desparte.
  for (const word of text.trim().split(/[ \t\n]+/)) {
    const next = row ? `${row} ${word}` : word;
    if (row && ctx.measureText(next).width > max) { lines.push(row); row = word; } else row = next;
  }
  return row ? [...lines, row] : lines;
}

/** Textul, cât mai mare, dar întreg: scade mărimea până încape în rândurile date. */
function fit(ctx: CanvasRenderingContext2D, text: string, font: Font, max: number, rows: number, from: number, to: number): { lines: string[]; size: number } {
  let size = from, lines: string[] = [];
  for (; size >= to; size -= 2) {
    ctx.font = font(size);
    lines = wrap(ctx, text, max);
    if (lines.length <= rows && lines.every(l => ctx.measureText(l).width <= max)) break;
  }
  return { lines, size: Math.max(size, to) };
}

/** Semnul ocaziei, desenat din linii: discret, fără clipart. */
function ornament(ctx: CanvasRenderingContext2D, o: Occasion, cx: number, cy: number, s: number, color: string): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = s * 0.055; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const ray = (a: number, r0: number, r1: number) => { ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke(); };
  if (o === 'christmas') {
    // Steaua colindătorilor, în opt colțuri.
    ctx.beginPath();
    for (let i = 0; i < 16; i++) { const a = -Math.PI / 2 + i * Math.PI / 8, r = i % 2 ? s * 0.17 : i % 4 ? s * 0.34 : s * 0.5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.closePath(); ctx.fill();
  } else if (o === 'newyear') {
    for (let i = 0; i < 12; i++) ray(-Math.PI / 2 + i * Math.PI / 6, s * 0.2, i % 2 ? s * 0.36 : s * 0.5);
  } else if (o === 'easter') {
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.5);
    ctx.bezierCurveTo(s * 0.3, -s * 0.5, s * 0.38, s * 0.42, 0, s * 0.42);
    ctx.bezierCurveTo(-s * 0.38, s * 0.42, -s * 0.3, -s * 0.5, 0, -s * 0.5);
    ctx.stroke();
    ctx.clip();
    ctx.beginPath();
    for (let i = -4; i <= 4; i++) ctx.lineTo(i * s * 0.09, i % 2 ? -s * 0.06 : s * 0.06);
    ctx.stroke();
  } else if (o === 'march8') {
    // Floare cu cinci petale.
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; ctx.beginPath(); ctx.ellipse(Math.cos(a) * s * 0.27, Math.sin(a) * s * 0.27, s * 0.2, s * 0.13, a, 0, Math.PI * 2); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(0, 0, s * 0.07, 0, Math.PI * 2); ctx.fill();
  } else if (o === 'mother') {
    ctx.beginPath(); ctx.moveTo(0, s * 0.42);
    ctx.bezierCurveTo(-s * 0.72, -s * 0.06, -s * 0.34, -s * 0.58, 0, -s * 0.2);
    ctx.bezierCurveTo(s * 0.34, -s * 0.58, s * 0.72, -s * 0.06, 0, s * 0.42);
    ctx.closePath(); ctx.fill();
  } else if (o === 'children') {
    // Balonul, cu sfoara lui.
    ctx.beginPath(); ctx.ellipse(0, -s * 0.16, s * 0.26, s * 0.33, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, s * 0.17); ctx.bezierCurveTo(s * 0.14, s * 0.28, -s * 0.12, s * 0.36, s * 0.02, s * 0.5); ctx.stroke();
  } else if (o === 'national') {
    // Tricolorul: aici culorile sunt chiar semnul, deci nu iau culoarea felicitării.
    ['#002b7f', '#fcd116', '#ce1126'].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(-s * 0.45 + i * s * 0.3, -s * 0.28, s * 0.3, s * 0.56); });
    ctx.lineWidth = s * 0.03; ctx.strokeStyle = CREAM; ctx.strokeRect(-s * 0.45, -s * 0.28, s * 0.9, s * 0.56);
  } else {
    // Lumânarea de pe tort.
    ctx.strokeRect(-s * 0.09, -s * 0.05, s * 0.18, s * 0.5);
    ctx.beginPath(); ctx.moveTo(0, -s * 0.5); ctx.quadraticCurveTo(s * 0.17, -s * 0.24, 0, -s * 0.16); ctx.quadraticCurveTo(-s * 0.17, -s * 0.24, 0, -s * 0.5); ctx.fill();
  }
  ctx.restore();
}

function sign(ctx: CanvasRenderingContext2D, W: number, H: number, color: string, k: number): void {
  // Aceeași promisiune ca la colaje: cu Pro, creația iese fără semnătură.
  if (isPremium()) return;
  ctx.fillStyle = color; ctx.textAlign = 'right';
  ctx.font = `600 ${Math.round(22 * k)}px ${TEXT}`;
  ctx.fillText('Cherrypic', W - 40 * k, H - 32 * k);
}

/** Desenează felicitarea pe tot canvasul. */
export function renderCard(ctx: CanvasRenderingContext2D, W: number, H: number, img: HTMLImageElement | ImageBitmap | null, c: CardSpec, /** Previzualizare mică: fără semnătură, ar fi doar o pată. */ mini = false): void {
  const k = W / 1080, story = H / W > 1.5;
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  const msgFont: Font = s => `500 ${s}px ${TEXT}`;
  const block = (font: Font, max: number, from: number) => {
    const t = fit(ctx, c.title, font, max, 2, from * k, 44 * k), m = fit(ctx, c.message, msgFont, max, 3, 36 * k, 24 * k);
    return { t, m, th: t.lines.length * t.size * 1.04, mh: m.lines.length * m.size * 1.4 };
  };
  const text = (b: ReturnType<typeof block>, font: Font, x: number, top: number, ink: string, dim: string) => {
    let y = top + b.t.size * 0.86;
    ctx.fillStyle = ink; ctx.font = font(b.t.size);
    for (const l of b.t.lines) { ctx.fillText(l, x, y); y += b.t.size * 1.04; }
    y = top + b.th + 20 * k + b.m.size;
    ctx.fillStyle = dim; ctx.font = msgFont(b.m.size);
    for (const l of b.m.lines) { ctx.fillText(l, x, y); y += b.m.size * 1.4; }
  };
  const photo = (x: number, y: number, w: number, h: number, bottom = 0) => {
    ctx.fillStyle = '#27211d'; ctx.fillRect(x, y, w, h);
    if (img) drawFaceCover(ctx, img, x, y, w, h, { bottom });
  };

  if (c.style === 'album') {
    // Poza pe toată felicitarea, titlul jos, peste umbră.
    const font: Font = s => `560 ${s}px ${DISPLAY}`, pad = 72 * k;
    const b = block(font, W - pad * 2, story ? 148 : 132);
    const top = H - (story ? 190 : 96) * k - b.mh - 20 * k - b.th;
    photo(0, 0, W, H, facesOf(img ?? {}).length ? Math.min(0.42, (H - top + 60 * k) / H) : 0);
    const g = ctx.createLinearGradient(0, top - 330 * k, 0, H);
    g.addColorStop(0, `rgb(${NIGHT} / 0)`); g.addColorStop(0.5, `rgb(${NIGHT} / .62)`); g.addColorStop(1, `rgb(${NIGHT} / .92)`);
    ctx.fillStyle = g; ctx.fillRect(0, top - 330 * k, W, H - top + 330 * k);
    ornament(ctx, c.occasion, pad + 30 * k, top - 52 * k, 60 * k, CREAM);
    ctx.textAlign = 'left';
    text(b, font, pad, top, CREAM, 'rgb(246 239 229 / .86)');
    if (!mini) sign(ctx, W, H, 'rgb(246 239 229 / .6)', k);
  } else if (c.style === 'paper') {
    // Hârtie crem, poza ca un tipar, titlul cursiv pe mijloc.
    const font: Font = s => `italic 460 ${s}px ${DISPLAY}`, pad = 64 * k;
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
    const b = block(font, W - pad * 2 - 40 * k, 116);
    const foot = b.th + b.mh + 20 * k + 176 * k + (story ? 60 * k : 0);
    const ph = H - pad - foot - 40 * k;
    photo(pad, pad, W - pad * 2, ph);
    const top = pad + ph + 128 * k;
    ctx.strokeStyle = 'rgb(201 47 71 / .4)'; ctx.lineWidth = 2 * k;
    const ly = pad + ph + 66 * k;
    for (const dir of [-1, 1]) { ctx.beginPath(); ctx.moveTo(W / 2 + dir * 56 * k, ly); ctx.lineTo(W / 2 + dir * 176 * k, ly); ctx.stroke(); }
    ornament(ctx, c.occasion, W / 2, ly, 56 * k, CHERRY);
    ctx.textAlign = 'center';
    text(b, font, W / 2, top, INK, DIM);
    if (!mini) sign(ctx, W, H, 'rgb(29 23 20 / .45)', k);
  } else {
    // Cireașă plină: titlul sus, poza sub o arcadă, până jos.
    const font: Font = s => `600 ${s}px ${DISPLAY}`, pad = 72 * k;
    ctx.fillStyle = CHERRY; ctx.fillRect(0, 0, W, H);
    const b = block(font, W - pad * 2, story ? 140 : 124);
    // În previzualizarea de pe Creații, colțul din dreapta sus e al butonului „i”.
    const y0 = (mini ? 140 : story ? 150 : 74) * k;
    ornament(ctx, c.occasion, W / 2, y0 + 30 * k, 62 * k, CREAM);
    const top = y0 + 88 * k;
    ctx.textAlign = 'center';
    text(b, font, W / 2, top, '#ffffff', '#ffffff');
    const py = top + b.th + 20 * k + b.mh + 48 * k, r = (W - pad * 2) * 0.34;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(pad, py, W - pad * 2, H - py + 10 * k, [r, r, 0, 0]); ctx.clip();
    photo(pad, py, W - pad * 2, H - py);
    if (!mini && !isPremium()) {
      const g = ctx.createLinearGradient(0, H - 120 * k, 0, H);
      g.addColorStop(0, `rgb(${NIGHT} / 0)`); g.addColorStop(1, `rgb(${NIGHT} / .55)`);
      ctx.fillStyle = g; ctx.fillRect(pad, H - 120 * k, W - pad * 2, 120 * k);
    }
    ctx.restore();
    if (!mini) sign(ctx, W - 48 * k, H, 'rgb(255 255 255 / .8)', k);
  }
  ctx.restore();
}

export async function cardBlob(img: HTMLImageElement | ImageBitmap, c: CardSpec, format: CardFormat): Promise<Blob | null> {
  const { w, h } = cardSize(format);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  await loadCardFonts(c.title + c.message);
  renderCard(ctx, w, h, img, c);
  return new Promise(r => cv.toBlob(r, 'image/jpeg', 0.92));
}

type Tr = (key: string, params?: Record<string, string | number>) => string;
/** Textul propus pentru o ocazie; omul îl schimbă cum vrea. */
export function cardTexts(tr: Tr, card: Pick<DueCard, 'occasion' | 'name' | 'year'>): { title: string; message: string } {
  if (card.occasion === 'birthday' && card.name) return { title: tr('v38.cre.card.title.birthdayName', { name: card.name }), message: tr('v38.cre.card.msg.birthday') };
  return { title: tr(`v38.cre.card.title.${card.occasion}`), message: tr(`v38.cre.card.msg.${card.occasion}`, { year: card.year }) };
}
