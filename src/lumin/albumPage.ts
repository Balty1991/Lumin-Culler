import type { EditAdjustments } from '../core/imageAdjust';
import '@fontsource-variable/fraunces/wght-italic.css';
import { drawFaceCover, facesOf, faceCrop, faceFrame, faceLoss, readFaces, rememberFaces, sizeOf, type FaceBox } from './faceCover';
import type { PdfSheet } from './pdf';
import { loadEditable } from './sharp';

/**
 * lumin/albumPage.ts
 * Pagina unui album: aceeași foaie A4 pentru previzualizare și pentru PDF. Desenul se face în
 * unități fixe (PAGE_W × PAGE_H, adică 150 dpi), iar rezoluția e doar o scară a pânzei, deci ce
 * vede omul pe ecran e ce iese în fișier.
 */
export const PAGE_W = 1240, PAGE_H = 1754;
export type Dpi = 150 | 200 | 300;
/** Coperta „cireașă”, din culoarea aplicației, închisă cât să se citească titlul pe ea. */
const CHERRY = '#7a1a2c', CREAM = '#fbf3ea', BLUSH = '#eec3c8';
export const PAPER = '#f6f1e9', INK = '#2b2620', SOFT = '#6b6156', FAINT = '#857a6d';

type Img = HTMLImageElement;
export type Rect = readonly [x: number, y: number, w: number, h: number];

/** O pânză refolosită pentru toate paginile: la 300 dpi una singură are deja 35 MB. */
export class PageMaker {
  private canvas = document.createElement('canvas');
  constructor(readonly dpi: Dpi = 150) {}
  /** `wide`: pagina dublă. La 300 dpi ar cere 70 MB într-o singură pânză, deci se oprește la 200. */
  async page(draw: (ctx: CanvasRenderingContext2D) => Promise<void> | void, wide = false): Promise<PdfSheet | null> {
    const W = wide ? PAGE_W * 2 : PAGE_W;
    const c = this.canvas, k = (wide ? Math.min(200, this.dpi) : this.dpi) / 150;
    c.width = Math.round(W * k); c.height = Math.round(PAGE_H * k);
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.scale(c.width / W, c.height / PAGE_H);
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, PAGE_H);
    await draw(ctx);
    const jpeg = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.9));
    return jpeg ? { jpeg, width: c.width, height: c.height } : null;
  }
  release(): void { this.canvas.width = 0; this.canvas.height = 0; }
}

/** Poza pentru o pagină, cu fețele și ajustările ei. `px`: latura mare de care are nevoie locul ei. */
export async function loadPagePhoto(id: string, px: number, edits?: EditAdjustments): Promise<Img | null> {
  const [got, faces] = await Promise.all([loadEditable(id, Math.round(px)).catch(() => null), readFaces(id)]);
  if (!got) return null;
  let img = got.img;
  if (edits) {
    try {
      const { applyAdjustmentsToBlob, isNeutral } = await import('../core/imageAdjust');
      if (!isNeutral(edits)) {
        const c = document.createElement('canvas');
        const k = Math.min(1, px / Math.max(img.naturalWidth, img.naturalHeight));
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        const raw = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.95));
        c.width = 0; c.height = 0;
        if (raw) {
          const url = URL.createObjectURL(await applyAdjustmentsToBlob(raw, edits, 0.95));
          const next = new Image();
          next.src = url;
          try { await next.decode(); img = next; } finally { URL.revokeObjectURL(url); }
        }
      }
    } catch { /* fără ajustări, poza rămâne cea din galerie */ }
  }
  return rememberFaces(img, faces);
}

/**
 * O machetă: poze una sub alta (`v`) sau una lângă alta (`h`), oricât de adânc. Mărimile vin din
 * formele pozelor, ca într-o carte: rândurile se termină drept, iar pozele aproape că nu se taie.
 */
type Tree = number | { v: Tree[] } | { h: Tree[] };
const v = (...t: Tree[]): Tree => ({ v: t }), h = (...t: Tree[]): Tree => ({ h: t });
/** Machetele pe număr de poze; `turn` 0/1 e pagina pe care stau firesc, ca două la rând să difere. */
const TREES: Record<number, { t: Tree; turn?: 0 | 1 }[]> = {
  1: [{ t: 0 }],
  2: [{ t: h(0, 1), turn: 0 }, { t: v(0, 1), turn: 1 }],
  3: [{ t: v(0, h(1, 2)), turn: 0 }, { t: v(h(0, 1), 2), turn: 1 }, { t: h(0, v(1, 2)), turn: 0 }, { t: h(v(0, 1), 2), turn: 1 }],
  4: [{ t: v(h(0, 1), h(2, 3)) }, { t: h(v(0, 1), v(2, 3)) }, { t: v(0, h(1, 2, 3)), turn: 0 }, { t: v(h(0, 1, 2), 3), turn: 1 }, { t: v(0, h(1, 2), 3), turn: 1 }]
};
function treesFor(n: number): { t: Tree; turn?: 0 | 1 }[] {
  if (TREES[n]) return TREES[n];
  const rows = (first: number): Tree => {
    const out: Tree[] = [];
    for (let i = 0; i < n;) { const k = Math.min(n - i, i === 0 ? first : 2); out.push(k === 1 ? i : h(...Array.from({ length: k }, (_, j) => i + j))); i += k; }
    return { v: out };
  };
  return n % 2 ? [{ t: rows(1), turn: 0 }, { t: rows(3), turn: 1 }] : [{ t: rows(2) }];
}
const leaves = (t: Tree): number[] => (typeof t === 'number' ? [t] : ('v' in t ? t.v : t.h).flatMap(leaves));
/** Înălțimea unei machete, ca funcție de lățime: a · lățime + b. */
function tall(t: Tree, ar: readonly number[], gap: number): [a: number, b: number] {
  if (typeof t === 'number') return [1 / ar[t], 0];
  const list = ('v' in t ? t.v : t.h).map(x => tall(x, ar, gap)), gaps = gap * (list.length - 1);
  if ('v' in t) return [list.reduce((s, x) => s + x[0], 0), list.reduce((s, x) => s + x[1], 0) + gaps];
  const inv = list.reduce((s, x) => s + 1 / x[0], 0);
  return [1 / inv, (list.reduce((s, x) => s + x[1] / x[0], 0) - gaps) / inv];
}
function lay(t: Tree, ar: readonly number[], gap: number, [x, y, w, hh]: Rect, out: Rect[]): void {
  if (typeof t === 'number') { out[t] = [x, y, w, hh]; return; }
  const kids = 'v' in t ? t.v : t.h, gaps = gap * (kids.length - 1), lines = kids.map(k => tall(k, ar, gap));
  if ('v' in t) {
    const own = lines.map(([a, b]) => a * w + b), k = (hh - gaps) / own.reduce((s, z) => s + z, 0);
    let at = y;
    kids.forEach((kid, i) => { lay(kid, ar, gap, [x, at, w, own[i] * k], out); at += own[i] * k + gap; });
    return;
  }
  const [a, b] = tall(t, ar, gap), own = a * w + b, wide = lines.map(([p, q]) => (own - q) / p);
  const k = (w - gaps) / wide.reduce((s, z) => s + z, 0);
  let at = x;
  kids.forEach((kid, i) => { lay(kid, ar, gap, [at, y, wide[i] * k, hh], out); at += wide[i] * k + gap; });
}

export interface PhotoSize { w: number; h: number; faces: readonly FaceBox[] }
export interface Placed { index: number; rect: Rect }

/** Toate ordinele a `n` poze (n ≤ 4); peste atât rămâne ordinea în care s-au făcut. */
function orders(n: number): number[][] {
  if (n > 4) return [Array.from({ length: n }, (_, i) => i)];
  let out: number[][] = [[]];
  for (let i = 0; i < n; i++) out = out.flatMap(o => Array.from({ length: n }, (_, k) => k).filter(k => !o.includes(k)).map(k => [...o, k]));
  return out;
}

/**
 * Unde stă fiecare poză: dintre machete, cea care umple frumos pagina, taie cel mai puțin din poze și
 * nimic din oameni. Logică pură (testată); `body` e cadrul de pe pagină, `turn` alternează machetele.
 */
export function arrange(sizes: readonly PhotoSize[], body: Rect, gap = 26, turn = 0): Placed[] {
  const [bx, by, bw, bh] = body, n = sizes.length;
  let best: Placed[] = [], cost = Infinity;
  if (!n) return best;
  for (const { t, turn: side } of treesFor(n)) for (const order of orders(n)) {
    // O panoramă sau o poză foarte înaltă nu dictează toată pagina: se taie puțin, dacă nu pierde pe nimeni.
    const ar = order.map(i => Math.min(1.9, Math.max(0.62, sizes[i].w / sizes[i].h)));
    const [a, b] = tall(t, ar, gap);
    for (const [less, more] of [[0.86, n > 1 ? 1.1 : 1], [1, 1]] as const) {
      const own = a * bw + b;
      const w = own * less > bh ? Math.max(1, (bh / less - b) / a) : bw, hh = Math.min(bh, Math.max(1, own > bh ? bh : own * more));
      const rects: Rect[] = [];
      lay(t, ar, gap, [(bw - w) / 2, (bh - hh) * 0.45, w, hh], rects);
      // Două poze în picioare, una sub alta: cea de sus în stânga, cea de jos în dreapta.
      if (n === 2 && w < bw * 0.8 && typeof t !== 'number' && 'v' in t) { rects[0] = [0, rects[0][1], w, rects[0][3]]; rects[1] = [bw - w, rects[1][1], w, rects[1][3]]; }
      if (rects.some(r => !(r[2] > 0 && r[3] > 0))) continue;
      let c = 1 - rects.reduce((s, r) => s + r[2] * r[3], 0) / (bw * bh);
      let lost = 0;
      order.forEach((photo, k) => {
        const p = sizes[photo], [, , rw, rh] = rects[k], crop = faceCrop(p.w, p.h, rw, rh, p.faces), miss = faceLoss(p.w, p.h, rw, rh, p.faces);
        c += (0.8 * (1 - (crop.sw * crop.sh) / (p.w * p.h)) + 3 * miss) / n;
        lost += miss;
        if (Math.min(rw, rh) < bw * 0.26) c += 0.3;
        for (let j = 0; j < k; j++) if (order[j] > photo) c += 0.05;
      });
      if (side !== undefined && side !== turn % 2) c += 0.14;
      if (c < cost - 1e-6) { cost = c; best = order.map((index, k) => ({ index, rect: [bx + rects[k][0], by + rects[k][1], rects[k][2], rects[k][3]] })); }
      if (!lost) break; // fără nimeni tăiat, varianta întreagă nu mai are ce câștiga
    }
  }
  return best;
}
/** Dreptunghiul care cuprinde pozele așezate. */
const around = (list: readonly Placed[]): Rect => {
  const x = Math.min(...list.map(p => p.rect[0])), y = Math.min(...list.map(p => p.rect[1]));
  return [x, y, Math.max(...list.map(p => p.rect[0] + p.rect[2])) - x, Math.max(...list.map(p => p.rect[1] + p.rect[3])) - y];
};

export const DISPLAY = '"Fraunces Variable", Georgia, serif';
export async function loadPageFonts(text: string): Promise<void> {
  try { await Promise.all([document.fonts.load(`560 80px ${DISPLAY}`, `${text}Aăâîșț`), document.fonts.load(`420 40px ${DISPLAY}`, `${text}Aăâîșț`), document.fonts.load(`italic 420 40px ${DISPLAY}`, `${text}Aăâîșț`)]); } catch { /* Georgia */ }
}

/** Textul pe cel mult `max` rânduri; ce nu încape se termină cu „…”. */
export function wrapText(measure: (s: string) => number, text: string, width: number, max: number): string[] {
  const rows: string[] = [];
  let row = '';
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    const next = row ? `${row} ${word}` : word;
    if (row && measure(next) > width) { rows.push(row); row = word; } else row = next;
  }
  if (row) rows.push(row);
  if (rows.length <= max) return rows;
  const cut = rows.slice(0, max);
  let last = cut[max - 1];
  while (last && measure(`${last}…`) > width) last = last.slice(0, -1);
  cut[max - 1] = `${last.trimEnd()}…`;
  return cut;
}

/** Pune poza în locul ei. Când locul ar tăia pe cineva, poza se îngustează: pe hârtie, golul e mai frumos decât un cap tăiat. */
function photo(ctx: CanvasRenderingContext2D, img: Img, [x, y, w, h]: Rect): Rect {
  const f = faceFrame(img.naturalWidth, img.naturalHeight, w, h, facesOf(img));
  if (f.dw < 1 || f.dh < 1) {
    const to: Rect = [x + f.dx * w, y + f.dy * h, f.dw * w, f.dh * h];
    ctx.drawImage(img, f.sx, f.sy, f.sw, f.sh, ...to);
    return to;
  }
  drawFaceCover(ctx, img, x, y, w, h);
  return [x, y, w, h];
}

/** Câte dpi are de fapt poza în locul ei de pe foaie (foaia are 150 de unități pe inch). */
export function photoDpi(img: Img, [, , w, h]: Rect): number {
  const c = faceCrop(img.naturalWidth, img.naturalHeight, w, h, facesOf(img));
  return Math.min(c.sw / (w / 150), c.sh / (h / 150));
}

/** Coperta: pe hârtie, cu poza pe toată pagina, sau pe roșul cireșei. */
export type CoverStyle = 'paper' | 'photo' | 'cherry';
export const COVER_STYLES: readonly CoverStyle[] = ['paper', 'photo', 'cherry'];
export interface PageSpec {
  kind: 'cover' | 'page';
  /** Titlul copertei; pe o pagină, legenda de sub poză („Martie 2026”). */
  title?: string;
  /** Rândul de sub titlu (perioada, data, vârsta). */
  sub?: string;
  /** Rândul scris de om. */
  line?: string;
  number?: number;
  cover?: CoverStyle;
  /** O singură poză: până la marginea hârtiei sau cu mult alb în jur. */
  look?: 'full' | 'breath';
  /** Pagina dublă: o poză lată, pe două foi. */
  wide?: boolean;
  /** Jos, lângă numărul paginii: numele albumului. */
  foot?: string;
  /** Ultima poză e cea de acum un an și stă mică, jos, cu data ei. */
  then?: { title: string; sub: string };
}
export const pageWidth = (spec: Pick<PageSpec, 'wide'>) => (spec.wide ? PAGE_W * 2 : PAGE_W);

/** Cel mai mare scris (din `from` în jos) în care titlul încape pe un rând. */
function fitTitle(ctx: CanvasRenderingContext2D, text: string, from: number, to: number, width: number): number {
  let size = from;
  do { ctx.font = `560 ${size}px ${DISPLAY}`; } while (ctx.measureText(text).width > width && (size -= 4) > to);
  return size;
}

function drawCover(ctx: CanvasRenderingContext2D, img: Img | undefined, spec: PageSpec): Placed[] {
  const style = spec.cover ?? 'paper', title = (spec.title ?? '').trim(), M = 120, W = PAGE_W - 2 * M, mid = PAGE_W / 2;
  const at = (rect: Rect): Placed[] => (img ? [{ index: 0, rect }] : []);
  const italic = (size: number) => { ctx.font = `italic 420 ${size}px ${DISPLAY}`; };
  if (style === 'photo') {
    if (img) drawFaceCover(ctx, img, 0, 0, PAGE_W, PAGE_H, { bottom: 0.27 });
    const g = ctx.createLinearGradient(0, PAGE_H * 0.5, 0, PAGE_H);
    g.addColorStop(0, 'rgba(16,13,11,0)'); g.addColorStop(0.55, 'rgba(16,13,11,.55)'); g.addColorStop(1, 'rgba(16,13,11,.86)');
    ctx.fillStyle = g; ctx.fillRect(0, PAGE_H * 0.5, PAGE_W, PAGE_H * 0.5);
    italic(44);
    const rows = spec.line ? wrapText(s => ctx.measureText(s).width, spec.line, PAGE_W - 180, 2) : [];
    let y = PAGE_H - 110 - (rows.length ? rows.length * 58 + 12 : 0);
    ctx.fillStyle = CREAM;
    rows.forEach((row, i) => ctx.fillText(row, 90, y + 70 + i * 58));
    if (spec.sub) { ctx.font = `420 38px ${DISPLAY}`; ctx.fillStyle = 'rgba(251,243,234,.86)'; ctx.fillText(spec.sub, 90, y, PAGE_W - 180); y -= 78; }
    fitTitle(ctx, title, 146, 60, PAGE_W - 180);
    ctx.fillStyle = CREAM;
    ctx.fillText(title, 90, y, PAGE_W - 180);
    return at([0, 0, PAGE_W, PAGE_H]);
  }
  const cherry = style === 'cherry';
  if (cherry) { ctx.fillStyle = CHERRY; ctx.fillRect(0, 0, PAGE_W, PAGE_H); }
  ctx.textAlign = 'center';
  italic(44);
  const rows = spec.line ? wrapText(s => ctx.measureText(s).width, spec.line, W, 2) : [];
  const deep = 1130 - Math.max(0, rows.length - 1) * 40;
  let rect: Rect = [M, M, W, deep];
  if (img) {
    if (cherry) {
      // Poza lipită pe copertă, cu marginea ei albă.
      const inner: Rect = [M + 22, M + 22, W - 44, deep - 44];
      ctx.fillStyle = CREAM; ctx.fillRect(M, M, W, deep);
      photo(ctx, img, inner);
      rect = inner;
    } else rect = photo(ctx, img, rect);
  }
  let y = M + deep + 190;
  fitTitle(ctx, title, 124, 56, W);
  ctx.fillStyle = cherry ? CREAM : INK;
  ctx.fillText(title, mid, y, W);
  ctx.fillStyle = cherry ? BLUSH : CHERRY;
  ctx.fillRect(mid - 34, y + 46, 68, 4);
  y += 120;
  if (spec.sub) { ctx.font = `420 36px ${DISPLAY}`; ctx.fillStyle = cherry ? BLUSH : SOFT; ctx.fillText(spec.sub, mid, y, W); y += 76; }
  italic(44);
  ctx.fillStyle = cherry ? CREAM : INK;
  rows.forEach((row, i) => ctx.fillText(row, mid, y + i * 58));
  ctx.textAlign = 'left';
  return at(rect);
}

/** Desenează pagina și spune unde a pus pozele (ca omul să le poată atinge). */
export function drawAlbumPage(ctx: CanvasRenderingContext2D, imgs: readonly Img[], spec: PageSpec): Placed[] {
  const W = pageWidth(spec);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, PAGE_H);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (spec.kind === 'cover') return drawCover(ctx, imgs[0], spec);
  const M = 110, TW = W - 2 * M, sizes = imgs.map(sizeOf), number = spec.number ?? 0;
  const old = spec.then && imgs.length > 1 ? imgs.length - 1 : -1, main = old < 0 ? imgs.length : old;
  const solo = main === 1 && old < 0, ar = solo ? sizes[0].w / sizes[0].h : 0;
  ctx.font = `italic 420 44px ${DISPLAY}`;
  const rows = spec.line ? wrapText(s => ctx.measureText(s).width, spec.line, TW, 2) : [];
  const head = spec.title ? 100 + (spec.sub ? 50 : 0) : 0;
  const text = head + (rows.length ? (head ? 14 : 38) + rows.length * 58 : 0);
  const write = (x: number, y: number, width: number) => {
    let at = y;
    ctx.fillStyle = INK;
    if (spec.title) {
      fitTitle(ctx, spec.title, 66, 40, width);
      at += 84; ctx.fillText(spec.title, x, at, width);
      if (spec.sub) { at += 52; ctx.font = `420 36px ${DISPLAY}`; ctx.fillStyle = SOFT; ctx.fillText(spec.sub, x, at, width); }
      at += 14;
    }
    ctx.fillStyle = INK; ctx.font = `italic 420 44px ${DISPLAY}`;
    rows.forEach((row, i) => ctx.fillText(row, x, at + 62 + i * 58, width));
  };
  const placed: Placed[] = [];
  const bleed = (spec.wide && solo) || (spec.look === 'full' && solo && ar < 0.9 && !spec.title);
  if (bleed) {
    // Până la marginea hârtiei; rândul omului își ia o fâșie de hârtie jos.
    const deep = PAGE_H - (rows.length ? text + 62 : 0);
    placed.push({ index: 0, rect: photo(ctx, imgs[0], [0, 0, W, deep]) });
    if (rows.length) write(90, deep + 24, W - 180);
    return placed;
  }
  const top = 110, floor = PAGE_H - 140;
  if (solo && spec.look === 'breath' && ar >= 1.15) {
    // O poză lată singură: de la o margine la alta, cu alb deasupra și dedesubt.
    const hh = Math.min(W / Math.min(1.9, ar), floor - top - text), y = (PAGE_H - hh - text) * 0.44;
    const rect = photo(ctx, imgs[0], [0, y, W, hh]);
    placed.push({ index: 0, rect });
    write(M, y + hh, TW);
  } else {
    const inset = solo && spec.look === 'breath' ? 90 : 0, keep = old < 0 ? 0 : 500;
    const list = arrange(sizes.slice(0, main), [M + inset, top + inset, TW - 2 * inset, floor - top - text - keep - 2 * inset], 24, number);
    const [bx, by, , bh] = around(list);
    // Pozele cu rândul lor stau împreună, puțin deasupra mijlocului.
    const dy = Math.max(top, top + (floor - top - keep - bh - text) * (old < 0 ? 0.45 : 0.1)) - by;
    for (const p of list) placed.push({ index: p.index, rect: photo(ctx, imgs[p.index], [p.rect[0], p.rect[1] + dy, p.rect[2], p.rect[3]]) });
    write(bx, by + dy + bh, W - M - bx);
    if (spec.then && old >= 0) {
      // Cât loc a rămas sub ziua de acum, atât de mare e cea de acum un an.
      const h0 = Math.max(420, Math.min(640, floor - (by + dy + bh + text) - 70)), w0 = Math.min(560, h0 * Math.max(0.75, Math.min(1.2, sizes[old].w / sizes[old].h))), y = floor - h0;
      const rect = photo(ctx, imgs[old], [W - M - w0, y, w0, h0]);
      placed.push({ index: old, rect });
      ctx.textAlign = 'right';
      ctx.fillStyle = INK; ctx.font = `italic 420 50px ${DISPLAY}`;
      ctx.fillText(spec.then.title, rect[0] - 40, floor - 90, rect[0] - 40 - M);
      ctx.fillStyle = SOFT; ctx.font = `420 34px ${DISPLAY}`;
      ctx.fillText(spec.then.sub, rect[0] - 40, floor - 36, rect[0] - 40 - M);
      ctx.textAlign = 'left';
    }
  }
  if (number) {
    // Ca în cărți: numărul stă spre marginea din afară, cu numele albumului lângă el.
    const right = number % 2 === 1;
    ctx.font = `420 25px ${DISPLAY}`; ctx.fillStyle = FAINT;
    ctx.textAlign = right ? 'right' : 'left';
    const foot = (spec.foot ?? '').trim();
    ctx.fillText(right ? `${foot}${foot ? '   ' : ''}${number}` : `${number}${foot ? '   ' : ''}${foot}`, right ? W - M : M, PAGE_H - 62, TW);
    ctx.textAlign = 'left';
  }
  return placed;
}
