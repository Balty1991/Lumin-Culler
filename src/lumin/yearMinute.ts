import { weakDevice } from '../core/deviceClass';
import { extensionFor, pickFilmMimeType } from '../core/recapVideoRender';
import { getCachedThumbUrl } from '../core/thumbUrlCache';
import { loadEditable } from './sharp';
import { startStoryMusic, type MusicMood } from './storyMusic';
import { audioMimeFor } from './storyVideo';
import type { BurstFilm } from './burstFilm';
import { DISPLAY, loadPageFonts } from './albumPage';
import { drawFaceCover, faceFrame, facesOf, readFaces, rememberFaces } from './faceCover';

/**
 * lumin/yearMinute.ts
 * „Un an într-un minut” și „Filmul lunii”: pozele una după alta, pe muzică, cu data în colț și o mișcare
 * lentă spre fețe. Pozele se încarcă din mers (câteva înainte), așa că și un an întreg încape în memoria
 * telefonului. Se înregistrează în timp real: un film de 25 de secunde durează 25 de secunde.
 */
const FPS = 30;
// Raportat de două ori: „tranziția e prea rapidă”. Fiecare poză stă o secundă și
// jumătate, iar trecerea spre următoarea durează peste o jumătate de secundă; ~30 de
// zile încap într-un minut.
const HOLD = 45;   // cadre pe poză (1,5 s)
const FADE = 18;   // cadre de trecere (0,6 s)
/** Peste atât, un cadru nu mai încape în ritmul filmului: se coboară la 720p. */
const SLOW_MS = 26;

export interface MinuteOptions {
  /** Filmul lunii: titlul mare peste prima poză, cu rândul ăsta dedesubt, și fără bara anului. */
  opening?: { sub: string };
  /** Numele fișierului trimis. */
  fileName?: string;
}

/** Titlul are nevoie de încă o clipă pe prima poză; la capăt, filmul se stinge. */
const LEAD = 36, TAIL = 24;
/** Cât ține filmul, în secunde: exact numărul de cadre, nu o estimare. */
export const minuteSeconds = (photos: number, opening = false) => Math.round((photos * (HOLD + FADE) + (opening ? LEAD + TAIL : 0)) / FPS);

const ease = (x: number) => x * x * (3 - 2 * x);

/** Poza, împreună cu fețele ei: cadrul vertical ține oamenii, nu centrul. */
async function withFaces(id: string, load: Promise<HTMLImageElement | null>): Promise<HTMLImageElement | null> {
  const [img, faces] = await Promise.all([load, readFaces(id)]);
  return img && rememberFaces(img, faces);
}

/** Fereastra de final: apropiată de fețe cât să rămână întregi, cu aer în jur. Logică pură (testată). */
export function closeUp(crop: { sx: number; sy: number; sw: number; sh: number }, w: number, h: number, faces: readonly (readonly [number, number, number, number])[]): { sx: number; sy: number; sw: number; sh: number } {
  const big = Math.max(0, ...faces.map(f => f[2] * f[3]));
  // Cei din cadru și nu trecătorii din fundal (aceeași regulă ca la decupaj: sub o treime din latura feței mari).
  const list = faces.filter(f => f[2] * f[3] >= big * 0.09).map(f => ({ a: f[0] * w, b: (f[0] + f[2]) * w, c: f[1] * h, d: (f[1] + f[3]) * h }))
    .filter(f => f.b > crop.sx && f.a < crop.sx + crop.sw && f.d > crop.sy && f.c < crop.sy + crop.sh);
  if (!list.length) return { sx: crop.sx + crop.sw * 0.035, sy: crop.sy + crop.sh * 0.035, sw: crop.sw * 0.93, sh: crop.sh * 0.93 };
  const a = Math.min(...list.map(f => f.a)), b = Math.max(...list.map(f => f.b)), c = Math.min(...list.map(f => f.c)), d = Math.max(...list.map(f => f.d));
  const k = Math.min(1, Math.max(1 / 1.18, ((b - a) * 1.3) / crop.sw, ((d - c) * 1.6) / crop.sh));
  const sw = crop.sw * k, sh = crop.sh * k;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  return { sx: clamp((a + b) / 2 - sw / 2, crop.sx, crop.sx + crop.sw - sw), sy: clamp((c + d) / 2 - sh * 0.45, crop.sy, crop.sy + crop.sh - sh), sw, sh };
}

/** O poză, la momentul `t` (0..1) al mișcării ei. `out`: pornește de aproape și se depărtează. */
function drawMoving(ctx: CanvasRenderingContext2D, img: HTMLImageElement, W: number, H: number, t: number, out: boolean): void {
  const w = img.naturalWidth, h = img.naturalHeight, c = faceFrame(w, h, W, H, facesOf(img)), p = out ? 1 - t : t;
  if (c.dw < 1 || c.dh < 1) {
    // Nu încap toți: poza rămâne întreagă pe fundalul ei și doar se așază, fără să taie pe cineva la capăt.
    const z = 1.04 - 0.04 * p;
    ctx.save();
    ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2);
    drawFaceCover(ctx, img, 0, 0, W, H);
    ctx.restore();
    return;
  }
  const to = closeUp(c, w, h, facesOf(img)), mix = (a: number, b: number) => a + (b - a) * p;
  ctx.drawImage(img, mix(c.sx, to.sx), mix(c.sy, to.sy), mix(c.sw, to.sw), mix(c.sh, to.sh), 0, 0, W, H);
}

/** Așteaptă, dar nu și după „Oprește”. */
const pause = (ms: number, signal?: AbortSignal) => new Promise<void>(done => {
  if (signal?.aborted) { done(); return; }
  const end = () => { clearTimeout(id); signal?.removeEventListener('abort', end); done(); };
  const id = setTimeout(end, ms);
  signal?.addEventListener('abort', end);
});

export async function makeYearMinute(
  items: { id: string; at: number }[],
  label: (at: number) => string,
  title: string,
  music: 'none' | MusicMood,
  onProgress?: (f: number) => void,
  /** Oprit de om: filmul neterminat se aruncă. */
  signal?: AbortSignal,
  { opening, fileName }: MinuteOptions = {}
): Promise<BurstFilm | null> {
  const mime = pickFilmMimeType();
  if (!mime || items.length < 2) return null;
  let weak = await weakDevice();
  await loadPageFonts(title);
  const per = HOLD + FADE;
  const lead = opening ? LEAD : 0, tail = opening ? TAIL : 0, total = items.length * per + lead + tail;
  const side = () => (weak ? 1280 : 2048);

  /** Un cadru: același desen pentru fișier și pentru previzualizare. */
  const drawFrame = (ctx: CanvasRenderingContext2D, W: number, H: number, n: number, pick: (i: number) => HTMLImageElement | null) => {
    const m = Math.max(0, n - lead), i = Math.min(items.length - 1, Math.floor(m / per)), f = m - i * per;
    const img = pick(i), next = i + 1 < items.length ? pick(i + 1) : null;
    const span = per + FADE, slow = i === 0 ? lead : 0;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#100d0b'; ctx.fillRect(0, 0, W, H);
    if (img) drawMoving(ctx, img, W, H, Math.min(1, ((i === 0 ? n : f) + (i ? FADE : 0)) / (span + slow)), i % 3 === 2);
    const x = f >= HOLD ? ease(Math.min(1, (f - HOLD + 1) / (FADE + 1))) : 0;
    if (next && x) { ctx.globalAlpha = x; drawMoving(ctx, next, W, H, (f - HOLD) / span, (i + 1) % 3 === 2); ctx.globalAlpha = 1; }
    const g = ctx.createLinearGradient(0, H * 0.76, 0, H);
    g.addColorStop(0, 'rgba(16,13,11,0)'); g.addColorStop(1, 'rgba(16,13,11,.72)');
    ctx.fillStyle = g; ctx.fillRect(0, H * 0.76, W, H * 0.24);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const X = W * 0.07;
    // Data intră după ce titlul a plecat.
    const intro = opening ? 1 - ease(Math.max(0, Math.min(1, (n - lead - HOLD + 34) / 16))) : 0;
    const date = (at: number, alpha: number) => {
      if (alpha <= 0) return;
      ctx.globalAlpha = alpha; ctx.fillStyle = '#fbf3ea'; ctx.font = `560 ${Math.round(W * 0.062)}px ${DISPLAY}`;
      ctx.fillText(label(at), X, H * 0.93);
    };
    const swap = next && x && label(items[i].at) !== label(items[i + 1].at);
    date(items[i].at, (1 - intro) * (swap ? 1 - x : 1));
    if (swap) date(items[i + 1].at, x);
    ctx.globalAlpha = 1 - intro;
    ctx.fillStyle = 'rgba(251,243,234,.78)'; ctx.font = `420 ${Math.round(W * 0.034)}px ${DISPLAY}`;
    ctx.fillText(title, X, H * 0.93 + W * 0.055, W * 0.86);
    ctx.globalAlpha = 1;
    if (opening && intro > 0) {
      ctx.globalAlpha = intro * 0.5; ctx.fillStyle = '#100d0b'; ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = intro * ease(Math.min(1, (n + 1) / 12)); ctx.textAlign = 'center'; ctx.fillStyle = '#fbf3ea';
      let size = W * 0.13;
      do { ctx.font = `560 ${Math.round(size)}px ${DISPLAY}`; size *= 0.94; } while (size > W * 0.05 && ctx.measureText(title).width > W * 0.86);
      ctx.fillText(title, W / 2, H * 0.5, W * 0.9);
      ctx.fillStyle = '#ec5a6f'; ctx.fillRect(W / 2 - W * 0.035, H * 0.5 + W * 0.05, W * 0.07, Math.max(3, W * 0.004));
      ctx.fillStyle = 'rgba(251,243,234,.86)'; ctx.font = `420 ${Math.round(W * 0.04)}px ${DISPLAY}`;
      ctx.fillText(opening.sub, W / 2, H * 0.5 + W * 0.125, W * 0.9);
      ctx.textAlign = 'left'; ctx.globalAlpha = 1;
    }
    if (!opening) {
      // Bara anului: cât a trecut.
      const y = H * 0.93 + W * 0.085;
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(X, y, W * 0.86, 6 * W / 1080);
      ctx.fillStyle = '#ec5a6f'; ctx.fillRect(X, y, W * 0.86 * Math.min(1, n / total), 6 * W / 1080);
    }
    if (tail && n > total - tail) { ctx.globalAlpha = ease((n - total + tail) / tail); ctx.fillStyle = '#100d0b'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  };

  const ready = new Map<number, HTMLImageElement | null>(), loading = new Map<number, Promise<void>>();
  const get = (i: number): Promise<void> => {
    if (i < 0 || i >= items.length || ready.has(i)) return Promise.resolve();
    let p = loading.get(i);
    if (!p) {
      p = withFaces(items[i].id, loadEditable(items[i].id, side()).then(r => r?.img ?? null)).catch(() => null).then(img => { ready.set(i, img); loading.delete(i); });
      loading.set(i, p);
    }
    return p;
  };
  const canvas = document.createElement('canvas');
  const size = (w: number) => { canvas.width = w; canvas.height = Math.round(w * 16 / 9 / 2) * 2; };
  size(weak ? 720 : 1080);
  let rec: MediaRecorder | null = null, stream: MediaStream | null = null, m: ReturnType<typeof startStoryMusic> = null;
  let awake: { release(): Promise<void> } | null = null;
  try {
    const ctx = canvas.getContext('2d')!;
    // Primele poze gata înainte de pornire.
    await Promise.all([get(0), get(1), get(2)]);
    if (signal?.aborted) return null;
    const pick = (i: number) => ready.get(i) ?? null;
    if (!weak) {
      // Proba: câteva cadre de trecere, cele mai grele. Dacă telefonul nu ține ritmul la 1080, filmul iese la 720, dar curge.
      const t = performance.now();
      for (let k = 0; k < 5; k++) { drawFrame(ctx, canvas.width, canvas.height, lead + HOLD + 4 + k, pick); ctx.getImageData(0, 0, 1, 1); }
      if ((performance.now() - t) / 5 > SLOW_MS) { weak = true; size(720); }
    }
    const W = canvas.width, H = canvas.height;
    ctx.imageSmoothingQuality = 'high';
    drawFrame(ctx, W, H, 0, pick);
    const withAudio = music !== 'none' ? audioMimeFor(mime) : null;
    m = withAudio && music !== 'none' ? startStoryMusic(total * 1000 / FPS + 600, { mood: music }) : null;
    const video = canvas.captureStream(FPS);
    stream = m ? new MediaStream([...video.getVideoTracks(), m.track]) : video;
    const used = m ? withAudio! : mime;
    // Ecranul nu se stinge cât se face filmul: înregistrarea merge în timp real.
    try { awake = await (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen') ?? null; } catch { /* fără */ }
    rec = new MediaRecorder(stream, { mimeType: used, videoBitsPerSecond: opening ? (W < 1080 ? 6_000_000 : 10_000_000) : 16_000_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise<void>(res => { rec!.onstop = () => res(); });
    rec.start();
    let t0 = performance.now(), shown = -1;
    while (shown < total - 1 && !signal?.aborted) {
      const i = Math.floor(Math.max(0, shown + 1 - lead) / per);
      const stop = performance.now();
      // Aplicația ascunsă sau o poză neîncărcată: înregistrarea stă pe loc, nu pierde cadre.
      if (document.hidden || !ready.has(i) || (i + 1 < items.length && !ready.has(i + 1))) {
        if (rec.state === 'recording') rec.pause();
        await Promise.all([get(i), get(i + 1)]);
        while (document.hidden && !signal?.aborted) await pause(200, signal);
        if (rec.state === 'paused') rec.resume();
        t0 += performance.now() - stop;
      }
      void get(i + 2);
      for (const k of [...ready.keys()]) if (k < i) ready.delete(k);
      // Cadrul la care ar trebui să fim acum: un telefon încet sare cadre, filmul nu se lungește.
      const n = Math.min(total - 1, Math.max(shown + 1, Math.floor((performance.now() - t0) * FPS / 1000)));
      drawFrame(ctx, W, H, n, k => ready.get(k) ?? null);
      shown = n;
      if (n % 6 === 0) onProgress?.(n / total);
      await pause(Math.max(0, t0 + (n + 1) * 1000 / FPS - performance.now()), signal);
    }
    rec.stop();
    await done;
    if (signal?.aborted) return null;
    onProgress?.(1);

    // Previzualizarea din aplicație: la claritate plină, ca fișierul (raportat: „pozele nu
    // au claritate în video” — înainte se vedeau miniaturile). Pozele se încarcă din mers,
    // câteva înainte, iar cele trecute se eliberează; miniatura doar cât nu e gata cea clară.
    const thumbs: (HTMLImageElement | null)[] = await Promise.all(items.map(it => getCachedThumbUrl(it.id).then(u => {
      if (!u) return null;
      const im = new Image(); im.src = u;
      return withFaces(it.id, im.decode().then(() => im));
    }).catch(() => null)));
    return {
      blob: new Blob(chunks, { type: used.split(';')[0] }), ext: extensionFor(used), music: m ? music : 'none',
      fps: FPS, width: W, height: H, count: total, fileName,
      draw: (c, k) => {
        const n = k % total, i = Math.min(items.length - 1, Math.floor(Math.max(0, n - lead) / per));
        void get(i); void get((i + 1) % items.length); void get((i + 2) % items.length);
        for (const j of [...ready.keys()]) if (j < i && !(i > items.length - 3 && j < 2)) ready.delete(j);
        c.imageSmoothingQuality = 'high';
        drawFrame(c, c.canvas.width, c.canvas.height, n, j => ready.get(j) ?? thumbs[j] ?? null);
      }
    };
  } finally {
    if (rec && rec.state !== 'inactive') rec.stop();
    stream?.getTracks().forEach(t => t.stop());
    m?.stop();
    void awake?.release().catch(() => undefined);
    canvas.width = 0; canvas.height = 0;
    if (signal?.aborted) ready.clear();
  }
}
