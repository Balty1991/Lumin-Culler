/**
 * lumin/faceCover.ts
 * Decupajul creațiilor, după fețe. Raportat pe un colaj real: tăierea din centru scotea capul
 * unui adult și fața fetiței dintr-un selfie de familie. Aici: dintr-o poză și un loc de umplut
 * iese bucata de poză care ține toți oamenii; când nu încap toți, îi ține întregi pe cei mari.
 * Logică pură (testată); fețele vin gata măsurate din analiză, nu se caută din nou.
 */
import { db } from '../core/db';

/** Cutia feței: stânga, sus, lățime, înălțime, toate 0..1 din poză. */
export type FaceBox = readonly [number, number, number, number];
export interface Crop { sx: number; sy: number; sw: number; sh: number }
export interface CropAsk {
  /** Partea de jos a locului, acoperită de text (0..1): fețele stau deasupra ei. */
  bottom?: number;
}

/** O față mult mai mică decât cea mare e un trecător din fundal: nu trage decupajul după ea. */
const PASSERBY = 0.3;

interface Span { a: number; b: number; weight: number }

/** Fețele pe o axă, cu loc pentru păr și bărbie (cutia de analiză ține doar fața). */
function spans(faces: readonly FaceBox[], size: number, vertical: boolean, air = 1): Span[] {
  const side = (f: FaceBox) => Math.sqrt(Math.max(0, f[2] * f[3]));
  const big = Math.max(0, ...faces.map(side));
  return faces.filter(f => side(f) > 0 && side(f) >= big * PASSERBY).map(f => {
    const from = vertical ? f[1] : f[0], len = vertical ? f[3] : f[2];
    const before = len * air * (vertical ? 0.3 : 0.15), after = len * air * (vertical ? 0.2 : 0.15);
    return { a: Math.max(0, from - before) * size, b: Math.min(1, from + len + after) * size, weight: side(f) };
  });
}

/** Cât din fețe rămâne în fereastra [start, start+len]; o față tăiată valorează puțin. */
function held(list: readonly Span[], start: number, len: number): number {
  let sum = 0;
  for (const s of list) {
    const inside = Math.max(0, Math.min(s.b, start + len) - Math.max(s.a, start)) / Math.max(1e-6, s.b - s.a);
    sum += s.weight * (inside > 0.995 ? 1 : inside * 0.25);
  }
  return sum;
}

/** De unde începe fereastra de lungime `win` pe o latură de lungime `size`. */
function place(list: readonly Span[], size: number, win: number, vertical: boolean, bottom: number): number {
  const slack = size - win;
  if (slack <= 0.5) return 0;
  const clamp = (v: number) => Math.max(0, Math.min(slack, v));
  // Fără fețe: pe verticală treimea de sus (cerul se taie mai puțin decât subiectul), altfel centrul.
  if (!list.length) return vertical ? slack / 3 : slack / 2;
  const free = win * (vertical ? 1 - bottom : 1);
  const a = Math.min(...list.map(s => s.a)), b = Math.max(...list.map(s => s.b));
  // Ochii stau bine puțin deasupra mijlocului; pe orizontală, la mijloc.
  const aim = vertical ? free * 0.45 : win / 2;
  if (b - a <= free) {
    // Dintre toate ferestrele care îi țin pe toți, cea mai apropiată de așezarea frumoasă.
    return clamp(Math.max(b - free, Math.min(a, (a + b) / 2 - aim)));
  }
  // Nu încap toți: ferestrele lipite de marginea câte unei fețe sunt singurele care merită încercate.
  let best = clamp((a + b) / 2 - aim), score = held(list, best, free);
  for (const s of list) {
    for (const at of [s.a, s.b - free]) {
      const v = clamp(at), h = held(list, v, free);
      if (h > score + 1e-9) { best = v; score = h; }
    }
  }
  // Pe cei rămași întregi îi centrăm, ca să nu stea lipiți de margine.
  const whole = list.filter(s => s.a >= best - 0.5 && s.b <= best + free + 0.5);
  if (whole.length) {
    const wa = Math.min(...whole.map(s => s.a)), wb = Math.max(...whole.map(s => s.b));
    const v = clamp(Math.max(wb - free, Math.min(wa, (wa + wb) / 2 - aim)));
    if (held(list, v, free) >= score - 1e-9) return v;
  }
  return best;
}

/** Bucata din poza `iw`×`ih` care umple un loc de `w`×`h`, cu oamenii în ea. */
export function faceCrop(iw: number, ih: number, w: number, h: number, faces: readonly FaceBox[] = [], ask: CropAsk = {}): Crop {
  const s = Math.max(w / iw, h / ih);
  const sw = Math.min(iw, w / s), sh = Math.min(ih, h / s);
  return {
    sx: place(spans(faces, iw, false), iw, sw, false, 0),
    sy: place(spans(faces, ih, true), ih, sh, true, ask.bottom ?? 0),
    sw, sh
  };
}

/** Cât din oameni se pierde în locul ăsta (0 = nimeni, 1 = toți). Aici fața în sine, fără părul din jur. */
export function faceLoss(iw: number, ih: number, w: number, h: number, faces: readonly FaceBox[], ask: CropAsk = {}): number {
  if (!faces.length) return 0;
  const c = faceCrop(iw, ih, w, h, faces, ask);
  const xs = spans(faces, iw, false, 0), ys = spans(faces, ih, true, 0);
  let all = 0, kept = 0;
  xs.forEach((x, i) => { all += x.weight; kept += x.weight * Math.min(held([{ ...x, weight: 1 }], c.sx, c.sw), held([{ ...ys[i], weight: 1 }], c.sy, c.sh * (1 - (ask.bottom ?? 0)))); });
  return all ? 1 - kept / all : 0;
}

/** Ce se desenează: bucata din poză și partea din loc pe care o acoperă (0..1). */
export interface Framed extends Crop { dx: number; dy: number; dw: number; dh: number }

/**
 * Decupajul, cu o ieșire pentru locurile în care nu încap toți: în loc să taie capul părinților,
 * poza se îngustează până îi ține pe toți, iar marginile rămân pentru un fundal din aceeași poză.
 */
export function faceFrame(iw: number, ih: number, w: number, h: number, faces: readonly FaceBox[] = [], ask: CropAsk = {}): Framed {
  const c = faceCrop(iw, ih, w, h, faces, ask);
  if (faceLoss(iw, ih, w, h, faces, ask) < 0.1) return { ...c, dx: 0, dy: 0, dw: 1, dh: 1 };
  const tall = w / iw > h / ih; // locul e mai lat decât poza: se taie pe verticală
  const bottom = ask.bottom ?? 0;
  const list = spans(faces, tall ? ih : iw, tall);
  const a = Math.min(...list.map(x => x.a)), b = Math.max(...list.map(x => x.b));
  if (!tall) {
    const sw = Math.min(iw, Math.max(c.sw, b - a)), k = w / sw, dh = Math.min(1, ih * k / h);
    return { sx: Math.max(0, Math.min(iw - sw, (a + b) / 2 - sw / 2)), sy: 0, sw, sh: Math.min(ih, h / k), dx: 0, dy: (1 - dh) / 2, dw: 1, dh };
  }
  const sh = Math.min(ih, Math.max(c.sh, (b - a) / (1 - bottom))), k = h / sh, dw = Math.min(1, iw * k / w);
  return { sx: 0, sy: Math.max(0, Math.min(ih - sh, a)), sw: Math.min(iw, w / k), sh, dx: (1 - dw) / 2, dy: 0, dw, dh: 1 };
}

/**
 * Care poză merge în care loc. Două poze își schimbă locul doar dacă astfel se pierd mai puține
 * fețe (selfie-ul lat nu stă în dala îngustă); altfel ordinea primită rămâne.
 */
export function seatByFaces(sizes: readonly { w: number; h: number; faces: readonly FaceBox[] }[], slots: readonly { w: number; h: number }[]): number[] {
  const n = Math.min(sizes.length, slots.length);
  const order = Array.from({ length: n }, (_, i) => i);
  const loss = (p: number, s: number) => faceLoss(sizes[p].w, sizes[p].h, slots[s].w, slots[s].h, sizes[p].faces);
  for (let round = 0; round < n; round++) {
    // Schimbul care câștigă cel mai mult, nu primul găsit: altfel locul mare primea o poză doar puțin mai bună.
    let gain = 0.05, swap: [number, number] | null = null;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const now = loss(order[i], i) + loss(order[j], j);
      if (now <= gain) continue;
      const g = now - loss(order[j], i) - loss(order[i], j);
      if (g > gain) { gain = g; swap = [i, j]; }
    }
    if (!swap) break;
    const [i, j] = swap;
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** Fețele merg împreună cu poza încărcată, ca desenul (care primește doar imaginea) să le știe. */
const known = new WeakMap<object, readonly FaceBox[]>();
export function rememberFaces<T extends object>(img: T, faces: readonly FaceBox[]): T { known.set(img, faces); return img; }
export function facesOf(img: object): readonly FaceBox[] { return known.get(img) ?? []; }

/** Fețele unei poze, din analiza de pe telefon; necitită încă sau bază închisă = fără. */
export async function readFaces(photoId: string): Promise<readonly FaceBox[]> {
  try { return (await db.analyses.get(photoId))?.faces?.map(f => f.box) ?? []; } catch { return []; }
}

const iw = (i: HTMLImageElement | ImageBitmap) => ('naturalWidth' in i ? i.naturalWidth : i.width);
const ih = (i: HTMLImageElement | ImageBitmap) => ('naturalHeight' in i ? i.naturalHeight : i.height);
export const sizeOf = (i: HTMLImageElement | ImageBitmap) => ({ w: iw(i), h: ih(i), faces: facesOf(i) });

/** Pozele așezate în locurile lor (seatByFaces), gata de desenat. */
export function seated<T extends HTMLImageElement | ImageBitmap>(imgs: readonly T[], slots: readonly { w: number; h: number }[]): T[] {
  const order = seatByFaces(imgs.map(sizeOf), slots);
  return [...order.map(i => imgs[i]), ...imgs.slice(order.length)];
}

/** Aceeași poză, atât de mică încât mărită iese estompată: fundalul de pe margini (fără `filter`, scump la filme). */
const soft = new WeakMap<object, HTMLCanvasElement>();
function backdrop(img: HTMLImageElement | ImageBitmap): HTMLCanvasElement {
  let c = soft.get(img);
  if (!c) {
    c = document.createElement('canvas');
    c.width = 12; c.height = 12;
    c.getContext('2d')?.drawImage(img, 0, 0, 12, 12);
    soft.set(img, c);
  }
  return c;
}

/** Umple locul dat cu poza, cu oamenii în cadru. `zoom` > 1 apropie, rămânând pe ei. */
export function drawFaceCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement | ImageBitmap, x: number, y: number, w: number, h: number, ask?: CropAsk, zoom = 1): void {
  const W = iw(img), H = ih(img);
  if (!W || !H) return;
  const c = faceFrame(W, H, w, h, facesOf(img), ask);
  if (c.dw < 1 || c.dh < 1) {
    ctx.drawImage(backdrop(img), 1, 1, 10, 10, x, y, w, h);
    ctx.save();
    ctx.globalAlpha *= 0.28; ctx.fillStyle = '#100d0b'; ctx.fillRect(x, y, w, h);
    ctx.restore();
  } else if (zoom !== 1) {
    const sw = c.sw / zoom, sh = c.sh / zoom;
    c.sx += (c.sw - sw) / 2; c.sy += (c.sh - sh) / 2; c.sw = sw; c.sh = sh;
  }
  ctx.drawImage(img, c.sx, c.sy, c.sw, c.sh, x + c.dx * w, y + c.dy * h, c.dw * w, c.dh * h);
}
