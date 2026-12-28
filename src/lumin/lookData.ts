/**
 * lumin/lookData.ts
 * Ce arată „Prima privire”: seriile găsite, cadrul pe care l-ar păstra AI-ul lângă celelalte, cât
 * spațiu ocupă cadrele în plus și cele 6 alegeri rapide de verificat. Doar cifre din pozele citite.
 */
import { offScreen } from './coverable';
import { byShow } from './beauty';
import { hasAnimal } from '../core/life';
import { seriesLeader, useStore, type PhotoView } from '../state/store';
import { REJECT_THRESHOLD, SELECT_THRESHOLD } from '../core/importPipeline';
import { safeSeriesExtra } from '../core/trustGuard';
import { twinEdge } from './why';
import { plural } from '../i18n';
import { db } from '../core/db';
import { hamming64 } from '../core/dhash';
import { clipVectorsOf } from '../core/photoVectors';

export interface LookSeries {
  best: PhotoView;
  others: PhotoView[];
  /** Cadrele pe care AI-ul chiar le-ar scoate (core/trustGuard.ts); la celelalte întreabă omul. */
  drop: ReadonlySet<string>;
  /** Toate cadrele seriei. */
  size: number;
}
export interface FirstLookData {
  series: LookSeries[];
  /** Cadrele în plus din toate seriile și cât ocupă ele pe telefon. */
  extras: PhotoView[];
  bytes: number;
  best: PhotoView[];
}

/** Pragul din sortare (SwipeSort): la nesigure, peste el AI-ul înclină spre păstrat. */
const MIDPOINT = (SELECT_THRESHOLD + REJECT_THRESHOLD) / 2;

/** Oamenii întâi, apoi câinele și pisica, apoi restul. */
const dear = (p: PhotoView) => ((p.faceCount ?? 0) > 0 ? 2 : hasAnimal(p) ? 1 : 0);

/**
 * Seriile sigure, cadru cu cadru: aproape aceeași imagine, sau CLIP care vede aceeași scenă. „Prima privire” e prima
 * impresie, iar CLIP vine abia după ea: mai bine nicio serie decât fetița de pe patinoar lângă tort (raportat).
 */
export const SURE_BITS = 8;
export const SURE_CLIP = 0.86;
export async function sureSeriesIds(photos: readonly PhotoView[]): Promise<Set<string>> {
  const groups = new Map<string, PhotoView[]>();
  for (const p of photos) if (p.groupId && !p.aside) { const g = groups.get(p.groupId); if (g) g.push(p); else groups.set(p.groupId, [p]); }
  const sets = [...groups.values()].filter(g => g.length > 1);
  const ids = sets.flat().map(p => p.id);
  const out = new Set<string>();
  if (!ids.length) return out;
  const [rows, vectors] = await Promise.all([db.photos.bulkGet(ids), clipVectorsOf(ids)]);
  const hash = new Map(rows.flatMap(r => (r?.dHash ? [[r.id, r.dHash] as const] : [])));
  for (const g of sets) {
    const best = seriesLeader(g);
    if (!best) continue;
    const h = hash.get(best.id), v = vectors.get(best.id);
    for (const p of g) {
      const ph = hash.get(p.id), pv = vectors.get(p.id);
      if (p !== best && ((!!v && !!pv) ? cosine(v, pv) >= SURE_CLIP : !!h && !!ph && hamming64(h, ph) <= SURE_BITS)) { out.add(p.id); out.add(best.id); }
    }
  }
  return out;
}
function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let d = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; }
  return x && y ? d / Math.sqrt(x * y) : 0;
}

/** `sure`: doar cadrele astea intră în serii (vezi sureSeriesIds); absent = toate. */
export function firstLookOf(photos: readonly PhotoView[], sure?: ReadonlySet<string>): FirstLookData {
  const real = photos.filter(p => !p.aside);
  const groups = new Map<string, PhotoView[]>();
  for (const p of real) {
    if (!p.groupId || (sure && !sure.has(p.id))) continue;
    const g = groups.get(p.groupId);
    if (g) g.push(p); else groups.set(p.groupId, [p]);
  }
  const series: LookSeries[] = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    // Același cadru ca steaua din sortare, altfel cele două ecrane s-ar contrazice.
    const best = seriesLeader(g);
    if (!best) continue;
    const others = g.filter(p => p !== best && p.status !== 'selected');
    if (!others.length) continue;
    const drop = new Set(others.filter(p => safeSeriesExtra(p, best)).map(p => p.id));
    series.push({ best, others, drop, size: g.length });
  }
  // Întâi seriile cu oameni, apoi cu animale, apoi cele cu mai multe cadre: acolo se vede cel mai bine alegerea.
  series.sort((a, b) => Number(offScreen(b.best)) - Number(offScreen(a.best)) || dear(b.best) - dear(a.best) || b.drop.size - a.drop.size || b.others.length - a.others.length);
  const extras = series.flatMap(s => s.others.filter(p => s.drop.has(p.id)));
  const kept = real.filter(p => p.status === 'selected');
  const seen = kept.filter(offScreen), pool = seen.length ? seen : kept;
  const alive = pool.filter(dear);
  // „Cele mai bune” înseamnă oameni și animalele lor: o cutie de pastile păstrată nu are ce căuta aici (raportat).
  const best = [...(alive.length >= 2 ? alive : pool)].sort(byShow).slice(0, 5);
  return { series, extras, bytes: extras.reduce((n, p) => n + (p.sizeBytes ?? 0), 0), best };
}

/**
 * Ce are cadrul ales și nu au celelalte, numărat pe cadre: „e lângă brad” era adevărat la toată seria,
 * deci nu spunea de ce pe asta. `null` = nicio diferență măsurată.
 */
export function seriesEdge(best: PhotoView, others: readonly PhotoView[]): { kind: 'eyes' | 'sharp'; count: number; all: boolean } | null {
  const edges = others.map(p => twinEdge(p, best));
  const count = (f: (e: ReturnType<typeof twinEdge>) => boolean | undefined) => edges.filter(f).length;
  const eyes = count(e => e.eyes);
  if (eyes) return { kind: 'eyes', count: eyes, all: eyes === others.length };
  const sharp = count(e => e.sharper);
  return sharp ? { kind: 'sharp', count: sharp, all: sharp === others.length } : null;
}

/** Diferența, ca propoziție; '' când nu s-a măsurat niciuna. */
export function edgeText(best: PhotoView, others: readonly PhotoView[], tr: (key: string, vars?: Record<string, string | number>) => string): string {
  const e = seriesEdge(best, others);
  if (!e) return '';
  const key = e.kind === 'eyes'
    ? (e.all ? (best.faceCount > 1 ? 'v40.test.edge.eyesOnly' : 'v40.test.edge.eyesOnlyOne') : best.faceCount > 1 ? plural(e.count, 'v40.test.edge.eyes.one', 'v40.test.edge.eyes') : plural(e.count, 'v40.test.edge.eyes1.one', 'v40.test.edge.eyes1'))
    : e.all ? 'v40.test.edge.sharpOnly' : plural(e.count, 'v40.test.edge.sharp.one', 'v40.test.edge.sharp');
  return tr(key, { count: e.count });
}

/** Câte alegeri rapide cerem după prima privire: sub un minut, destul cât să se vadă cum învață. */
export const GUESS_COUNT = 6;
export const GUESS_MIN = 5;

/** Ce crede AI-ul despre o poză, cu aceeași regulă ca sortarea (nesigurele, după notă). */
export function aiWouldKeep(p: PhotoView): boolean {
  if (p.status === 'selected') return true;
  if (p.status === 'rejected') return false;
  return p.aiScore >= MIDPOINT;
}

/** Alegerile de verificat: jumătate păstrate, jumătate scoase, pe rând. */
export function pickGuessIds(photos: readonly PhotoView[]): string[] {
  const real = photos.filter(p => !p.aside && p.aiDecided !== false);
  // Pozele fără serie întâi: sortarea aduce și celelalte cadre ale seriei, iar „6 alegeri” devenea 11.
  const alone = (p: PhotoView) => (p.groupId ? 1 : 0);
  const keep = real.filter(aiWouldKeep).sort((a, b) => alone(a) - alone(b) || b.aiScore - a.aiScore);
  const drop = real.filter(p => !aiWouldKeep(p)).sort((a, b) => alone(a) - alone(b) || a.aiScore - b.aiScore);
  const half = GUESS_COUNT / 2;
  // Refuzurile sunt ținute „de văzut” până la antrenament, deci o jumătate poate fi mică: cealaltă o completează.
  const k = keep.slice(0, Math.max(half, GUESS_COUNT - drop.length));
  const d = drop.slice(0, GUESS_COUNT - Math.min(k.length, half));
  const out: string[] = [];
  for (let i = 0; i < GUESS_COUNT && out.length < GUESS_COUNT; i++) {
    if (k[i]) out.push(k[i].id);
    if (d[i] && out.length < GUESS_COUNT) out.push(d[i].id);
  }
  return out;
}

const RUN_KEY = 'v38.pro.guessRun';

/** `ai` = ce credea AI-ul înainte; `told` = ce a hotărât omul (a păstrat-o?), scris în clipa în care a hotărât. */
interface GuessRun { ai: Record<string, boolean>; told: Record<string, boolean> }
function readRun(): GuessRun | null {
  try {
    const v = JSON.parse(localStorage.getItem(RUN_KEY) ?? 'null') as GuessRun | Record<string, boolean> | null;
    if (!v || typeof v !== 'object') return null;
    // Până la 4.0.1 se ținea doar părerea AI-ului.
    return typeof v.ai === 'object' ? { ai: v.ai, told: (v as GuessRun).told ?? {} } : { ai: v as Record<string, boolean>, told: {} };
  } catch { return null; }
}
const writeRun = (r: GuessRun) => { try { localStorage.setItem(RUN_KEY, JSON.stringify(r)); } catch { /* fără stocare */ } };

/**
 * Scrie hotărârile omului când le ia. Se numărau din pozele rămase: după 6 confirmate din 6 și 3 mutate în coș,
 * ecranul spunea „Te-am nimerit la 3 din 3” (raportat). O poză ștearsă rămâne numărată; una anulată, nu.
 */
function settleGuess(photos: readonly PhotoView[]): GuessRun | null {
  const run = readRun();
  if (!run) return null;
  let changed = false;
  for (const p of photos) {
    if (!(p.id in run.ai)) continue;
    const decided = p.aiDecided === false && (p.status === 'selected' || p.status === 'rejected');
    if (decided && !(p.id in run.told)) { run.told[p.id] = p.status === 'selected'; changed = true; }
    else if (!decided && p.id in run.told) { delete run.told[p.id]; changed = true; }
  }
  if (changed) writeRun(run);
  return run;
}

let watching: (() => void) | null = null;
/** Părerea AI-ului dinaintea verificării, ca rezultatul să se compare cu ea, nu cu ce a devenit poza. */
export function rememberGuess(photos: readonly PhotoView[], ids: readonly string[]): void {
  const set = new Set(ids);
  const ai: Record<string, boolean> = {};
  for (const p of photos) if (set.has(p.id)) ai[p.id] = aiWouldKeep(p);
  writeRun({ ai, told: {} });
  watching?.();
  // Hotărârea se prinde înainte ca poza să plece la coș, oricare ecran ar fi deschis.
  let last: readonly PhotoView[] = [];
  watching = useStore.subscribe(s => { if (s.photos !== last) { last = s.photos; settleGuess(last); } });
}

/** Câte dintre alegerile verificate au fost la fel. `null` = încă n-a verificat nimic. */
export function guessOutcome(photos: readonly PhotoView[]): { hits: number; total: number } | null {
  const run = settleGuess(photos);
  const told = Object.entries(run?.told ?? {});
  return run && told.length ? { hits: told.filter(([id, kept]) => run.ai[id] === kept).length, total: told.length } : null;
}
