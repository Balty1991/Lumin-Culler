import { frameOpacity, frameScale, planRecapVideo, type RecapPlan } from '../core/recapVideo';
import { extensionFor, pickFilmMimeType as pickMimeType } from '../core/recapVideoRender';
import { startStoryMusic } from './storyMusic';
import { getCachedPreviewUrl } from '../core/previewUrlCache';
import { loadGeo } from './sortFit';
import { shotOf, type Shot } from './storyMotion';
import { canSharpen, peekSharpUrl, SCREEN_SIZE, sharpUrl } from './sharp';

/** Poza din film: clară (Android, 1600 px), altfel preview-ul salvat. */
const FILM_SIZE = 1600;
async function frameUrl(id: string): Promise<string | null> {
  // Copia clară, cerută de două ori, apoi cea de ecran; preview-ul (adesea mic) doar la urmă.
  if (canSharpen()) {
    const sharp = (await sharpUrl(id, FILM_SIZE)) ?? (await sharpUrl(id, FILM_SIZE)) ?? peekSharpUrl(id, SCREEN_SIZE);
    if (sharp) return sharp;
  }
  return getCachedPreviewUrl(id);
}

/**
 * lumin/storyVideo.ts
 * Povestea zilei (sau a săptămânii) ca film scurt, vertical, gata de pus pe
 * story: titlul la început, fiecare poză cu mișcare lentă și trecere moale în
 * următoarea, fundalul umplut cu aceeași poză, estompată. Totul pe telefon.
 *
 * Ritmul și trecerile sunt cele din core/recapVideo.ts (aceleași reguli ca la
 * clipul vechi); aici se schimbă doar cadrul (9:16) și se adaugă titlul.
 */
export const STORY_W = 1080;
export const STORY_H = 1920;
const TITLE_MS = 1600;
const OUTRO_MS = 1100;
/** Cât ține un film: pe story, peste ~25 s nu se mai uită nimeni. */
const MAX_MS = 24_000;

/** Sub atâtea poze nu e o poveste. */
export const MIN_STORY_PHOTOS = 3;

export interface StoryInput { ids: string[]; title: string; subtitle: string; /** Gratuit: finalul cu „Cherrypic”; Pro: fără. */ branded?: boolean }

export function planStory(ids: string[]): RecapPlan | null {
  return planRecapVideo(ids, MAX_MS - TITLE_MS - OUTRO_MS);
}

type Img = HTMLImageElement;

function load(url: string): Promise<Img> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('poza nu s-a putut încărca'));
    img.src = url;
  });
}

const backdrops = new WeakMap<Img, HTMLCanvasElement>();
function backdropOf(img: Img): HTMLCanvasElement {
  let c = backdrops.get(img);
  if (c) return c;
  c = document.createElement('canvas');
  const scale = 40 / Math.max(img.naturalWidth, img.naturalHeight);
  c.width = Math.max(1, Math.round(img.naturalWidth * scale));
  c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const x = c.getContext('2d');
  if (x) {
    x.filter = 'brightness(0.55)';
    x.drawImage(img, 0, 0, c.width, c.height);
  }
  backdrops.set(img, c);
  return c;
}

/** Aceeași regie ca povestea de pe ecran: banda cea mai înaltă în care încap oamenii, apropiată de fețele lor. */
function drawPhoto(ctx: CanvasRenderingContext2D, img: Img, scale: number, alpha: number, shot: Shot) {
  const w = img.naturalWidth, h = img.naturalHeight;
  // Fundal: aceeași poză, mărită până acoperă, estompată și întunecată.
  ctx.globalAlpha = alpha;
  const bandH = STORY_H * shot.height, bandY = STORY_H * shot.top;
  const cover = Math.max(STORY_W / w, STORY_H / h) * 1.1;
  // Estomparea: din aceeași poză micșorată foarte mult (o dată, apoi din memorie)
  // și mărită înapoi — arată ca un blur, fără un filtru greu la fiecare cadru.
  if (shot.height < .999) ctx.drawImage(backdropOf(img), (STORY_W - w * cover) / 2, (STORY_H - h * cover) / 2, w * cover, h * cover);
  const k = Math.max(STORY_W / w, bandH / h);
  // Bucata din poză care se vede: decupajul benzii, strâns spre punctul de interes.
  const sw = STORY_W / k / scale, sh = bandH / k / scale;
  const sx = (w - STORY_W / k) * shot.x / 100 + (STORY_W / k - sw) * shot.ox / 100;
  const sy = (h - bandH / k) * shot.y / 100 + (bandH / k - sh) * shot.oy / 100;
  ctx.drawImage(img, sx, sy, sw, sh, 0, bandY, STORY_W, bandH);
  ctx.globalAlpha = 1;
}

function drawText(ctx: CanvasRenderingContext2D, title: string, subtitle: string, alpha: number, y: number) {
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,.45)';
  ctx.shadowBlur = 24;
  ctx.font = '560 88px "Fraunces Variable", Georgia, serif';
  ctx.fillText(title, STORY_W / 2, y, STORY_W - 120);
  ctx.font = '500 40px "Inter Variable", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,.82)';
  ctx.fillText(subtitle, STORY_W / 2, y + 70, STORY_W - 120);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}

/** Același format, cu sunet (AAC în mp4, Opus în webm), dacă telefonul îl poate înregistra. */
export function audioMimeFor(video: string): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = video.startsWith('video/mp4')
    ? [`${video},mp4a.40.2`, 'video/mp4;codecs=avc1,mp4a.40.2']
    : [video.includes('codecs=') ? `${video},opus` : 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus'];
  return candidates.find(t => MediaRecorder.isTypeSupported(t)) ?? null;
}

/** Face filmul. Rulează în timp real (MediaRecorder înregistrează un flux), deci are progres și anulare. */
export async function renderStory(
  input: StoryInput,
  onProgress?: (fraction: number) => void,
  isCancelled?: () => boolean,
  /** `canvas`: desenează pe acesta (îl vezi pe ecran cât se face); `record: false`: doar redare, fără fișier. */
  opts: { canvas?: HTMLCanvasElement; record?: boolean } = {}
): Promise<{ blob: Blob; ext: string } | null> {
  const record = opts.record !== false;
  const plan = planStory(input.ids);
  const mimeType = pickMimeType();
  if (!plan || !mimeType) return null;
  // Pozele clare se pregătesc toate (fișiere în cache), dar se ȚIN decodate doar
  // cele din scena curentă și următoarea: 16 poze mari deodată ar umple memoria.
  const urls = await Promise.all(plan.frames.map(f => frameUrl(f.id)));
  const images: (Img | null)[] = plan.frames.map(() => null);
  const loading = new Set<number>();
  const ensure = (i: number) => {
    if (i < 0 || i >= urls.length || images[i] || loading.has(i) || !urls[i]) return Promise.resolve();
    loading.add(i);
    return load(urls[i]!).then(img => { images[i] = img; }, () => {}).finally(() => loading.delete(i));
  };
  const geos = await Promise.all(plan.frames.map(f => loadGeo(f.id).catch(() => null)));
  // Dimensiunile imaginii chiar încărcate au ultimul cuvânt (rotiri, decupaje): atunci, fără fețe.
  const shotFor = (i: number, img: Img): Shot => {
    const aspect = img.naturalWidth / img.naturalHeight, g = geos[i];
    return shotOf(g && Math.abs(g.aspect / aspect - 1) < 0.02 ? g : { aspect, faces: [] }, STORY_W, STORY_H);
  };
  await Promise.all([ensure(0), ensure(1), document.fonts?.load('560 88px "Fraunces Variable"').catch(() => [])]);

  const canvas = opts.canvas ?? document.createElement('canvas');
  canvas.width = STORY_W;
  canvas.height = STORY_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const total = TITLE_MS + plan.totalMs + OUTRO_MS;
  // Cu muzică, când telefonul poate înregistra și sunet în același fișier.
  const withAudio = record ? audioMimeFor(mimeType) : null;
  const music = withAudio ? startStoryMusic(total) : null;
  const stream = record ? (music ? new MediaStream([...canvas.captureStream(plan.fps).getVideoTracks(), music.track]) : canvas.captureStream(plan.fps)) : null;
  const recorder = stream ? new MediaRecorder(stream, { mimeType: music ? withAudio! : mimeType, videoBitsPerSecond: 16_000_000 }) : null;
  const chunks: Blob[] = [];
  const done = new Promise<Blob>((resolve, reject) => {
    if (!recorder) { resolve(new Blob()); return; }
    recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error('înregistrarea a eșuat'));
  });

  recorder?.start();
  const started = performance.now();
  await new Promise<void>(resolve => {
    const tick = () => {
      const t = performance.now() - started;
      if (t >= total || isCancelled?.()) { resolve(); return; }
      ctx.fillStyle = '#0b0b10';
      ctx.fillRect(0, 0, STORY_W, STORY_H);
      const pt = Math.min(plan.totalMs - 1, Math.max(0, t - TITLE_MS));
      let cur = 0;
      for (let i = 0; i < plan.frames.length; i++) if (plan.frames[i].startMs <= pt) cur = i;
      void ensure(cur + 1);
      void ensure(cur + 2);
      for (let i = 0; i < cur - 1; i++) images[i] = null; // trecute: memoria se eliberează
      for (let i = plan.frames.length - 1; i >= 0; i--) {
        const img = images[i];
        if (!img) continue;
        // Prima poză stă deja sub titlu; ultima rămâne sub final.
        const a = frameOpacity(plan, i, pt);
        if (a > 0) drawPhoto(ctx, img, 1 + (frameScale(plan, i, pt) - 1) * 1.8, a, shotFor(i, img));
      }
      if (t < TITLE_MS + 400) {
        const a = t < TITLE_MS ? 1 : 1 - (t - TITLE_MS) / 400;
        ctx.fillStyle = `rgba(0,0,0,${0.35 * a})`;
        ctx.fillRect(0, 0, STORY_W, STORY_H);
        drawText(ctx, input.title, input.subtitle, a, STORY_H * 0.46);
      }
      if (t > total - OUTRO_MS) {
        const a = Math.min(1, (t - (total - OUTRO_MS)) / 500);
        ctx.fillStyle = `rgba(0,0,0,${0.55 * a})`;
        ctx.fillRect(0, 0, STORY_W, STORY_H);
        drawText(ctx, input.branded === false ? input.title : 'Cherrypic', input.subtitle, a, STORY_H * 0.5);
      }
      onProgress?.(Math.min(1, t / total));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  recorder?.stop();
  stream?.getTracks().forEach(tr => tr.stop());
  music?.stop();
  if (isCancelled?.() || !record) { if (!record && !isCancelled?.()) return { blob: new Blob(), ext: '' }; return null; }
  return { blob: await done, ext: extensionFor(mimeType) };
}
