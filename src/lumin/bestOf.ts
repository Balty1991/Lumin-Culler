/**
 * lumin/bestOf.ts
 * „Cele mai bune cu Mia”: vreo 12 poze pe care crede motorul că le-ar alege omul, refăcute singure când apar poze
 * noi sau când el alege altceva. Doar poze păstrate, cu fața clară și ochii deschiși; una din fiecare serie și clipă,
 * întinse pe luni. Ce a scos omul nu mai revine, ce a fixat nu mai pleacă. Aici nu se șterge și nu se mută nimic:
 * se ține minte doar ce a fixat și ce a scos, restul se calculează.
 */
import type { PhotoView } from '../state/store';
import { MOMENT_GAP_MS } from '../core/momentStacks';
import { beautyScore, clean } from './beauty';
import { photoTime } from './days';
import { twins } from './monthAlbum';

export const BEST_SIZE = 12;
/** Atâtea ajung la verificarea din bază (amprente, fața lui): alegerea finală se face doar dintre ele. */
export const SHORTLIST = 48;

export interface Mine { pin: string[]; out: string[] }
const KEY = 'cp.best.v1';
const NOTHING: Mine = { pin: [], out: [] };

function readAll(): Record<string, Mine> {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}) as Record<string, Mine>; } catch { return {}; }
}
function write(name: string, mine: Mine | null): void {
  const all = readAll();
  if (mine && mine.pin.length + mine.out.length > 0) all[name] = mine; else delete all[name];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* fără stocare */ }
}
export function readBest(name: string): Mine {
  const m = readAll()[name];
  return Array.isArray(m?.pin) && Array.isArray(m?.out) ? m : NOTHING;
}

/** Fixată, scoasă sau lăsată iar în seama motorului (`null`). */
export function markBest(name: string, id: string, as: 'pin' | 'out' | null): Mine {
  const was = readBest(name), rest = (l: readonly string[]) => l.filter(x => x !== id);
  const next = { pin: [...rest(was.pin), ...(as === 'pin' ? [id] : [])], out: [...rest(was.out), ...(as === 'out' ? [id] : [])] };
  write(name, next);
  return next;
}

/** Doi care erau același om: ce a fixat și ce a scos la amândoi rămâne. Fixată la unul și scoasă la altul = fixată. */
export function joinBest(name: string, other: string): void {
  const a = readBest(name), b = readBest(other), pin = new Set([...a.pin, ...b.pin]);
  write(name, { pin: [...pin], out: [...new Set([...a.out, ...b.out])].filter(id => !pin.has(id)) });
  write(other, null);
}

/** Ce știe baza în plus față de ecran: amprenta pozei și cât de bine se vede chiar fața lui (faces.ts: portraitScore). */
export interface BestFact { ar: number; hash?: string; face?: number }

export interface BestOptions extends Partial<Mine> {
  /** Favorite în galeria telefonului. */
  loved?: ReadonlySet<string>;
  facts?: ReadonlyMap<string, BestFact>;
  max?: number;
}

const kept = (p: PhotoView) => p.status === 'selected' && !p.aside;
/** Poate fi aleasă singură: păstrată, cu fețele căutate, clară, cu ochii deschiși. */
export const canBeBest = (p: PhotoView): boolean => kept(p) && !p.facesPending && p.faceCount > 0 && clean(p);

/** Cât de probabil ar alege-o omul: frumusețea cu gustul lui, nota învățată, alegerea făcută de mâna lui, fața. */
function worth(p: PhotoView, face?: number): number {
  return beautyScore(p) + p.aiScore / 50 + (p.aiDecided === false ? 1 : 0) + (p.faceCount === 1 ? 0.5 : 0) + Math.max(-3, Math.min(2.5, face ?? 0));
}

const month = (p: PhotoView) => { const d = new Date(photoTime(p)); return d.getFullYear() * 12 + d.getMonth(); };
/** Aceeași clipă: aceeași serie, același sfert de oră (doar cu ora aparatului) sau aproape aceeași imagine. */
function sameMoment(a: PhotoView, b: PhotoView, facts?: ReadonlyMap<string, BestFact>): boolean {
  if (a.groupId && a.groupId === b.groupId) return true;
  if (a.capturedAt !== undefined && b.capturedAt !== undefined && a.capturedAtExact !== false && b.capturedAtExact !== false
    && Math.abs(a.capturedAt - b.capturedAt) <= MOMENT_GAP_MS) return true;
  return twins(a, b, facts);
}

/** Alegerea, cele mai noi întâi. O sortare, apoi fiecare poză se compară doar cu cele deja alese. */
export function pickBest(list: readonly PhotoView[], { pin = [], out = [], loved, facts, max = BEST_SIZE }: BestOptions = {}): PhotoView[] {
  const pinned = new Set(pin), gone = new Set(out);
  const chosen = list.filter(p => pinned.has(p.id) && kept(p));
  // Alt cadru al seriei scoase ar arăta la fel: „nu mai revine” ar fi o vorbă goală.
  const goneSeries = new Set(list.filter(p => p.groupId && gone.has(p.id)).map(p => p.groupId));
  const liked = (p: PhotoView) => !!loved?.has(p.id) || p.rating >= 4;
  const pool = list.filter(p => !pinned.has(p.id) && !gone.has(p.id) && !(p.groupId && goneSeries.has(p.groupId)) && canBeBest(p))
    .map(p => ({ p, at: month(p), liked: liked(p), worth: worth(p, facts?.get(p.id)?.face) }))
    .sort((a, b) => b.worth - a.worth || photoTime(b.p) - photoTime(a.p) || (a.p.id < b.p.id ? -1 : 1));
  const perMonth = new Map<number, number>();
  for (const p of chosen) perMonth.set(month(p), (perMonth.get(month(p)) ?? 0) + 1);
  // Fiecare lună propune întâi câteva; restul doar dacă a rămas loc. Favoritele trec înaintea celorlalte.
  const cap = Math.max(1, Math.ceil(max / Math.max(1, new Set(pool.map(x => x.at)).size)));
  const taken = new Set<PhotoView>();
  for (const favourite of [true, false]) for (const most of [cap, Infinity]) for (const x of pool) {
    if (chosen.length >= max) break;
    if (x.liked !== favourite || taken.has(x.p) || (perMonth.get(x.at) ?? 0) >= most) continue;
    if (chosen.some(c => sameMoment(c, x.p, facts))) continue;
    taken.add(x.p); chosen.push(x.p); perMonth.set(x.at, (perMonth.get(x.at) ?? 0) + 1);
  }
  return chosen.sort((a, b) => photoTime(b) - photoTime(a));
}
