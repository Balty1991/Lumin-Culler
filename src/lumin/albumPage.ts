import type { EditAdjustments } from '../core/imageAdjust';
import { drawFaceCover, facesOf, faceCrop, faceLoss, readFaces, rememberFaces, seatByFaces, sizeOf, type FaceBox } from './faceCover';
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
export const PAPER = '#f6f1e9', INK = '#2b2620', SOFT = '#6b6156', FAINT = '#857a6d';

type Img = HTMLImageElement;
export type Rect = readonly [x: number, y: number, w: number, h: number];

/** O pânză refolosită pentru toate paginile: la 300 dpi una singură are deja 35 MB. */
export class PageMaker {
  private canvas = document.createElement('canvas');
  constructor(readonly dpi: Dpi = 150) {}
  async page(draw: (ctx: CanvasRenderingContext2D) => Promise<void> | void): Promise<PdfSheet | null> {
    const c = this.canvas, k = this.dpi / 150;
    c.width = Math.round(PAGE_W * k); c.height = Math.round(PAGE_H * k);
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.scale(c.width / PAGE_W, c.height / PAGE_H);
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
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

/** Așezările posibile pentru `n` poze într-un cadru de w × h; prima e cea obișnuită. */
function layouts(n: number, w: number, h: number, gap: number): Rect[][] {
  const half = (w - gap) / 2, rows = (h - gap) / 2;
  const mid = (hh: number) => Math.max(0, (h - hh) / 2);
  if (n <= 1) return [[[0, 0, w, h]], [[0, mid(w * 0.75), w, w * 0.75]]];
  if (n === 2) {
    const tall = Math.min(h, half * 1.4), y = mid(tall);
    return [[[0, 0, w, rows], [0, rows + gap, w, rows]], [[0, y, half, tall], [half + gap, y, half, tall]]];
  }
  if (n === 3) {
    const big = (h - gap) * 0.56, small = h - gap - big;
    return [
      [[0, 0, w, big], [0, big + gap, half, small], [half + gap, big + gap, half, small]],
      [[0, 0, half, h], [half + gap, 0, half, rows], [half + gap, rows + gap, half, rows]]
    ];
  }
  if (n === 4) {
    const big = (h - 2 * gap) * 0.44, small = (h - 2 * gap - big) / 2;
    return [
      [[0, 0, half, rows], [half + gap, 0, half, rows], [0, rows + gap, half, rows], [half + gap, rows + gap, half, rows]],
      [[0, 0, w, big], [0, big + gap, half, small], [half + gap, big + gap, half, small], [0, big + small + 2 * gap, w, small]]
    ];
  }
  const cols = 2, r = Math.ceil(n / cols), hh = (h - gap * (r - 1)) / r;
  return [Array.from({ length: n }, (_, k): Rect => {
    const wide = k === 0 && n % 2 === 1, at = n % 2 === 1 && k > 0 ? k + 1 : k;
    return [wide ? 0 : (at % cols) * (half + gap), Math.floor(at / cols) * (hh + gap), wide ? w : half, hh];
  })];
}

export interface PhotoSize { w: number; h: number; faces: readonly FaceBox[] }
export interface Placed { index: number; rect: Rect }

/**
 * Unde stă fiecare poză: dintre așezări, cea care taie cel mai puțin din poze și din oameni.
 * Logică pură (testată); `body` e cadrul de pe pagină.
 */
export function arrange(sizes: readonly PhotoSize[], body: Rect, gap = 26): Placed[] {
  const [bx, by, bw, bh] = body;
  let best: Placed[] = [], cost = Infinity;
  for (const slots of layouts(sizes.length, bw, bh, gap)) {
    const order = seatByFaces(sizes, slots.map(s => ({ w: s[2], h: s[3] })));
    let c = 0.4 * (1 - slots.reduce((s, r) => s + r[2] * r[3], 0) / (bw * bh));
    order.forEach((photo, k) => {
      const p = sizes[photo], [, , w, h] = slots[k], crop = faceCrop(p.w, p.h, w, h, p.faces);
      c += (1 - (crop.sw * crop.sh) / (p.w * p.h) + 3 * faceLoss(p.w, p.h, w, h, p.faces)) / sizes.length;
    });
    if (c < cost - 0.02) { cost = c; best = order.map((index, k) => ({ index, rect: [bx + slots[k][0], by + slots[k][1], slots[k][2], slots[k][3]] })); }
  }
  return best;
}

export const DISPLAY = '"Fraunces Variable", Georgia, serif';
export async function loadPageFonts(text: string): Promise<void> {
  try { await Promise.all([document.fonts.load(`560 80px ${DISPLAY}`, `${text}Aăâîșț`), document.fonts.load(`420 40px ${DISPLAY}`, `${text}Aăâîșț`)]); } catch { /* Georgia */ }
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

function photo(ctx: CanvasRenderingContext2D, img: Img, [x, y, w, h]: Rect, r: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.clip();
  drawFaceCover(ctx, img, x, y, w, h);
  ctx.restore();
}

/** Câte dpi are de fapt poza în locul ei de pe foaie (foaia are 150 de unități pe inch). */
export function photoDpi(img: Img, [, , w, h]: Rect): number {
  const c = faceCrop(img.naturalWidth, img.naturalHeight, w, h, facesOf(img));
  return Math.min(c.sw / (w / 150), c.sh / (h / 150));
}

export interface PageSpec {
  kind: 'cover' | 'page';
  /** Titlul copertei; pe o pagină, legenda de sub poză („Martie 2026”). */
  title?: string;
  /** Rândul de sub titlu (perioada, data, vârsta). */
  sub?: string;
  /** Rândul scris de om. */
  line?: string;
  number?: number;
}

/** Desenează pagina și spune unde a pus pozele (ca omul să le poată atinge). */
export function drawAlbumPage(ctx: CanvasRenderingContext2D, imgs: readonly Img[], spec: PageSpec): Placed[] {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (spec.kind === 'cover') {
    // Fără rândul omului, poza coboară: altfel jos rămânea o fâșie goală.
    const deep = spec.line ? 1290 : 1390;
    const rect: Rect = [0, 0, PAGE_W, deep];
    if (imgs[0]) photo(ctx, imgs[0], rect, 0);
    let size = 128;
    const title = (spec.title ?? '').trim();
    do { ctx.font = `560 ${size}px ${DISPLAY}`; size -= 6; } while (size > 56 && ctx.measureText(title).width > PAGE_W - 180);
    ctx.fillStyle = INK;
    ctx.fillText(title, 90, deep + 160, PAGE_W - 180);
    let y = deep + 232;
    if (spec.sub) { ctx.font = `420 38px ${DISPLAY}`; ctx.fillStyle = SOFT; ctx.fillText(spec.sub, 90, y, PAGE_W - 180); y += 66; }
    if (spec.line) {
      ctx.font = `420 42px ${DISPLAY}`; ctx.fillStyle = INK;
      wrapText(s => ctx.measureText(s).width, spec.line, PAGE_W - 180, 2).forEach((row, i) => ctx.fillText(row, 90, y + i * 54));
    }
    return imgs[0] ? [{ index: 0, rect }] : [];
  }
  ctx.font = `420 42px ${DISPLAY}`;
  const rows = spec.line ? wrapText(s => ctx.measureText(s).width, spec.line, PAGE_W - 180, 2) : [];
  const head = spec.title ? 104 + (spec.sub ? 52 : 0) : 0;
  const bottom = 120 + head + (rows.length ? (head ? 16 : 40) + rows.length * 54 : 0);
  const placed = arrange(imgs.map(sizeOf), [90, 90, PAGE_W - 180, PAGE_H - 90 - bottom]);
  for (const p of placed) photo(ctx, imgs[p.index], p.rect, 10);
  if (spec.title) {
    let size = 66;
    do { ctx.font = `560 ${size}px ${DISPLAY}`; size -= 4; } while (size > 40 && ctx.measureText(spec.title).width > PAGE_W - 180);
    ctx.fillStyle = INK;
    ctx.fillText(spec.title, 90, PAGE_H - bottom + 80, PAGE_W - 180);
    if (spec.sub) { ctx.font = `420 36px ${DISPLAY}`; ctx.fillStyle = SOFT; ctx.fillText(spec.sub, 90, PAGE_H - bottom + 134, PAGE_W - 180); }
    ctx.font = `420 42px ${DISPLAY}`;
  }
  ctx.fillStyle = INK;
  rows.forEach((row, i) => ctx.fillText(row, 90, PAGE_H - bottom + (head ? head + 48 : 62) + i * 54));
  if (spec.number) {
    ctx.fillStyle = FAINT;
    ctx.font = `420 26px ${DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(spec.number), PAGE_W / 2, PAGE_H - 56);
    ctx.textAlign = 'left';
  }
  return placed;
}
