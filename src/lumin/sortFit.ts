import { db } from '../core/db';
import { isNeutral, type EditAdjustments } from '../core/imageAdjust';

/**
 * lumin/sortFit.ts
 * Cum stă poza pe ecranul de sortare. Regula proprietarului: omul nu hotărăște fără să vadă
 * toată poza. Deci umplem ecranul doar când se pierde puțin și nicio față nu iese din cadru;
 * restul se arată întregi, pe un fundal estompat din ele. Curat, ca să se poată testa.
 */
export type FaceBox = readonly [number, number, number, number];
export interface PhotoGeo {
  /** lățime / înălțime */
  aspect: number;
  /** Fețele, în fracțiuni din poză [x, y, w, h]. */
  faces: readonly FaceBox[];
}
export interface Fit {
  mode: 'fill' | 'whole';
  /** `object-position` potrivit modului. */
  position: string;
  /** Umplut și întreg chiar arată diferit: are rost comutarea. */
  canToggle: boolean;
}

/** Sub atât din poză rămas la vedere, umplerea ar ascunde prea mult: 3:4, pătrat și lat se văd întregi. */
export const MIN_SHARE = 0.78;
/** Aer în jurul fețelor (fracțiune din mărimea feței): cutia detectorului taie părul și bărbia. */
const FACE_PAD = 0.35;
/** Locul butoanelor de sus și al panoului de jos, pentru centrarea pozelor late. */
const HEAD_PX = 104;
const PANEL_PX = 270;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Cât din poză se vede la umplere (1 = tot). */
export function visibleShare(aspect: number, stage: number): number {
  return Math.min(aspect / stage, stage / aspect);
}

/**
 * Fereastra care ține toate fețele la vedere, ca procent pentru `object-position`;
 * null = nu încap toate, deci poza nu se umple.
 */
export function facePosition(geo: PhotoGeo, stage: number): string | null {
  const share = visibleShare(geo.aspect, stage);
  if (!geo.faces.length || share >= 0.999) return '50% 50%';
  const wide = geo.aspect > stage;
  const spans = geo.faces.map(([x, y, w, h]) => (wide ? [x - w * FACE_PAD, x + w * (1 + FACE_PAD)] : [y - h * FACE_PAD, y + h * (1 + FACE_PAD)]));
  const from = clamp01(Math.min(...spans.map(s => s[0]))), to = clamp01(Math.max(...spans.map(s => s[1])));
  if (to - from > share) return null;
  const start = Math.max(0, Math.min(1 - share, (from + to) / 2 - share / 2));
  const pct = `${Math.round((start / (1 - share)) * 1000) / 10}%`;
  return wide ? `${pct} 50%` : `50% ${pct}`;
}

const biggest = (faces: readonly FaceBox[]): FaceBox => faces.reduce((a, b) => (b[2] * b[3] > a[2] * a[3] ? b : a));

/** Unde stă poza întreagă: cele înalte lipite de marginea de sus, cele late în mijlocul locului liber. */
export function wholePosition(aspect: number, width: number, height: number): string {
  const h = width / aspect;
  const free = height - h;
  if (free <= 1 || h >= height * 0.55) return '50% 0%';
  const y = Math.max(0, HEAD_PX + (height - PANEL_PX - HEAD_PX - h) / 2);
  return `50% ${Math.round(Math.min(1, y / free) * 1000) / 10}%`;
}

/** `want` = alegerea omului pentru poza asta (atingerea); fără ea, hotărăsc cadrul și fețele. */
export function fitPhoto(geo: PhotoGeo | null | undefined, width: number, height: number, want?: 'fill' | 'whole' | null): Fit {
  if (!geo || !(geo.aspect > 0) || !(width > 0) || !(height > 0)) return { mode: 'whole', position: '50% 40%', canToggle: false };
  const stage = width / height;
  const share = visibleShare(geo.aspect, stage);
  const faces = facePosition(geo, stage);
  const auto = share >= MIN_SHARE && faces !== null ? 'fill' : 'whole';
  const mode = want ?? auto;
  return {
    mode,
    // Umplere cerută de om când nu încap toate fețele: rămâne la vedere cea mai mare.
    position: mode === 'fill' ? faces ?? facePosition({ aspect: geo.aspect, faces: [biggest(geo.faces)] }, stage) ?? '50% 50%' : wholePosition(geo.aspect, width, height),
    canToggle: share < 0.97,
  };
}

const known = new Map<string, PhotoGeo | null>();
const asking = new Map<string, Promise<PhotoGeo | null>>();
const KEEP = 200;

export const peekGeo = (id: string): PhotoGeo | null | undefined => known.get(id);
function remember(id: string, geo: PhotoGeo | null): void {
  known.set(id, geo);
  if (known.size > KEEP) known.delete(known.keys().next().value as string);
}
/** Dimensiunile imaginii chiar afișate le corectează pe cele din bază (rotiri, decupaje). */
export function correctGeo(id: string, aspect: number): boolean {
  const g = known.get(id);
  if (g && Math.abs(g.aspect / aspect - 1) < 0.02) return false;
  // Alt cadru decât cel analizat: cutiile fețelor nu mai corespund.
  remember(id, { aspect, faces: [] });
  return true;
}
/** Dimensiunile și fețele, din bază. O poză ajustată (decupată, rotită) așteaptă imaginea afișată. */
export function loadGeo(id: string, edits?: EditAdjustments): Promise<PhotoGeo | null> {
  const have = known.get(id);
  if (have) return Promise.resolve(have);
  let p = asking.get(id);
  if (!p) {
    p = (async () => {
      if (!isNeutral(edits)) return null;
      const [rec, an] = await Promise.all([db.photos.get(id), db.analyses.get(id)]);
      if (!rec || !(rec.width > 0) || !(rec.height > 0)) return null;
      return { aspect: rec.width / rec.height, faces: (an?.faces ?? []).map(f => f.box).filter(b => b[2] > 0 && b[2] <= 1) };
    })().catch(() => null).then(g => { asking.delete(id); if (!known.get(id)) remember(id, g); return known.get(id) ?? null; });
    asking.set(id, p);
  }
  return p;
}
