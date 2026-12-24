import { flushSync } from 'react-dom';
import './v40-wow.css';

/**
 * lumin/viewTransition.ts
 * Poza „zboară” din locul ei până pe tot ecranul și înapoi (FLIP). O copie a miniaturii crește
 * peste pagină, iar poza adevărată apare dedesubt gata așezată: nu e scalată niciodată ea însăși
 * (pe unele telefoane rămânea desenată la mărimea mică, neclară sau pe bucăți).
 *
 * Doar `transform` și `opacity`: cadrul exterior taie, cel interior îl compensează, deci poza nu se
 * turtește cât trece de la decupajul dalei la poza întreagă. Copia nu prinde atingeri: pagina
 * răspunde imediat, iar o atingere nouă în timpul zborului îl ia de unde a ajuns. (Până la 4.0 aici
 * erau View Transitions: blocau atingerile cât țineau și porneau din poza paginii, nu de sub deget.)
 */
const OPEN_MS = 320;
const CLOSE_MS = 300;
const STEPS = 20;

export type Rect = { x: number; y: number; w: number; h: number };
/** Cum se vede o poză acum: fereastra prin care se vede și poza întreagă, ambele în pixeli de ecran. */
export interface Pose { box: Rect; img: Rect; radius: number }
interface Source { el: HTMLImageElement; id: string | null }

let tapped: { el: HTMLImageElement; at: number } | null = null;
let pending: { src: Source; at: number } | null = null;
let opener: Source | null = null;
let live: { layer: HTMLElement; frame: HTMLElement; inner: HTMLElement; stop: () => void } | null = null;

const idOf = (el: HTMLElement) => el.dataset.photoId ?? el.dataset.photoFull ?? null;

if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', e => {
    // Peste poză stau adesea umbra, steaua sau „+14”: poza de sub deget e tot ea.
    const host = (e.target as Element | null)?.closest?.('button, [role="button"], figure');
    const direct = (e.target as Element | null)?.closest?.('img');
    const under = direct ?? (host ? document.elementsFromPoint?.(e.clientX, e.clientY).find(x => x instanceof HTMLImageElement && host.contains(x)) ?? host.querySelector('img:only-of-type') : null);
    tapped = under instanceof HTMLImageElement ? { el: under, at: Date.now() } : null;
  }, { capture: true, passive: true });
}

export function canAnimate(): boolean {
  if (typeof document === 'undefined' || typeof document.body.animate !== 'function') return false;
  try { return !matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; }
}

const share = (v: string | undefined, d: number) => (v?.endsWith('%') ? parseFloat(v) / 100 : d);

/** Poza dintr-un `<img>` (cover sau contain, cu `object-position`), tăiată de butonul în care stă. */
export function poseOf(el: HTMLImageElement): Pose | null {
  const r = el.getBoundingClientRect();
  const nw = el.naturalWidth, nh = el.naturalHeight;
  if (!(r.width > 4 && r.height > 4 && nw > 0 && nh > 0)) return null;
  const css = getComputedStyle(el);
  const contain = css.objectFit === 'contain' || css.objectFit === 'scale-down';
  const k = contain ? Math.min(r.width / nw, r.height / nh) : Math.max(r.width / nw, r.height / nh);
  const [px, py] = css.objectPosition.split(' ');
  const img = { x: r.left + (r.width - nw * k) * share(px, .5), y: r.top + (r.height - nh * k) * share(py, .5), w: nw * k, h: nh * k };
  const host = el.closest<HTMLElement>('button, figure, .v38p-face, .lx-viewer-photo, .v40-shot');
  const c = host?.getBoundingClientRect() ?? r;
  const x = Math.max(r.left, c.left, img.x), y = Math.max(r.top, c.top, img.y);
  const box = { x, y, w: Math.min(r.right, c.right, img.x + img.w) - x, h: Math.min(r.bottom, c.bottom, img.y + img.h) - y };
  if (box.w < 4 || box.h < 4) return null;
  const radius = Math.max(parseFloat(css.borderTopLeftRadius) || 0, host && host !== el ? parseFloat(getComputedStyle(host).borderTopLeftRadius) || 0 : 0);
  return { box, img, radius };
}

/** Cât din fereastră e pe ecran (0..1). */
function onScreen(b: Rect): number {
  const w = Math.min(innerWidth, b.x + b.w) - Math.max(0, b.x), h = Math.min(innerHeight, b.y + b.h) - Math.max(0, b.y);
  return w <= 0 || h <= 0 ? 0 : (w * h) / (b.w * b.h);
}

/** Dala chiar se vede: nu e sub altă foaie, sub titlul lipit sus sau sub bara de jos. */
function uncovered(el: HTMLImageElement, b: Rect): boolean {
  const hit = document.elementFromPoint?.(Math.max(1, Math.min(innerWidth - 2, b.x + b.w / 2)), Math.max(1, Math.min(innerHeight - 2, b.y + b.h / 2)));
  const host = el.closest('button, figure, .v38p-card-hero, .v38p-look-hero, .v38-hero') ?? el;
  return !!hit && (host.contains(hit) || (hit.closest('.v38-hero') !== null && hit.closest('.v38-hero') === el.closest('.v38-hero')));
}

/** Locul pozei în pagină. `reveal`: aduce dala pe ecran dacă ai trecut între timp la altă poză. */
function findTile(id: string, reveal: boolean): Source | null {
  const key = CSS.escape(id);
  const all = Array.from(document.querySelectorAll<HTMLImageElement>(`img[data-photo-id="${key}"], img[data-photo-full="${key}"]`))
    .filter(el => !el.closest('.lx-viewer, .v40-story') && el.getClientRects().length > 0);
  if (opener?.id === id && all.includes(opener.el)) { all.splice(all.indexOf(opener.el), 1); all.unshift(opener.el); }
  let best: HTMLImageElement | null = null, size = 0;
  for (const el of all) {
    const p = poseOf(el);
    if (!p || onScreen(p.box) < .35 || !uncovered(el, p.box)) continue;
    if (el === opener?.el) return { el, id };
    if (p.box.w * p.box.h > size) { best = el; size = p.box.w * p.box.h; }
  }
  if (best) return { el: best, id };
  const far = reveal ? all.find(el => el.closest('.lx-bento, .lx-wall-month')) : undefined;
  if (!far) return null;
  far.closest('button')?.scrollIntoView({ block: 'center', behavior: 'instant' });
  const p = poseOf(far);
  return p && onScreen(p.box) > .35 ? { el: far, id } : null;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRect = (a: Rect, b: Rect, t: number): Rect => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: mix(a.w, b.w, t), h: mix(a.h, b.h, t) });

/** Drumul dintre două poziții, ca transformări pentru cadru și pentru poza din el. */
export function flightFrames(from: Pose, to: Pose, W: number, H: number, zoom = 1): { frame: Keyframe[]; inner: Keyframe[] } {
  const frame: Keyframe[] = [], inner: Keyframe[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = 1 - (1 - i / STEPS) ** 3;
    const b = mixRect(from.box, to.box, t), m = mixRect(from.img, to.img, t);
    const ax = b.w / W, ay = b.h / H;
    frame.push({ transform: `translate(${b.x / zoom}px, ${b.y / zoom}px) scale(${ax / zoom}, ${ay / zoom})` });
    inner.push({ transform: `translate(${(m.x - b.x) / ax}px, ${(m.y - b.y) / ay}px) scale(${m.w / W / ax}, ${m.h / H / ay})` });
  }
  return { frame, inner };
}

function fly(src: string, from: Pose, to: Pose, ms: number, opts: { shade?: number; leave?: boolean } = {}): { done: Promise<boolean>; fade: () => void } {
  live?.stop();
  const big = to.img.w >= from.img.w ? to.img : from.img;
  const W = Math.round(big.w), H = Math.round(big.h);
  const layer = document.createElement('div');
  layer.className = 'v40-fly';
  layer.setAttribute('aria-hidden', 'true');
  const frame = document.createElement('div'), inner = document.createElement('img');
  inner.src = src; inner.alt = ''; inner.decoding = 'sync'; inner.draggable = false;
  for (const el of [frame, inner]) { el.style.width = `${W}px`; el.style.height = `${H}px`; }
  // Colțurile dalei, potrivite la mărimea ei; la capătul mare le ascunde trecerea spre poza adevărată.
  const small = to.img.w >= from.img.w ? from : to;
  if (small.radius) frame.style.borderRadius = `${small.radius * W / small.box.w}px / ${small.radius * H / small.box.h}px`;
  frame.append(inner);
  if (opts.shade) {
    const shade = document.createElement('i');
    layer.append(shade);
    shade.animate([{ opacity: opts.shade }, { opacity: 0 }], { duration: ms * .8, easing: 'ease-out', fill: 'both' });
  }
  layer.append(frame);
  document.body.append(layer);
  // „Text mare” e `zoom` pe pagină: pixelii de ecran nu mai sunt pixelii stratului.
  const zoom = layer.clientWidth ? layer.getBoundingClientRect().width / layer.clientWidth || 1 : 1;
  const k = flightFrames(from, to, W, H, zoom);
  const run = frame.animate(k.frame, { duration: ms, fill: 'both' });
  inner.animate(k.inner, { duration: ms, fill: 'both' });
  if (opts.leave) frame.animate([{ opacity: 1 }, { opacity: 1, offset: .45 }, { opacity: 0 }], { duration: ms, fill: 'both' });
  const me = { layer, frame, inner, stop: () => { layer.remove(); if (live === me) live = null; settle(false); } };
  live = me;
  let settle: (ok: boolean) => void = () => {};
  const done = new Promise<boolean>(resolve => {
    settle = resolve;
    run.onfinish = () => resolve(true);
    // Fila ascunsă la mijloc: nimic nu rămâne agățat peste ecran.
    setTimeout(() => resolve(true), ms + 400);
  });
  return {
    done,
    fade: () => {
      if (live === me) live = null;
      layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: 'both' }).onfinish = () => layer.remove();
      setTimeout(() => layer.remove(), 400);
    }
  };
}

/** Poziția copiei în zbor, ca o închidere la jumătatea deschiderii să pornească de acolo. */
function livePose(): Pose | null {
  if (!live) return null;
  const b = live.frame.getBoundingClientRect(), m = live.inner.getBoundingClientRect();
  return { box: { x: b.left, y: b.top, w: b.width, h: b.height }, img: { x: m.left, y: m.top, w: m.width, h: m.height }, radius: 0 };
}

/** Deschide poza mare; vizualizatorul cheamă `landPhoto` când e montat și poza pleacă din locul ei. */
export function openWithTransition(update: () => void, photoId?: string, from?: HTMLElement | null): void {
  pending = null; opener = null;
  if (canAnimate() && photoId) {
    const el = from?.querySelector('img') ?? (tapped && Date.now() - tapped.at < 1500 ? tapped.el : null);
    const src = el && idOf(el) === photoId ? { el, id: photoId } : findTile(photoId, false);
    if (src) { pending = { src, at: Date.now() }; opener = src; }
  }
  update();
}

/**
 * Vizualizatorul e montat: poza zboară din dală până la locul ei. Întoarce `null` când n-are de unde
 * (atunci apare simplu), altfel promisiunea aterizării. `into`: poza așezată altfel decât întreagă (povestea).
 */
export function landPhoto(photo: HTMLElement, stage: HTMLElement, into?: HTMLImageElement): Promise<void> | null {
  const p = pending;
  pending = null;
  if (!p || Date.now() - p.at > 2500 || !p.src.el.isConnected) return null;
  const from = poseOf(p.src.el);
  if (!from || onScreen(from.box) < .35) return null;
  const s = stage.getBoundingClientRect(), ratio = from.img.w / from.img.h;
  const w = ratio > s.width / s.height ? s.width : s.height * ratio, h = w / ratio;
  const full = { x: s.left + (s.width - w) / 2, y: s.top + (s.height - h) / 2, w, h };
  const flight = fly(p.src.el.currentSrc || p.src.el.src, from, (into && poseOf(into)) ?? { box: full, img: full, radius: 0 }, OPEN_MS);
  const tile = p.src.el;
  tile.style.visibility = 'hidden';
  photo.style.animation = 'none';
  photo.style.opacity = '0';
  return flight.done.then(async landed => {
    tile.style.visibility = '';
    photo.style.opacity = '';
    if (!landed) return;
    const img = photo.querySelector('img');
    await Promise.race([img?.decode?.().catch(() => undefined), new Promise(r => setTimeout(r, 160))]);
    flight.fade();
  });
}

/** Un deget pe poză cât încă zboară: poza e deja a lui, copia dispare. */
export function endFlight(): void { live?.stop(); }

/** Închide poza mare: se întoarce în dala ei, de unde era (și de sub deget, la tragere). */
export function closeWithTransition(update: () => void, photoId?: string): void {
  const photo = document.querySelector<HTMLElement>('.v40-story .v40-slide.on, .lx-viewer .lx-viewer-photo');
  const img = photo?.querySelector('img');
  const flying = livePose();
  const from = flying ?? (img ? poseOf(img) : null);
  if (!photoId || !from || !img || !canAnimate()) { live?.stop(); update(); return; }
  const src = flying && live ? (live.inner as HTMLImageElement).src : img.currentSrc || img.src;
  const bg = document.querySelector<HTMLElement>('.v40-black, .lx-viewer > .lx-viewer-bg');
  const shade = bg ? Number(getComputedStyle(bg).opacity) : 1;
  live?.stop();
  document.body.classList.remove('lx-viewer-open');
  flushSync(update);
  const tile = findTile(photoId, opener?.id !== photoId);
  let to = tile ? poseOf(tile.el) : null;
  const leave = !to || onScreen(to.box) < .98;
  if (!to) {
    // Poza n-are loc în pagină (deschisă dintr-un buton): se strânge puțin și se stinge.
    const c = from.img, k = .82;
    const r = { x: c.x + c.w * (1 - k) / 2, y: c.y + c.h * (1 - k) / 2 + 24, w: c.w * k, h: c.h * k };
    to = { box: r, img: r, radius: 0 };
  }
  // Aceeași poză, altă proporție (copie decupată în dală): se potrivește pe lățime, fără turtire.
  const ratio = from.img.w / from.img.h;
  if (Math.abs(to.img.w / to.img.h / ratio - 1) > .02) {
    const w = Math.max(to.box.w, to.box.h * ratio), h = w / ratio;
    to = { ...to, img: { x: to.box.x + (to.box.w - w) / 2, y: to.box.y + (to.box.h - h) / 2, w, h } };
  }
  const flight = fly(src, from, to, CLOSE_MS, { shade, leave });
  const el = tile?.el;
  if (el && !leave) el.style.visibility = 'hidden';
  opener = null;
  void flight.done.then(landed => { if (el) el.style.visibility = ''; if (landed) flight.fade(); });
}
