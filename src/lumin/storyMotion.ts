/**
 * lumin/storyMotion.ts
 * Regia poveștii: ce poze intră și în ce ordine, cât stă fiecare, cum e încadrată și spre ce se
 * apropie. Aceleași reguli pentru povestea de pe ecran (StoryPlay.tsx) și pentru filmul trimis
 * (storyVideo.ts). Logică pură; fețele vin gata măsurate din analiză.
 */
import type { PhotoView } from '../state/store';
import { beautyScore } from './beauty';
import { photoTime } from './days';
import { facePosition, visibleShare, type PhotoGeo } from './sortFit';

export const STORY_MAX = 14;
/** Trecerea de la o poză la alta. */
export const STORY_FADE = 600;
/** Cât se apropie poza cât stă pe ecran. */
export const STORY_ZOOM = 1.13;

type Pick = Pick0 & { groupId?: string };
type Pick0 = globalThis.Pick<PhotoView, 'id' | 'aside' | 'faceCount' | 'personNames'> & Parameters<typeof beautyScore>[0] & Parameters<typeof photoTime>[0];

/**
 * Pozele poveștii: câte un cadru din fiecare serie, cele mai frumoase dacă sunt prea multe, apoi în
 * ordinea în care s-au întâmplat. Începe cu poza atinsă: ea rămâne pe ecran și povestea pleacă din ea.
 */
export function pickStory<P extends Pick>(photos: readonly P[], first?: string): P[] {
  const ranked = [...photos].filter(p => !p.aside).sort((a, b) =>
    Number(b.id === first) - Number(a.id === first)
    || beautyScore(b) + (b.personNames?.length ? .6 : 0) - beautyScore(a) - (a.personNames?.length ? .6 : 0));
  const seen = new Set<string>();
  const one = ranked.filter(p => !p.groupId || (!seen.has(p.groupId) && !!seen.add(p.groupId))).slice(0, STORY_MAX);
  return one.sort((a, b) => Number(b.id === first) - Number(a.id === first) || photoTime(a) - photoTime(b));
}

/** Cât stă fiecare poză (ms): puține poze respiră mai mult; prima duce titlul, ultima se lasă privită. */
export function storyRhythm(count: number): number[] {
  const base = Math.max(2300, Math.min(4000, 26_000 / Math.max(1, count)));
  return Array.from({ length: count }, (_, i) =>
    Math.round(i === 0 ? Math.max(3800, base) : i === count - 1 ? base + 900 : base * (i % 3 === 2 ? 1.15 : i % 3 === 1 ? .95 : .9)));
}

export interface Shot {
  /** Banda din ecran pe care stă poza (0..1 din înălțime); 0 și 1 = tot ecranul. */
  top: number; height: number;
  /** `object-position`, procente. */
  x: number; y: number;
  /** Spre ce se apropie, procente din bandă: fețele, dacă sunt. */
  ox: number; oy: number;
}

const pct = (v: string) => v.split(' ').map(parseFloat) as [number, number];

/** Cum se vede poza pe un ecran de `w`×`h`: umple tot dacă încap oamenii, altfel o bandă cât mai înaltă. */
export function shotOf(geo: PhotoGeo | null | undefined, w: number, h: number): Shot {
  if (!geo || !(geo.aspect > 0)) return { top: 0, height: 1, x: 50, y: 35, ox: 50, oy: 40 };
  const full = visibleShare(geo.aspect, w / h) >= .55;
  const natural = w / geo.aspect;
  const tries = [...(full ? [h] : []), ...[1.5, 1.25, 1].map(k => Math.min(h, natural * k))];
  let band = tries[tries.length - 1], spot: string | null = null;
  for (const t of tries) {
    const s = facePosition(geo, w / t);
    if (s) { band = t; spot = s; break; }
  }
  const wide = geo.aspect > w / band;
  const [x, y] = geo.faces.length && spot ? pct(spot) : wide ? [50, 50] : [50, 32];
  // Punctul spre care se apropie: mijlocul fețelor, în banda afișată.
  let ox = 50, oy = 45;
  if (geo.faces.length) {
    const k = Math.max(w / geo.aspect, band), iw = geo.aspect * k, ih = k;
    const big = Math.max(...geo.faces.map(f => f[2] * f[3])), main = geo.faces.filter(f => f[2] * f[3] >= big * .2);
    const mid = (at: 0 | 1) => (Math.min(...main.map(f => f[at])) + Math.max(...main.map(f => f[at] + f[at + 2]))) / 2;
    const keep = (v: number) => Math.max(8, Math.min(92, v * 100));
    ox = keep((mid(0) * iw + (w - iw) * x / 100) / w);
    oy = keep((mid(1) * ih + (band - ih) * y / 100) / band);
  }
  const height = band / h;
  return { top: (1 - height) * .44, height, x, y, ox, oy };
}

/** Una se apropie, următoarea se depărtează: fără asta, toate pozele „respiră” la fel. */
export const storyZoom = (index: number): [number, number] => (index % 2 === 0 ? [1, STORY_ZOOM] : [STORY_ZOOM, 1]);
