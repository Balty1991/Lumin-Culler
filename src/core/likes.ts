/**
 * core/likes.ts
 * „Ce păstrezi de obicei?”: ce a spus omul din prima, înainte să fi ales destule poze ca să se vadă singur.
 *
 * Felurile bifate urcă nota pozelor de felul lor, celelalte o coboară (în logiți, ca restul motorului). Ce a spus
 * pălește cu fiecare alegere la același fel, iar o alegere pe dos cântărește mult mai mult: faptele bat vorbele.
 * Nimic bifat sau totul bifat nu spune nimic despre feluri, deci nu mută nimic.
 *
 * Nu hotărăște singur nicio poză: mută doar nota. Oamenii și animalele rămân sub plasa de siguranță din
 * photoVerdict.ts, orice ar fi răspuns omul.
 *
 * Numerele de mai jos sunt măsurate pe oameni simulați (lumin/tasteSim.eval.test.ts, SIM_LIKES=1).
 */
import { ANIMALS, PEOPLE_AT, zeroShot } from './clip/clipEngine';
import { PEOPLE_TAG } from './contentNotes';
import { hasAnimal } from './life';

export const LIKE_KINDS = ['people', 'pets', 'places', 'food', 'things'] as const;
export type LikeKind = (typeof LIKE_KINDS)[number];
/** Câte alegeri a făcut omul la fiecare fel de poză: [păstrate, scoase]. */
export type LikeSeen = Partial<Record<LikeKind, [number, number]>>;
export interface Likes {
  kinds: LikeKind[];
  /** „Amintirile, chiar dacă-s neclare”. */
  blurry?: boolean;
  seen: LikeSeen;
}

/** Cât urcă un fel bifat și cât coboară unul nebifat. */
const UP = 1.5, DOWN = 2.5;
/** Atâtea alegeri la același fel înjumătățesc ce a spus omul. */
const HALF_AFTER = 10;
/** O alegere pe dos (peste cele care îi dau dreptate) cântărește în plus cât atâtea. */
const AGAINST = 10;
/** Nota unei amintiri neclare, pentru cine a spus că le ține: peste mijloc, sub „o păstrez singur”. */
export const MEMORY_BLUR_CAP = 55;

export const FOOD_TAG = /^(food|dish|meal|cuisine|pizza|cake|dessert|coffee|latte|cappuccino|espresso|tea|drink|beverage|cup|mug|breakfast|lunch|dinner|fruit|vegetable|bread|pancake|salad|soup|burger|pasta|sushi|wine|beer|cocktail|baked goods|snack|plate|tableware|cookie|ice cream|chocolate)$/i;
export const PLACE_TAG = /^(landscape|mountain|lake|sea|beach|ocean|sky|sunset|sunrise|nature|forest|tree|river|waterfall|field|park|garden|city|street|building|architecture|town|road|bridge|church|castle|tower|snow|cloud|hill|desert|valley|skyline|alley|house)$/i;
const CLIP_PEOPLE = new Set(['child', 'baby', 'selfie', 'group photo']);
const CLIP_PLACE = new Set(['sunset', 'beach', 'sea', 'mountain', 'snow', 'forest', 'garden', 'city', 'sky', 'landscape', 'pool']);
const CLIP_FOOD = new Set(['food', 'cake', 'drink']);

export interface LikeInput {
  faceCount?: number; personNames?: readonly string[]; petNames?: readonly string[];
  sceneTags?: readonly string[]; contentNotes?: readonly string[]; clipEmbedding?: ArrayLike<number>;
}
/** Ce fel de poză e. Oamenii și animalele întâi (pot fi amândoi); restul are un singur fel. */
export function likeKindsOf(p: LikeInput): LikeKind[] {
  const tags = p.sceneTags ?? [];
  const pets = hasAnimal(p) || tags.some(t => ANIMALS.has(t.toLowerCase()));
  let people = (p.faceCount ?? 0) > 0 || !!p.personNames?.length || !!p.contentNotes?.includes('peopleFar') || tags.some(t => PEOPLE_TAG.test(t));
  // Copilul din spate, fără față și fără etichetă: îl vede doar CLIP.
  const seen = !people && p.clipEmbedding?.length === 512 ? zeroShot(p.clipEmbedding) : null;
  if (seen) people = seen.reduce((s, r) => s + (CLIP_PEOPLE.has(r.key) ? r.p : 0), 0) >= PEOPLE_AT;
  if (people || pets) return [...(people ? ['people' as const] : []), ...(pets ? ['pets' as const] : [])];
  if (tags.some(t => FOOD_TAG.test(t))) return ['food'];
  if (tags.some(t => PLACE_TAG.test(t))) return ['places'];
  if (!seen) return ['things'];
  const sum: Record<Exclude<LikeKind, 'people'>, number> = { pets: 0, places: 0, food: 0, things: 0 };
  for (const { key, p: share } of seen) sum[ANIMALS.has(key) ? 'pets' : CLIP_PLACE.has(key) ? 'places' : CLIP_FOOD.has(key) ? 'food' : 'things'] += share;
  return [(Object.keys(sum) as (keyof typeof sum)[]).reduce((a, b) => (sum[b] > sum[a] ? b : a))];
}

/** Cât mută nota ce a spus omul (în logiți) și dacă îi iartă neclaritatea. */
export function likesShift(p: LikeInput, likes: Likes | null): { z: number; blurOk: boolean } {
  const speaks = !!likes && likes.kinds.length > 0 && likes.kinds.length < LIKE_KINDS.length;
  if (!likes || (!speaks && !likes.blurry)) return { z: 0, blurOk: false };
  const kinds = likeKindsOf(p);
  const liked = likes.kinds.length ? kinds.some(k => likes.kinds.includes(k)) : kinds.some(k => k === 'people' || k === 'pets');
  const blurOk = !!likes.blurry && liked;
  if (!speaks) return { z: 0, blurOk };
  let kept = 0, dropped = 0;
  for (const k of kinds) { const c = likes.seen[k]; if (c) { kept += c[0]; dropped += c[1]; } }
  const against = Math.max(0, liked ? dropped - kept : kept - dropped);
  // Cine bifează aproape tot spune mai puțin despre ce a lăsat pe dinafară.
  const firm = Math.min(1, 1 / Math.max(1, likes.kinds.length - 1));
  return { z: (liked ? UP : -DOWN) * firm * HALF_AFTER / (HALF_AFTER + kept + dropped + against * AGAINST), blurOk };
}

/** Nota (0..1) fără ce a spus omul: vorbele pot coborî o poză, dar nu o pot scoate. */
export function withoutSaid(probability: number, z: number): number {
  const p = Math.min(0.999, Math.max(0.001, probability));
  return 1 / (1 + Math.exp(z - Math.log(p / (1 - p))));
}
/** Cât a mutat ce a spus omul nota ținută deja în bază (logiți). Bifele și alegerile s-au schimbat poate de atunci, nota nu. */
export const saidIn = (factors: readonly { feature: string; contribution: number }[] | undefined): number => factors?.find(f => f.feature === 'said')?.contribution ?? 0;
/** De aici în sus, omul a spus că ține la felul ăsta și alegerile nu l-au contrazis. */
const STILL_SAID = 0.5;
export const saidKept = (p: LikeInput, likes: Likes | null): boolean => !!likes && likesShift(p, likes).z >= STILL_SAID;

const KEY = 'cp.likes.v1';
let cache: { raw: string | null; value: Likes | null } = { raw: null, value: null };
/** Se citește la fiecare notă: textul neschimbat nu se mai desface încă o dată. */
export function readLikes(): Likes | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw !== cache.raw) cache = { raw, value: parse(raw) };
    return cache.value;
  } catch { return null; }
}
function parse(raw: string | null): Likes | null {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<Likes> | null;
    if (!v || !Array.isArray(v.kinds)) return null;
    const seen: LikeSeen = {};
    for (const k of LIKE_KINDS) { const c = v.seen?.[k]; if (Array.isArray(c) && c.length === 2 && c.every(n => Number.isFinite(n) && n >= 0)) seen[k] = [c[0], c[1]]; }
    return { kinds: LIKE_KINDS.filter(k => v.kinds!.includes(k)), ...(v.blurry === true ? { blurry: true } : {}), seen };
  } catch { return null; }
}
export function writeLikes(v: Likes): void { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* fără stocare */ } }

/** O alegere a omului, notată la felul pozei ei. Fără răspuns, nu se ține nimic. */
export function noteLikeChoice(p: LikeInput, kept: boolean): void {
  const likes = readLikes();
  if (likes) writeLikes({ ...likes, seen: withChoice(likes.seen, p, kept) });
}
function withChoice(seen: LikeSeen, p: LikeInput, kept: boolean): LikeSeen {
  const next = { ...seen };
  for (const k of likeKindsOf(p)) { const [y, n] = next[k] ?? [0, 0]; next[k] = kept ? [y + 1, n] : [y, n + 1]; }
  return next;
}
/** „Înapoi”: numărătoarea dinaintea alegerii; ce a bifat omul între timp rămâne. */
export function restoreLikeSeen(seen: LikeSeen | undefined): void {
  const likes = readLikes();
  if (likes && seen) writeLikes({ ...likes, seen });
}
/** Alegerile făcute deja, pentru cine răspunde mai târziu: vorbele nu pornesc mai tari decât faptele. */
export function likeSeenFrom(photos: readonly (LikeInput & { status: string; aiDecided?: boolean; aside?: unknown })[]): LikeSeen {
  const seen: LikeSeen = {};
  for (const p of photos) {
    if (p.aiDecided !== false || p.aside || (p.status !== 'selected' && p.status !== 'rejected')) continue;
    for (const k of likeKindsOf(p)) { const c = seen[k] ??= [0, 0]; c[p.status === 'selected' ? 0 : 1]++; }
  }
  return seen;
}
/** Odată cu „Uită ce a învățat”. */
export function forgetLikes(): void { try { localStorage.removeItem(KEY); localStorage.removeItem(ROW_KEY); } catch { /* fără stocare */ } }

const ROW_KEY = 'cp.likes.row';
/** „Sari peste” sau „✕”: nu mai întreabă singur; rândul din „AI-ul tău” rămâne. */
export const likesRowHidden = (): boolean => { try { return localStorage.getItem(ROW_KEY) === '1'; } catch { return true; } };
export function hideLikesRow(): void { try { localStorage.setItem(ROW_KEY, '1'); } catch { /* fără stocare */ } }
