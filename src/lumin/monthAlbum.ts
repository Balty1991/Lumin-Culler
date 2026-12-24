/**
 * lumin/monthAlbum.ts
 * „Albumul lunii”: ce poze intră, cum stau pe pagini și ce poate schimba omul. Logică pură, testată;
 * baza de date și ecranul sunt în monthAlbumStore.ts și MonthAlbum.tsx.
 *
 * Prima pagină e mereu coperta. În bază stau doar id-uri; la fiecare deschidere și la fiecare export
 * albumul trece prin `albumView`, deci o poză dispărută sau un om ascuns între timp nu mai apare.
 */
import type { AlbumRecord } from '../core/db';
import type { PhotoView } from '../state/store';
import { bestSpread } from './momentAlbums';
import type { Need } from './studioNeeds';
import { coverFrom } from './todayPlan';
import { SEVERE_BLUR } from './trainingGate';
import { albumPages } from './yearBook';

export const ALBUM_MIN = 6, ALBUM_PHOTOS = 12;
type Page = AlbumRecord['pages'][number];

export function monthId(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
export function monthRange(id: string): [number, number] {
  const [y, m] = id.split('-').map(Number);
  return [new Date(y, m - 1, 1).getTime(), new Date(y, m, 1).getTime()];
}
const daysIn = (at: number) => { const d = new Date(at); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
/** Luna trecută și, în ultimele două zile, luna curentă: aici e nevoie de o ciornă. */
export function draftMonths(now: number): string[] {
  const d = new Date(now), last = monthId(new Date(d.getFullYear(), d.getMonth(), 0).getTime());
  return d.getDate() >= daysIn(now) - 1 ? [last, monthId(now)] : [last];
}
/** Zilele 1–7: albumul lunii trecute e proaspăt și merită un loc la vedere. */
export const albumWeek = (now: number) => new Date(now).getDate() <= 7;

const inMonth = (p: PhotoView, [from, to]: readonly [number, number]) => p.capturedAt !== undefined && p.capturedAtExact !== false && p.capturedAt >= from && p.capturedAt < to;
const hasFaces = (p: PhotoView) => (p.faceCount ?? 0) > 0;
/** 0 = oameni cu nume, 1 = oameni, 2 = restul. */
const tier = (p: PhotoView) => (p.personNames.length > 0 ? 0 : hasFaces(p) ? 1 : 2);

/** Poate intra singură în album? Păstrată, din luna asta, cu fețele căutate, clară. */
export function fits(p: PhotoView, range: readonly [number, number]): boolean {
  return p.status === 'selected' && !p.aside && !p.facesPending && inMonth(p, range) && (p.sharpness ?? 100) >= SEVERE_BLUR;
}

/** `photos` vine deja fără oamenii ascunși. Una din fiecare serie, oamenii întâi, întinse pe zile. */
export function pickMonth(photos: readonly PhotoView[], id: string, removed: readonly string[] = []): PhotoView[] {
  const range = monthRange(id), out = new Set(removed);
  const better = (a: PhotoView, b: PhotoView) => tier(a) - tier(b) || Number(b.aiDecided === false) - Number(a.aiDecided === false)
    || Number(b.allEyesOpen !== false) - Number(a.allEyesOpen !== false) || b.aiScore - a.aiScore;
  const seen = new Set<string>();
  const pool = photos.filter(p => fits(p, range) && !out.has(p.id)).sort(better)
    .filter(p => !p.groupId || (!seen.has(p.groupId) && !!seen.add(p.groupId)));
  // O zi plină nu ia tot albumul: fiecare zi propune întâi câteva, restul doar dacă a rămas loc.
  const days = new Map<number, PhotoView[]>();
  for (const p of pool) { const k = new Date(p.capturedAt!).getDate(); const l = days.get(k); if (l) l.push(p); else days.set(k, [p]); }
  const cap = Math.max(2, Math.ceil(ALBUM_PHOTOS / Math.max(1, days.size)));
  const chosen: PhotoView[] = [];
  const add = (list: readonly PhotoView[]) => {
    for (const t of [0, 1, 2]) {
      const left = ALBUM_PHOTOS - chosen.length;
      if (left > 0) chosen.push(...bestSpread(list.filter(p => tier(p) === t && !chosen.includes(p)), left));
    }
  };
  add([...days.values()].flatMap(l => l.slice(0, cap)));
  add(pool);
  return chosen.sort((a, b) => a.capturedAt! - b.capturedAt!);
}

/** Coperta și paginile dintr-o alegere. */
export function pagesFrom(picks: readonly PhotoView[]): Page[] {
  const cover = coverFrom(picks) ?? picks[0];
  if (!cover) return [];
  return [{ photoIds: [cover.id] }, ...albumPages(picks.filter(p => p !== cover)).map(list => ({ photoIds: list.map(p => p.id) }))];
}

/** Ciorna lunii, sau null când nu sunt destule poze. Ce a scos omul rămâne scos. */
export function draftAlbum(photos: readonly PhotoView[], id: string, title: string, now: number, prev?: AlbumRecord): AlbumRecord | null {
  const picks = pickMonth(photos, id, prev?.removed);
  if (picks.length < ALBUM_MIN) return null;
  // Ciorna făcută înainte să se termine luna a fost văzută neterminată: gata, se arată din nou.
  const seen = !!prev?.seen && prev.updatedAt >= monthRange(id)[1];
  return { id, kind: 'month', title, pages: pagesFrom(picks), removed: prev?.removed ?? [], ...(seen ? { seen } : {}), updatedAt: now };
}

/** Schimbat de om sau deja exportat: rămâne cum e. */
export const frozen = (a: AlbumRecord) => !!a.edited || !!a.unlocked;
export const samePages = (a: AlbumRecord, b: AlbumRecord) => a.title === b.title && JSON.stringify(a.pages) === JSON.stringify(b.pages);

export interface ViewPage { src: number; photos: PhotoView[]; line?: string }
/**
 * Albumul de arătat acum: doar pozele care mai există, nu sunt la „Nu păstrez” și nu arată pe cineva
 * ascuns (`photos` e deja filtrat). Fără copertă, următoarea poză cu oameni îi ia locul.
 * Înregistrarea nu se schimbă: dacă omul nu mai e ascuns, pozele lui revin.
 */
export function albumView(album: Pick<AlbumRecord, 'pages'>, photos: readonly PhotoView[]): ViewPage[] {
  const want = new Set(album.pages.flatMap(p => p.photoIds));
  const live = new Map<string, PhotoView>();
  for (const p of photos) if (want.has(p.id) && !p.aside && p.status !== 'rejected') live.set(p.id, p);
  const pages = album.pages.map((p, src): ViewPage => ({ src, photos: p.photoIds.map(x => live.get(x)).filter((x): x is PhotoView => !!x), line: p.line }));
  if (pages[0] && !pages[0].photos.length) {
    const next = coverFrom([...live.values()]) ?? [...live.values()][0];
    if (!next) return [];
    for (const p of pages) p.photos = p.photos.filter(x => x !== next);
    pages[0].photos = [next];
  }
  return pages.filter(p => p.photos.length > 0);
}
export const viewIds = (view: readonly ViewPage[]) => view.flatMap(p => p.photos.map(x => x.id));

/** Coperta împrumutată devine coperta adevărată, înainte ca omul să schimbe ceva. */
export function settleCover(a: AlbumRecord, view: readonly ViewPage[]): AlbumRecord {
  const now = view[0]?.photos[0]?.id, old = a.pages[0]?.photoIds[0];
  if (!now || now === old) return a;
  return { ...a, pages: a.pages.map((p, i) => (i === 0 ? { ...p, photoIds: [now] } : { ...p, photoIds: [...p.photoIds.filter(x => x !== now), ...(i === 1 && old ? [old] : [])] })) };
}

/* ── Ce schimbă omul (de aici albumul nu se mai recalculează) ── */
const edit = (a: AlbumRecord, pages: Page[], now: number, removed = a.removed): AlbumRecord => ({ ...a, pages, removed: [...new Set(removed)], edited: true, updatedAt: now });

export function removePhoto(a: AlbumRecord, id: string, now: number): AlbumRecord {
  return edit(a, a.pages.map(p => ({ ...p, photoIds: p.photoIds.filter(x => x !== id) })).filter((p, i) => i === 0 || p.photoIds.length > 0), now, [...a.removed, id]);
}
export function replacePhoto(a: AlbumRecord, id: string, next: string, now: number): AlbumRecord {
  if (id === next || a.pages.some(p => p.photoIds.includes(next))) return a;
  return edit(a, a.pages.map(p => ({ ...p, photoIds: p.photoIds.map(x => (x === id ? next : x)) })), now, [...a.removed.filter(x => x !== next), id]);
}
/** Poza devine copertă; cea veche îi ia locul în pagină. */
export function makeCover(a: AlbumRecord, id: string, now: number): AlbumRecord {
  const old = a.pages[0]?.photoIds[0];
  if (old === id) return a;
  return edit(a, a.pages.map((p, i) => ({ ...p, photoIds: i === 0 ? [id] : p.photoIds.map(x => (x === id ? old : x)) })), now);
}
export function writeLine(a: AlbumRecord, page: number, line: string, now: number): AlbumRecord {
  return edit(a, a.pages.map((p, i) => { if (i !== page) return p; const { line: _, ...rest } = p; return line.trim() ? { ...rest, line } : rest; }), now);
}
export const writeTitle = (a: AlbumRecord, title: string, now: number): AlbumRecord => ({ ...a, title, edited: true, updatedAt: now });

/**
 * Exportul PDF: liber cu Pro, liber pentru un album care e deja al omului și liber pentru primul.
 * `free` spune de ce, ca ecranul să o spună pe față.
 */
export type ExportRight = 'pro' | 'yours' | 'first' | 'locked';
export function exportRight(album: AlbumRecord, all: readonly AlbumRecord[], premiumLocked: boolean): ExportRight {
  if (album.unlocked) return 'yours';
  if (!premiumLocked) return 'pro';
  return all.some(a => a.kind === 'month' && a.unlocked) ? 'locked' : 'first';
}

/** Ce lipsește lunii ca să aibă album, cu pozele ei nehotărâte de ales. */
export function monthNeed(photos: readonly PhotoView[], id: string): Need | null {
  const range = monthRange(id), have = pickMonth(photos, id).length;
  if (have >= ALBUM_MIN) return null;
  const mine = photos.filter(p => !p.aside && p.status !== 'rejected' && inMonth(p, range));
  const ids = mine.filter(p => p.status !== 'selected').sort((a, b) => tier(a) - tier(b) || b.aiScore - a.aiScore).slice(0, 40).map(p => p.id);
  return { what: 'kept', have, need: ALBUM_MIN, ids, pending: mine.filter(p => p.facesPending).length, go: ids.length ? 'sort' : photos.length ? 'gallery' : 'add' };
}

/** Lunile care pot avea album (sau au deja unul), cele mai noi întâi. */
export function albumMonths(photos: readonly PhotoView[], albums: readonly AlbumRecord[], max = 24): string[] {
  const count = new Map<string, number>(), seen = new Set<string>();
  for (const p of photos) {
    if (p.capturedAt === undefined || p.status !== 'selected' || p.aside || p.facesPending || p.capturedAtExact === false || (p.sharpness ?? 100) < SEVERE_BLUR) continue;
    if (p.groupId) { if (seen.has(p.groupId)) continue; seen.add(p.groupId); }
    const k = monthId(p.capturedAt);
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  const ids = [...count].filter(([, n]) => n >= ALBUM_MIN).map(([k]) => k);
  return [...new Set([...ids, ...albums.filter(a => a.kind === 'month').map(a => a.id)])].sort().reverse().slice(0, max);
}

/** Luna la care se deschide: cea proaspăt terminată, altfel cea mai nouă care are din ce. */
export function defaultMonth(photos: readonly PhotoView[], albums: readonly AlbumRecord[], now: number): string {
  const months = albumMonths(photos, albums), fresh = draftMonths(now).reverse();
  return fresh.find(m => months.includes(m)) ?? months[0] ?? (photos.some(p => inMonth(p, monthRange(monthId(now)))) ? monthId(now) : fresh[fresh.length - 1]);
}
/** Luna e gata (sau în ultimele două zile), altfel se spune „până acum”. */
export const monthDone = (id: string, now: number) => id < monthId(now) || draftMonths(now).includes(id);
