/**
 * lumin/monthAlbum.ts
 * „Albumul lunii”: ce poze intră, cum stau pe pagini și ce poate schimba omul. Logică pură, testată;
 * baza de date și ecranul sunt în monthAlbumStore.ts și MonthAlbum.tsx.
 *
 * Prima pagină e mereu coperta. În bază stau doar id-uri; la fiecare deschidere și la fiecare export
 * albumul trece prin `albumView`, deci o poză dispărută sau un om ascuns între timp nu mai apare.
 */
import { blurry, byShow, flaw } from './beauty';
import type { AlbumRecord } from '../core/db';
import type { PhotoView } from '../state/store';
import { hamming64 } from '../core/dhash';
import { bestSpread } from './momentAlbums';
import type { Need } from './studioNeeds';
import { coverFrom } from './todayPlan';
import { SEVERE_BLUR } from './trainingGate';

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
/** Luna de acum `n` luni: monthBack('2027-01', 1) = '2026-12'. */
export function monthBack(id: string, n: number): string {
  const [y, m] = id.split('-').map(Number);
  return monthId(new Date(y, m - 1 - n, 1).getTime());
}
/** Zilele pe care le acoperă un album: luna lui sau, când e săracă, de la `from` încoace. */
export const albumRange = (a: Pick<AlbumRecord, 'id' | 'from'>): [number, number] => [monthRange(a.from ?? a.id)[0], monthRange(a.id)[1]];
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
  return p.status === 'selected' && !p.aside && !p.poster && !p.facesPending && inMonth(p, range) && (p.sharpness ?? 100) >= SEVERE_BLUR && !blurry(p);
}

/** Ce știe baza despre o poză, în plus față de ecran: forma (lățime / înălțime) și amprenta ei. */
export interface Shape { ar: number; hash?: string }
export type Shapes = ReadonlyMap<string, Shape>;
/** O lună bogată merită mai multe pagini; peste 24 de poze nu mai e o alegere. */
export const albumSize = (pool: number) => (pool >= 60 ? 24 : pool >= 30 ? 18 : ALBUM_PHOTOS);

/** Aproape aceeași poză: amprente vecine, sau destul de apropiate în aceeași jumătate de oră. */
export function twins(a: PhotoView, b: PhotoView, shapes?: Shapes): boolean {
  const x = shapes?.get(a.id)?.hash, y = shapes?.get(b.id)?.hash;
  if (!x || !y || x.length !== y.length) return false;
  const apart = hamming64(x, y);
  return apart <= 8 || (apart <= 16 && Math.abs((a.capturedAt ?? 0) - (b.capturedAt ?? 0)) <= 30 * 60_000);
}

export interface PickOptions {
  /** Album pe mai multe luni: de unde începe. */
  from?: string;
  shapes?: Shapes;
  /** Poze care au fost deja într-un album de dinainte: intră doar dacă n-are cine altcineva. */
  used?: ReadonlySet<string>;
}

/** `photos` vine deja fără oamenii ascunși. Una din fiecare serie, oamenii întâi, întinse pe zile. */
export function pickMonth(photos: readonly PhotoView[], id: string, removed: readonly string[] = [], { from, shapes, used }: PickOptions = {}): PhotoView[] {
  const range = albumRange({ id, from }), out = new Set(removed);
  const better = (a: PhotoView, b: PhotoView) => tier(a) - tier(b) || Number(b.aiDecided === false) - Number(a.aiDecided === false)
    || flaw(a) - flaw(b) || b.aiScore - a.aiScore;
  const seen = new Set<string>();
  const all = photos.filter(p => fits(p, range) && !out.has(p.id)).sort(better)
    .filter(p => !p.groupId || (!seen.has(p.groupId) && !!seen.add(p.groupId)));
  // Două poze aproape la fel nu stau în același album; cea mai slabă intră doar ca să ajungă la minimum.
  const pool: PhotoView[] = [], doubles: PhotoView[] = [];
  for (const p of all) (pool.some(x => twins(p, x, shapes)) ? doubles : pool).push(p);
  const max = albumSize(pool.length);
  // O zi plină nu ia tot albumul: fiecare zi propune întâi câteva, restul doar dacă a rămas loc.
  const days = new Map<string, PhotoView[]>();
  for (const p of pool) { const k = new Date(p.capturedAt!).toDateString(); const l = days.get(k); if (l) l.push(p); else days.set(k, [p]); }
  const cap = Math.max(2, Math.ceil(max / Math.max(1, days.size)));
  const chosen: PhotoView[] = [];
  // Un album are nevoie și de locul în care s-a întâmplat: o poză lată fără oameni își păstrează un loc.
  const place = pool.some(p => tier(p) === 2 && p.aiScore >= 60 && (shapes?.get(p.id)?.ar ?? 0) >= 1.25) ? 1 : 0;
  const add = (list: readonly PhotoView[]) => {
    for (const t of [0, 1, 2]) {
      const left = max - chosen.length - (t < 2 ? place : 0);
      if (left > 0) chosen.push(...bestSpread(list.filter(p => tier(p) === t && !chosen.includes(p) && (t < 2 || !place || (shapes?.get(p.id)?.ar ?? 0) >= 1.25 || chosen.some(x => tier(x) === 2))), left));
    }
  };
  // Pe mai multe luni: întâi tot ce are luna albumului, apoi ce n-a mai fost într-un album.
  if (from && from !== id) {
    add(pool.filter(p => inMonth(p, monthRange(id))));
    if (used?.size) add(pool.filter(p => !used.has(p.id)));
  }
  add([...days.values()].flatMap(l => l.slice(0, cap)));
  add(pool);
  for (const p of doubles) if (chosen.length < ALBUM_MIN) chosen.push(p);
  return chosen.sort((a, b) => a.capturedAt! - b.capturedAt!);
}

/**
 * Povestea pe pagini: pozele rămân în ordinea în care s-au întâmplat, iar tăieturile dintre pagini cad
 * unde trebuie. Prima și ultima pagină au câte o poză mare, la mijloc paginile alternează, iar o zi nu se
 * rupe în două fără motiv. Dintre toate împărțirile posibile, cea mai ieftină (programare dinamică).
 */
export function compose(list: readonly PhotoView[], shapes?: Shapes): Page[] {
  const n = list.length;
  if (!n) return [];
  const rank = new Map([...list].sort((a, b) => tier(a) - tier(b) || byShow(a, b)).map((p, i) => [p.id, 1 - i / n]));
  const shape = (p: PhotoView) => shapes?.get(p.id)?.ar;
  const day = (p: PhotoView) => new Date(p.capturedAt ?? p.importedAt).toDateString();
  interface Way { cost: number; pages: Page[]; last: number; spread: boolean }
  // O stare: câte poze sunt așezate, câte are ultima pagină, dacă pagina dublă s-a folosit.
  const at: Map<string, Way>[] = Array.from({ length: n + 1 }, () => new Map());
  at[0].set('0', { cost: 0, pages: [], last: 0, spread: false });
  for (let i = 0; i < n; i++) for (const way of at[i].values()) for (let k = 1; k <= 4 && i + k <= n; k++) {
    const part = list.slice(i, i + k), first = i === 0, end = i + k === n;
    let c = way.cost + [0, 0.62, 0.42, 0.42, 0.62][k];
    if (k === 1) c -= 0.5 * rank.get(part[0].id)! + (first || end ? 0.45 : 0);
    if (k === way.last) c += k === 1 ? 0.55 : 0.35;
    c += 0.14 * (new Set(part.map(day)).size - 1);
    if (!first && day(list[i - 1]) === day(part[0])) c += 0.12;
    // Forme amestecate stau mai greu împreună, mai ales câte două.
    const wide = part.filter(p => (shape(p) ?? 1) > 1.05).length;
    if (wide && wide < k) c += k === 3 ? 0 : 0.15;
    const next = (spread: boolean, cost: number) => {
      const used = way.spread || spread, slot = `${k}${used}`;
      if ((at[i + k].get(slot)?.cost ?? Infinity) <= cost) return;
      at[i + k].set(slot, { cost, last: k, spread: used, pages: [...way.pages, { photoIds: part.map(p => p.id), ...(spread ? { look: 'spread' as const } : {}) }] });
    };
    next(false, c);
    const ar = shape(part[0]);
    if (k === 1 && !first && !end && !way.spread && n >= 6 && ar !== undefined && ar >= 1.3 && ar <= 1.9) next(true, c - 0.5);
  }
  return [...at[n].values()].sort((a, b) => a.cost - b.cost)[0].pages;
}

/** Coperta și paginile dintr-o alegere. */
export function pagesFrom(picks: readonly PhotoView[], shapes?: Shapes): Page[] {
  const cover = coverFrom(picks) ?? picks[0];
  if (!cover) return [];
  return [{ photoIds: [cover.id] }, ...compose(picks.filter(p => p !== cover), shapes)];
}

/** Titlul unei ciorne, după luna de la care începe (`undefined` = o singură lună). */
export type DraftTitle = string | ((from?: string) => string);

/**
 * Ciorna lunii, sau null când nu sunt destule poze. Ce a scos omul rămâne scos. O lună cu 1–5 poze nu
 * rămâne goală: se leagă de cea dinainte, apoi de încă una (un anotimp).
 */
export function draftAlbum(photos: readonly PhotoView[], id: string, title: DraftTitle, now: number, prev?: AlbumRecord, opt: Omit<PickOptions, 'from'> = {}): AlbumRecord | null {
  const range = monthRange(id);
  let picks: PhotoView[] = [], from: string | undefined;
  for (const back of [0, 1, 2]) {
    from = back ? monthBack(id, back) : undefined;
    picks = pickMonth(photos, id, prev?.removed, { ...opt, from });
    if (picks.length >= ALBUM_MIN || !picks.some(p => inMonth(p, range))) break;
  }
  if (picks.length < ALBUM_MIN) return null;
  // Ciorna făcută înainte să se termine luna a fost văzută neterminată: gata, se arată din nou.
  const seen = !!prev?.seen && prev.updatedAt >= range[1];
  return {
    id, kind: 'month', title: typeof title === 'string' ? title : title(from), pages: pagesFrom(picks, opt.shapes), removed: prev?.removed ?? [],
    ...(from ? { from } : {}), ...(prev?.cover ? { cover: prev.cover } : {}), ...(seen ? { seen } : {}), updatedAt: now
  };
}

/** Schimbat de om sau deja exportat: rămâne cum e. */
export const frozen = (a: AlbumRecord) => !!a.edited || !!a.unlocked;
export const samePages = (a: AlbumRecord, b: AlbumRecord) => a.title === b.title && a.from === b.from && JSON.stringify(a.pages) === JSON.stringify(b.pages);

export interface ViewPage { src: number; photos: PhotoView[]; line?: string; look?: 'spread' }
/**
 * Albumul de arătat acum: doar pozele care mai există, nu sunt la „Nu păstrez” și nu arată pe cineva
 * ascuns (`photos` e deja filtrat). Fără copertă, următoarea poză cu oameni îi ia locul.
 * Înregistrarea nu se schimbă: dacă omul nu mai e ascuns, pozele lui revin.
 */
export function albumView(album: Pick<AlbumRecord, 'pages'>, photos: readonly PhotoView[]): ViewPage[] {
  const want = new Set(album.pages.flatMap(p => p.photoIds));
  const live = new Map<string, PhotoView>();
  for (const p of photos) if (want.has(p.id) && !p.aside && p.status !== 'rejected') live.set(p.id, p);
  const pages = album.pages.map((p, src): ViewPage => ({ src, photos: p.photoIds.map(x => live.get(x)).filter((x): x is PhotoView => !!x), line: p.line, ...(p.look ? { look: p.look } : {}) }));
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

/** Altă poză pe pagină: cea dublă era aleasă pentru cea lată de dinainte. */
const single = ({ look: _, ...p }: Page): Page => p;

export function removePhoto(a: AlbumRecord, id: string, now: number): AlbumRecord {
  return edit(a, a.pages.map(p => ({ ...p, photoIds: p.photoIds.filter(x => x !== id) })).filter((p, i) => i === 0 || p.photoIds.length > 0), now, [...a.removed, id]);
}
export function replacePhoto(a: AlbumRecord, id: string, next: string, now: number): AlbumRecord {
  if (id === next || a.pages.some(p => p.photoIds.includes(next))) return a;
  return edit(a, a.pages.map(p => (p.photoIds.includes(id) ? { ...single(p), photoIds: p.photoIds.map(x => (x === id ? next : x)) } : p)), now, [...a.removed.filter(x => x !== next), id]);
}
/** Poza devine copertă; cea veche îi ia locul în pagină. */
export function makeCover(a: AlbumRecord, id: string, now: number): AlbumRecord {
  const old = a.pages[0]?.photoIds[0];
  if (old === id) return a;
  return edit(a, a.pages.map((p, i) => (i > 0 && !p.photoIds.includes(id) ? p : { ...single(p), photoIds: i === 0 ? [id] : p.photoIds.map(x => (x === id ? old : x)) })), now);
}
/** Pagina `from` ajunge pe locul `to`. Coperta rămâne copertă. */
export function movePage(a: AlbumRecord, from: number, to: number, now: number): AlbumRecord {
  if (from === to || from < 1 || to < 1 || from >= a.pages.length || to >= a.pages.length) return a;
  const pages = [...a.pages];
  pages.splice(to, 0, ...pages.splice(from, 1));
  return edit(a, pages, now);
}
/** Rândurile propuse, puse doar pe paginile fără rând. */
export function writeLines(a: AlbumRecord, lines: ReadonlyMap<number, string>, now: number): AlbumRecord {
  return edit(a, a.pages.map((p, i) => (!p.line?.trim() && lines.has(i) ? { ...p, line: lines.get(i)! } : p)), now);
}
/** Stilul copertei nu ține alegerea pozelor pe loc: ciorna se mai poate reface singură. */
export const writeCover = (a: AlbumRecord, cover: AlbumRecord['cover'], now: number): AlbumRecord => ({ ...a, cover, updatedAt: now });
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
  if (have >= ALBUM_MIN || draftAlbum(photos, id, '', 0)) return null;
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
  return fresh.find(m => months.includes(m) || draftAlbum(photos, m, '', now)) ?? months[0] ?? (photos.some(p => inMonth(p, monthRange(monthId(now)))) ? monthId(now) : fresh[fresh.length - 1]);
}
/** Luna e gata (sau în ultimele două zile), altfel se spune „până acum”. */
export const monthDone = (id: string, now: number) => id < monthId(now) || draftMonths(now).includes(id);
