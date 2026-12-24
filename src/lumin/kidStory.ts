/**
 * lumin/kidStory.ts
 * „Povestea copilului”: un album care crește singur. Câte o poză pe lună, zilele de naștere pe care
 * le-a scris omul și premierele pe care le-a confirmat el. Logică pură, testată.
 *
 * Paginile se fac la deschidere, din poze; în bază (id „kid:<personId>”) stau doar alegerile omului:
 * rânduri scrise, poze înlocuite, premiere cu „Da”, poze scoase. Nicio vârstă ghicită: vârsta apare
 * doar când omul a scris anul nașterii.
 */
import type { AlbumRecord } from '../core/db';
import type { PhotoView } from '../state/store';
import { beautyScore } from './beauty';
import { ageAt, type Birthday } from './birthdays';
import { firstsOf, type FirstMoment } from './moments';
import { SEVERE_BLUR } from './trainingGate';

const DAY = 86_400_000;
export const kidRecordId = (personId: string) => `kid:${personId}`;
export const isKidRecord = (id: string) => id.startsWith('kid:');

/** Cheile paginilor: `cover`, `m:2026-12`, `b:2026`, `f:snow`. */
export interface KidPage {
  key: string;
  kind: 'cover' | 'month' | 'birthday' | 'first';
  photos: PhotoView[];
  at: number;
  age: { years: number; months: number } | null;
  /** Câți ani împlinește, doar cu anul nașterii scris de om. */
  turns?: number;
  /** Cheia premierei („snow”). */
  first?: string;
  line?: string;
  /** La o zi de naștere: poza de acum un an, pusă alături cu data ei. */
  before?: PhotoView;
}

const NO = 'no:';
/** Ziua de naștere fără poza de acum un an, la cererea omului; întrebarea lunii lăsată pe altă dată. */
const ALONE = 'alone:', ASKED = 'asked:';
const monthKey = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
/** Păstratele întâi; o poză mișcată sau cu ochii închiși intră doar când luna n-are alta. */
const score = (p: PhotoView) => (p.status === 'selected' ? 3 : 0) + beautyScore(p) - ((p.sharpness ?? 100) < SEVERE_BLUR ? 6 : 0) - (p.faceCount > 0 && p.allEyesOpen === false ? 2 : 0);

/** Pozele cu copilul care pot intra: cu data aparatului, fără cele scoase de om. */
export function kidPhotos(photos: readonly PhotoView[], name: string): PhotoView[] {
  return photos.filter(p => p.capturedAt !== undefined && p.capturedAtExact !== false && !p.aside && p.status !== 'rejected' && p.personNames.includes(name))
    .sort((a, b) => a.capturedAt! - b.capturedAt!);
}

/** Zilele de naștere cu poze la ±1 zi: anul → pozele. Nu înainte de naștere. */
export function birthdayPhotos(photos: readonly PhotoView[], b: Birthday | undefined): Map<number, PhotoView[]> {
  const out = new Map<number, PhotoView[]>();
  if (!b) return out;
  for (const p of photos) {
    const y = new Date(p.capturedAt!).getFullYear();
    for (const year of [y - 1, y, y + 1]) {
      if (b.year !== undefined && year < b.year) continue;
      // Ziua întreagă de dinainte până la sfârșitul zilei de după.
      const from = new Date(year, b.month - 1, b.day - 1).getTime(), to = new Date(year, b.month - 1, b.day + 2).getTime();
      if (p.capturedAt! >= from && p.capturedAt! < to) { const l = out.get(year); if (l) l.push(p); else out.set(year, [p]); }
    }
  }
  return out;
}

const pageOf = (rec: Pick<AlbumRecord, 'pages'>, key: string) => rec.pages.find(p => p.key === key);
/** Poza de acum un an: de la ziua de naștere dinainte sau, dacă lipsește, cea mai apropiată la cel mult trei săptămâni. */
function yearBefore(mine: readonly PhotoView[], at: number, days: readonly PhotoView[] | undefined): PhotoView | undefined {
  const good = (p: PhotoView) => (p.sharpness ?? 100) >= SEVERE_BLUR;
  const best = [...(days ?? [])].filter(good).sort((a, b) => score(b) - score(a))[0];
  if (best) return best;
  const d = new Date(at), then = new Date(d.getFullYear() - 1, d.getMonth(), d.getDate(), 12).getTime();
  return mine.filter(p => good(p) && Math.abs(p.capturedAt! - then) <= 21 * DAY).sort((a, b) => Math.abs(a.capturedAt! - then) - Math.abs(b.capturedAt! - then))[0];
}

const refused = (rec: Pick<AlbumRecord, 'removed'>): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  for (const r of rec.removed) if (r.startsWith(NO)) { const [, key, id] = r.split(':'); (out[key] ??= []).push(id); }
  return out;
};

/** „Prima zăpadă din pozele tale?”: doar propuneri; ce n-a primit încă nici „Da”, nici „Nu”. */
export function proposedFirsts(mine: readonly PhotoView[], name: string, rec: Pick<AlbumRecord, 'pages' | 'removed'>, wrong: Record<string, string[]> = {}): FirstMoment<PhotoView>[] {
  const no = refused(rec);
  const skip = Object.fromEntries([...new Set([...Object.keys(no), ...Object.keys(wrong)])].map(k => [k, [...(no[k] ?? []), ...(wrong[k] ?? [])]]));
  return firstsOf(mine, name, skip).filter(f => !pageOf(rec, `f:${f.key}`)?.photoIds.length);
}

/** Paginile poveștii, în ordinea timpului. `all` vine fără oamenii ascunși. */
export function kidStory(all: readonly PhotoView[], name: string, rec: Pick<AlbumRecord, 'pages' | 'removed'>, birthday?: Birthday): KidPage[] {
  const out = new Set(rec.removed);
  const mine = kidPhotos(all, name).filter(p => !out.has(p.id));
  if (!mine.length) return [];
  const byId = new Map(mine.map(p => [p.id, p]));
  // Folosite deja pe o pagină: poza, seria ei și toată ziua de naștere (luna ei arată altceva sau nimic).
  const used = new Set<string>(), series = new Set<string>();
  const page = (key: string, kind: KidPage['kind'], photos: PhotoView[], at: number, extra: Partial<KidPage> = {}): KidPage => {
    if (kind !== 'cover') for (const p of photos) { used.add(p.id); if (p.groupId) series.add(p.groupId); }
    const line = pageOf(rec, key)?.line;
    return { key, kind, photos, at, age: birthday ? ageAt(birthday, at) : null, ...(line ? { line } : {}), ...extra };
  };
  const chosen = (key: string) => (pageOf(rec, key)?.photoIds ?? []).map(x => byId.get(x)).filter((x): x is PhotoView => !!x);
  const pages: KidPage[] = [];

  // Premierele confirmate: poza la care omul a spus „Da” (sau cea pusă de el în loc).
  for (const p of rec.pages) {
    const photos = p.key?.startsWith('f:') ? chosen(p.key) : [];
    if (photos.length) pages.push(page(p.key!, 'first', photos.slice(0, 1), photos[0].capturedAt!, { first: p.key!.slice(2) }));
  }
  const free = (p: PhotoView) => !used.has(p.id) && !(p.groupId && series.has(p.groupId));
  const birthdays = birthdayPhotos(mine, birthday);
  for (const [year, list] of birthdays) {
    const key = `b:${year}`, seen = new Set<string>();
    const best = [...list].filter(free).sort((a, b) => score(b) - score(a)).filter(p => !p.groupId || (!seen.has(p.groupId) && !!seen.add(p.groupId)));
    const day = new Date(year, birthday!.month - 1, birthday!.day, 12).getTime();
    const before = out.has(`${ALONE}${year}`) ? undefined : yearBefore(mine, day, birthdays.get(year - 1));
    const picks = [...new Set([...chosen(key), ...best])].slice(0, before ? 2 : 4).sort((a, b) => a.capturedAt! - b.capturedAt!);
    if (picks.length) pages.push(page(key, 'birthday', picks, day, { ...(birthday!.year !== undefined && year > birthday!.year ? { turns: year - birthday!.year } : {}), ...(before ? { before } : {}) }));
    for (const p of list) used.add(p.id);
  }
  const months = new Map<string, PhotoView[]>();
  for (const p of mine) { const k = monthKey(p.capturedAt!); const l = months.get(k); if (l) l.push(p); else months.set(k, [p]); }
  for (const [k, list] of months) {
    const key = `m:${k}`;
    const best = chosen(key)[0] ?? list.filter(free).sort((a, b) => score(b) - score(a))[0];
    if (best) pages.push(page(key, 'month', [best], best.capturedAt!));
  }
  pages.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
  const cover = chosen('cover')[0] ?? [...mine].sort((a, b) => score(b) - score(a))[0];
  return [page('cover', 'cover', [cover], cover.capturedAt!), ...pages];
}

/** Pozele care pot lua locul uneia din pagină: din aceeași lună, zi de naștere sau, la copertă, oricare. */
export function kidPool(all: readonly PhotoView[], name: string, page: KidPage, birthday?: Birthday): PhotoView[] {
  const mine = kidPhotos(all, name), here = new Set(page.photos.map(p => p.id));
  const list = page.kind === 'cover' ? mine
    : page.kind === 'birthday' ? birthdayPhotos(mine, birthday).get(Number(page.key.slice(2))) ?? []
      : page.kind === 'month' ? mine.filter(p => monthKey(p.capturedAt!) === page.key.slice(2))
        : mine.filter(p => Math.abs(p.capturedAt! - page.at) <= 15 * DAY);
  return list.filter(p => !here.has(p.id)).sort((a, b) => score(b) - score(a));
}

/**
 * „Întrebarea lunii”: pagina căreia îi lipsesc cuvintele omului. Doar luna de acum și, în primele zece zile,
 * cea abia încheiată; o dată pe lună, iar „Altă dată” o închide.
 */
export function monthQuestion(pages: readonly KidPage[], rec: Pick<AlbumRecord, 'removed'>, now: number): KidPage | null {
  const d = new Date(now), months = [monthKey(now)];
  if (d.getDate() <= 10) months.unshift(monthKey(new Date(d.getFullYear(), d.getMonth(), 0).getTime()));
  for (const m of months) {
    const mine = pages.filter(p => p.kind !== 'cover' && monthKey(p.at) === m);
    if (!mine.length || mine.some(p => p.line) || rec.removed.includes(`${ASKED}${m}`)) continue;
    return mine.find(p => p.kind === 'month') ?? mine[0];
  }
  return null;
}
export const skipQuestion = (rec: AlbumRecord, page: KidPage, now: number): AlbumRecord => ({ ...rec, removed: [...new Set([...rec.removed, `${ASKED}${monthKey(page.at)}`])], updatedAt: now });
export const withoutBefore = (rec: AlbumRecord, page: KidPage, now: number): AlbumRecord => ({ ...rec, removed: [...new Set([...rec.removed, `${ALONE}${page.key.slice(2)}`])], updatedAt: now });

/* ── Alegerile omului ── */
type Page = AlbumRecord['pages'][number];
function put(rec: AlbumRecord, key: string, patch: Partial<Page>, now: number): AlbumRecord {
  const at = rec.pages.findIndex(p => p.key === key);
  const next: Page = { ...(rec.pages[at] ?? { photoIds: [] }), key, ...patch };
  if (!next.line?.trim()) delete next.line;
  const rest = rec.pages.filter((_, i) => i !== at);
  // O pagină fără nimic ales de om nu se ține: se face singură din poze.
  return { ...rec, pages: next.photoIds.length || next.line ? [...rest, next] : rest, updatedAt: now };
}
export const confirmFirst = (rec: AlbumRecord, key: string, id: string, now: number) => put(rec, `f:${key}`, { photoIds: [id] }, now);
export const refuseFirst = (rec: AlbumRecord, key: string, id: string, now: number): AlbumRecord => ({ ...rec, removed: [...new Set([...rec.removed, `${NO}${key}:${id}`])], updatedAt: now });
export const kidLine = (rec: AlbumRecord, key: string, line: string, now: number) => put(rec, key, { line }, now);
export function kidReplace(rec: AlbumRecord, page: KidPage, id: string, next: string, now: number): AlbumRecord {
  return put({ ...rec, removed: rec.removed.filter(x => x !== next) }, page.key, { photoIds: page.photos.map(p => (p.id === id ? next : p.id)) }, now);
}
/** Scoasă din poveste. La o premieră înseamnă „nu asta a fost”: poza poate rămâne poza lunii. */
export function kidRemove(rec: AlbumRecord, page: KidPage, id: string, now: number): AlbumRecord {
  if (page.kind === 'first') return refuseFirst({ ...rec, pages: rec.pages.filter(p => p.key !== page.key) }, page.first!, id, now);
  return { ...rec, pages: rec.pages.map(p => ({ ...p, photoIds: p.photoIds.filter(x => x !== id) })).filter(p => p.photoIds.length || p.line), removed: [...new Set([...rec.removed, id])], updatedAt: now };
}
