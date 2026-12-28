/**
 * lumin/eventOffer.ts
 * „Fac un album din 24 de poze bune?”: evenimentele găsite în galerie (buildEvents), plus zilele de naștere știute
 * și începutul școlii, trecute printr-o sită mai strictă înainte să i se propună omului. Cel mult unul pe zi; ce a
 * refuzat nu mai revine. Un album e o colecție: nicio poză nu se mută și nu se șterge. Totul pe telefon.
 */
import { t, baseLocale, intlTag, type Locale } from '../i18n';
import { startOfDay } from '../core/todayDigest';
import type { CollectionRecord } from '../core/db';
import { countryName, findNearestPlace, type PlaceIndex } from '../core/placeNames';
import { useStore, type PhotoView } from '../state/store';
import { byShow, clean } from './beauty';
import { birthdayOf, readBirthdays, type Birthday } from './birthdays';
import { ownPhoto } from './coverable';
import { hiddenPeople } from './hiddenPeople';
import { bestSpread, buildEvents, orthodoxEaster, type EventKind, type MomentAlbum } from './momentAlbums';
import { meters } from './moments';
import { coverFrom } from './todayPlan';
import { mainPlace } from './tripPlaces';

const DAY = 86_400_000;
/** Sub atâtea poze bune, un album n-are ce arăta. */
export const EVENT_MIN = 6;
/** De atâtea zile văzut fără răspuns, tace singur: tăcerea e și ea un „nu acum”. */
const MAX_SHOWN = 3;
/** Mai departe de atât de casă, zilele pline sunt o ieșire, nu o zi obișnuită. */
const AWAY_M = 40_000;
const MAX_TRIP_DAYS = 30;

type Kind = EventKind | 'school';
interface Point { lat: number; lon: number }
export interface EventOffer {
  id: string;
  kind: Kind;
  start: number;
  end: number;
  title: string;
  cover: PhotoView;
  /** Doar pozele bune, în ordinea timpului. */
  photos: PhotoView[];
  /** Din câte s-au ales. */
  total: number;
  /** Doar la o ieșire departe de casă: de aici se caută numele locului (tripTitle). */
  home?: Point;
}

/* ── Ce ține minte ── */
const KEY = 'cherrypic.events.v1';
interface Answered { id: string; kind: Kind; from: number; to: number; /** Albumul făcut; fără el, omul a refuzat. */ album?: string }
interface Memory { done: Answered[]; /** Ziua ultimei propuneri și care a fost; '' = a răspuns deja azi. */ day?: number; id?: string; shown: Record<string, number> }

function read(): Memory {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Memory> | null;
    return { ...m, done: Array.isArray(m?.done) ? m.done : [], shown: m?.shown ?? {} };
  } catch { return { done: [], shown: {} }; }
}
function write(m: Memory): void { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* fără stocare */ } }

type Span = Pick<EventOffer, 'id' | 'kind' | 'start' | 'end'>;
/** Același eveniment, chiar dacă între timp i s-a mutat prima zi (o vacanță citită mai târziu întreagă). */
const same = (e: Span, d: Answered): boolean =>
  e.id === d.id || (e.kind === d.kind && Math.min(e.end, d.to) - Math.max(e.start, d.from) > Math.min(e.end - e.start, d.to - d.from) / 2);

export function markEventShown(id: string, now = Date.now()): void {
  const m = read(), day = startOfDay(now);
  if (m.day === day && (m.id === id || m.id === '')) return;
  write({ ...m, day, id, shown: { ...m.shown, [id]: (m.shown[id] ?? 0) + 1 } });
}
export function answerEvent(e: Span, album?: string, now = Date.now()): void {
  const m = read();
  const { [e.id]: _, ...shown } = m.shown;
  write({ done: [...m.done.filter(d => d.id !== e.id), { id: e.id, kind: e.kind, from: e.start, to: e.end, ...(album ? { album } : {}) }], shown, day: startOfDay(now), id: '' });
}
/** Evenimentele care au deja albumul lor (șters între timp = nu mai are). */
export function savedEvents(collections: readonly CollectionRecord[]): (e: Span) => boolean {
  const ids = new Set(collections.map(c => c.id));
  const kept = read().done.filter(d => d.album && ids.has(d.album));
  return e => kept.some(d => same(e, d));
}

/* ── Pozele bune ── */
const group = (p: PhotoView) => p.groupId ?? p.id;
/**
 * Pozele alese. Doar dacă sunt prea puține, se adaugă din cele nehotărâte: câte una din fiecare serie, curate.
 * Fără capturi, documente, reclame, poze scoase și oameni ascunși.
 */
export function goodPhotos(list: readonly PhotoView[]): PhotoView[] {
  const kept = list.filter(p => p.status === 'selected');
  if (kept.length >= EVENT_MIN) return kept;
  const seen = new Set(kept.map(group));
  const more = list.filter(p => p.status === 'review' && clean(p)).sort(byShow).filter(p => !seen.has(group(p)) && !!seen.add(group(p)));
  return [...kept, ...bestSpread(more, 12 - kept.length)].sort((a, b) => a.capturedAt! - b.capturedAt!);
}
export function eventPhotos(list: readonly PhotoView[], hidden = hiddenPeople()): PhotoView[] {
  return list.filter(p => !p.poster && ownPhoto(p) && !(hidden.size && p.personNames.some(n => hidden.has(n))));
}

/* ── Dovezile ── */
const set = (s: string) => new Set(s.split(','));
const FESTIVE = set('christmas,christmas tree,santa,gift,ornament,wreath,fireworks,party,celebration,confetti,concert,folk costume');
const CAKE = set('birthday,cake,candle,balloon,confetti,party');
const MOUNTAIN = set('mountain,hiking,skiing,snowboarding,skis,cliff,waterfall');
const SEA = set('beach,sea,ocean,coast,shore,island,swimwear,palm tree');
const SCHOOL = /\b(school|classroom)\b/i;
const SCHOOL_THINGS = set('backpack,uniform,education,flower,bouquet');

const tagsOf = (p: PhotoView) => (p.sceneTags ?? []).map(x => x.toLowerCase());
const withAny = (list: readonly PhotoView[], tags: ReadonlySet<string>) => list.filter(p => tagsOf(p).some(x => tags.has(x))).length;
const withPeople = (list: readonly PhotoView[]) => list.filter(p => p.personNames.length > 0 || p.faceCount > 0).length;
const dateOf = (at: number, locale: Locale) => new Date(at).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long', year: 'numeric' });
const monthOf = (at: number, locale: Locale) => new Date(at).toLocaleDateString(intlTag(locale), { month: 'long', year: 'numeric' });

/** Ziua de naștere sărbătorită în jurul datei: cu câteva zile înainte sau în weekendul de după. */
function celebrated(b: Birthday, at: number): number | null {
  const y = new Date(at).getFullYear();
  for (const year of [y - 1, y, y + 1]) {
    const d = Math.round((startOfDay(at) - new Date(year, b.month - 1, b.day).getTime()) / DAY);
    if (d >= -3 && d <= 10) return year;
  }
  return null;
}
function birthdayTitle(name: string, b: Birthday, year: number, locale: Locale): string {
  const who = birthdayOf(name, baseLocale(locale));
  const age = b.year ? year - b.year : 0;
  return age > 0 && age <= 18 ? t(locale, age === 1 ? 'v41.event.name.ageOne' : 'v41.event.name.age', { who, count: age }) : `${who} ${year}`;
}

/** Al cui e tortul: întâi după zilele de naștere știute; altfel doar cine apare clar cel mai mult. */
function whose(list: readonly PhotoView[], at: number, locale: Locale, birthdays: Record<string, Birthday>): { title: string; known: boolean } {
  const counts = new Map<string, number>();
  let named = 0;
  for (const p of list) { if (p.personNames.length) named++; for (const n of new Set(p.personNames)) counts.set(n, (counts.get(n) ?? 0) + 1); }
  const top = [...counts].sort((a, b) => b[1] - a[1]);
  for (const [name, n] of top) {
    const year = n >= 2 && birthdays[name] ? celebrated(birthdays[name], at) : null;
    if (year) return { title: birthdayTitle(name, birthdays[name], year, locale), known: true };
  }
  const guess = top.filter(([name]) => !birthdays[name]);
  const sure = guess[0] && guess[0][0] === top[0][0] && guess[0][1] >= Math.max(3, named * 0.6) && guess[0][1] >= (top[1]?.[1] ?? 0) * 1.5;
  return { title: `${sure ? birthdayOf(guess[0][0], baseLocale(locale)) : t(locale, 'v41.event.name.birthday')} · ${dateOf(at, locale)}`, known: false };
}

/** Acasă: zona (~20 km) cu poze în cele mai multe zile, nu cu cele mai multe poze (o vacanță ar câștiga). */
function homeOf(photos: readonly PhotoView[]): Point | undefined {
  const cells = new Map<string, { days: Set<number>; lat: number; lon: number }>();
  for (const p of photos) {
    if (p.gpsLatitude === undefined || p.gpsLongitude === undefined || !p.capturedAt || (!p.gpsLatitude && !p.gpsLongitude)) continue;
    const key = `${Math.round(p.gpsLatitude * 5)}|${Math.round(p.gpsLongitude * 4)}`;
    const c = cells.get(key) ?? { days: new Set<number>(), lat: p.gpsLatitude, lon: p.gpsLongitude };
    c.days.add(Math.floor(p.capturedAt / DAY));
    cells.set(key, c);
  }
  const best = [...cells.values()].sort((a, b) => b.days.size - a.days.size)[0];
  return best && best.days.size >= 5 ? { lat: best.lat, lon: best.lon } : undefined;
}
const located = (list: readonly PhotoView[]) => list.filter(p => p.gpsLatitude !== undefined && p.gpsLongitude !== undefined && (p.gpsLatitude !== 0 || p.gpsLongitude !== 0));

/** „Weekend la munte, decembrie 2026”; cu lista de locuri din aplicație: „Weekend la Sinaia…”, „Vacanță în Grecia…”. */
export function tripTitle(e: Pick<EventOffer, 'start' | 'end' | 'photos' | 'home'>, locale: Locale, index?: PlaceIndex | null): string {
  const days = Math.round((startOfDay(e.end) - startOfDay(e.start)) / DAY) + 1;
  const weekend = days <= 3 && [5, 6, 0].includes(new Date(e.start).getDay()) && [6, 0].includes(new Date(e.end).getDay());
  let where = '';
  if (index && e.home) {
    // Câteva zeci de poze spun la fel de bine unde ai fost ca toate.
    const geo = located(e.photos), step = Math.max(1, Math.floor(geo.length / 40));
    const place = mainPlace(index, geo.filter((_, i) => i % step === 0));
    const homeIn = findNearestPlace(index, e.home.lat, e.home.lon)?.country;
    if (place && homeIn && place.country !== homeIn) where = t(locale, 'v41.event.name.country', { place: countryName(place.country, intlTag(locale)) });
    else if (place && place.share >= 0.5) where = t(locale, 'v41.event.name.town', { place: place.name });
  }
  if (!where) {
    const up = withAny(e.photos, MOUNTAIN), sea = withAny(e.photos, SEA), need = Math.max(2, e.photos.length * 0.2);
    if (Math.max(up, sea) >= need) where = t(locale, up > sea ? 'v41.event.name.mountain' : 'v41.event.name.sea');
  }
  return `${t(locale, weekend ? 'v41.event.name.weekend' : 'v41.event.name.trip')}${where ? ` ${where}` : ''}, ${monthOf(e.start, locale)}`;
}

/** Când se știe că s-a terminat: o propunere în ziua de Ajun ar pierde pozele de Crăciun. */
function closesAt(e: Pick<EventOffer, 'id' | 'kind' | 'end'>): number {
  const y = Number(e.id.split('-')[1]);
  if (e.kind === 'christmas') return new Date(y, 11, 27).getTime();
  if (e.kind === 'newyear') return new Date(y + 1, 0, 2).getTime();
  if (e.kind === 'easter') { const d = orthodoxEaster(y); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 2).getTime(); }
  const d = new Date(e.end);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (e.kind === 'trip' ? 2 : 1)).getTime();
}

interface Found { id: string; kind: Kind; start: number; end: number; photos: PhotoView[]; title?: string }

/** Ce nu vede buildEvents: ziua cuiva fără tort în poze și prima zi de școală. */
function extras(photos: readonly PhotoView[], birthdays: Record<string, Birthday>, hidden: ReadonlySet<string>, locale: Locale): Found[] {
  // O singură trecere, fără Date: găleți de 24 h, din care ziua adevărată se taie exact.
  const buckets = new Map<number, PhotoView[]>();
  let first = Infinity, last = -Infinity;
  for (const p of photos) {
    const at = p.capturedAt!, k = Math.floor(at / DAY), b = buckets.get(k);
    if (b) b.push(p); else buckets.set(k, [p]);
    if (at < first) first = at;
    if (at > last) last = at;
  }
  if (!buckets.size) return [];
  const onDay = (y: number, m: number, d: number) => {
    const from = new Date(y, m, d).getTime(), to = new Date(y, m, d + 1).getTime();
    return [...new Set([Math.floor(from / DAY), Math.floor((to - 1) / DAY)])].flatMap(k => buckets.get(k) ?? []).filter(p => p.capturedAt! >= from && p.capturedAt! < to);
  };
  const out: Found[] = [];
  const add = (kind: Kind, id: string, list: PhotoView[], title: string) => {
    const times = list.map(p => p.capturedAt!).sort((a, b) => a - b);
    out.push({ id, kind, photos: list, title, start: times[0], end: times[times.length - 1] });
  };
  for (let y = new Date(first).getFullYear(); y <= new Date(last).getFullYear(); y++) {
    for (const [name, b] of Object.entries(birthdays)) {
      if (hidden.has(name)) continue;
      const list = onDay(y, b.month - 1, b.day);
      if (list.length >= EVENT_MIN && list.filter(p => p.personNames.includes(name)).length >= 3) add('birthday', `bday-${new Date(y, b.month - 1, b.day).getTime()}`, list, birthdayTitle(name, b, y, locale));
    }
    for (let d = 1; d <= 16; d++) {
      const day = new Date(y, 8, d);
      if (day.getDay() === 0 || day.getDay() === 6) continue;
      const list = onDay(y, 8, d);
      if (list.length < EVENT_MIN) continue;
      const strong = list.filter(p => SCHOOL.test(`${(p.sceneTags ?? []).join(' ')} ${p.aiDescription ?? ''}`)).length;
      if (!strong || strong + withAny(list, SCHOOL_THINGS) < 3 || withPeople(list) < 3) continue;
      // Clopoțelul sună într-o luni, între 5 și 15 septembrie; altfel nu spunem „prima zi”.
      add('school', `school-${y}`, list, t(locale, day.getDay() === 1 && d >= 5 && d <= 15 ? 'v41.event.name.school' : 'v41.event.name.schoolStart', { year: y }));
      break;
    }
  }
  return out;
}

/** Destule dovezi ca să-l întrebăm? Întoarce propunerea sau `null`. */
function judge(e: Found, locale: Locale, birthdays: Record<string, Birthday>, hidden: Set<string>, home: () => Point | undefined): EventOffer | null {
  const own = eventPhotos(e.photos, hidden);
  // Cât se mai citește, nu știm care sunt bune.
  if (own.filter(p => p.status === 'pending' || p.status === 'candidate').length > own.length * 0.2) return null;
  const photos = goodPhotos(own);
  if (photos.length < EVENT_MIN) return null;
  const people = withPeople(photos);
  let title = e.title ?? '';
  let from: Point | undefined;
  if (e.kind === 'christmas' || e.kind === 'newyear' || e.kind === 'easter') {
    // Doar data nu ajunge: trei poze cu mașina, pe 25 decembrie, nu sunt Crăciunul.
    if (people < photos.length / 3 && withAny(photos, FESTIVE) < 2) return null;
  } else if (e.kind === 'birthday') {
    const w = whose(own, e.start, locale, birthdays);
    // Un tort la cofetărie nu e o zi de naștere: două semne diferite sau data știută.
    const signs = new Set(own.flatMap(tagsOf).filter(x => CAKE.has(x)));
    if (!w.known && (people < 2 || (signs.size < 2 && !signs.has('birthday')))) return null;
    title = w.title;
  } else if (e.kind === 'party') {
    const wedding = withAny(own, new Set(['wedding']));
    if (people < photos.length / 2) return null;
    title = `${t(locale, wedding >= 3 ? 'v41.event.name.wedding' : 'v41.event.name.party')} · ${dateOf(e.start, locale)}`;
  } else if (e.kind === 'trip') {
    if (e.end - e.start > MAX_TRIP_DAYS * DAY) return null;
    // Zile pline se întâmplă și acasă: o ieșire e departe de casă sau, fără locuri în poze, la munte ori la mare.
    const geo = located(own), h = geo.length >= 3 ? home() : undefined;
    if (h) {
      if (geo.filter(p => meters(h.lat, h.lon, p.gpsLatitude!, p.gpsLongitude!) > AWAY_M).length < geo.length * 0.6) return null;
      from = h;
    } else if (Math.max(withAny(own, MOUNTAIN), withAny(own, SEA)) < Math.max(4, own.length * 0.2)) return null;
    title = tripTitle({ ...e, photos }, locale);
  }
  return { id: e.id, kind: e.kind, start: e.start, end: e.end, title, photos, total: own.length, cover: coverFrom(photos) ?? [...photos].sort(byShow)[0], ...(from ? { home: from } : {}) };
}

export interface EventInput { photos: readonly PhotoView[]; collections: readonly CollectionRecord[]; locale: Locale; now?: number }

/** Propunerea de azi: aceeași toată ziua, cea mai nouă întâi. `null` = nimic, sau a răspuns deja azi. */
export function eventOfToday({ photos, collections, locale, now = Date.now() }: EventInput): EventOffer | null {
  const m = read();
  const today = m.day === startOfDay(now);
  if (today && m.id === '') return null;
  const birthdays = readBirthdays(), hidden = hiddenPeople();
  const pool = photos.filter(p => p.capturedAt !== undefined && p.capturedAt <= now && !p.aside && !p.poster);
  const found: Found[] = buildEvents(pool, baseLocale(locale)).map((e: MomentAlbum<PhotoView>) => ({ id: e.id, kind: e.kind!, start: e.start, end: e.end, photos: e.photos, title: e.title }));
  // Ziua ținută în weekend, cu tort, e aceeași zi de naștere: nu întrebăm și de data din calendar.
  const cakes = found.filter(e => e.kind === 'birthday');
  found.push(...extras(pool, birthdays, hidden, locale).filter(e => !cakes.some(c => c.id === e.id || (e.kind === 'birthday' && Math.abs(c.start - e.start) <= 11 * DAY && whose(c.photos, c.start, locale, birthdays).title === e.title))));
  found.sort((a, b) => Number(today && b.id === m.id) - Number(today && a.id === m.id) || b.start - a.start);

  let home: Point | undefined | null = null;
  const homeOnce = () => (home === null ? (home = homeOf(pool)) : home);
  let albums: { name: string; ids: Set<string> }[] | null = null;
  for (const e of found) {
    if (now < closesAt(e) || m.done.some(d => same(e, d))) continue;
    if ((m.shown[e.id] ?? 0) >= MAX_SHOWN && !(today && m.id === e.id)) continue;
    const offer = judge(e, locale, birthdays, hidden, homeOnce);
    if (!offer) continue;
    // Are deja album: făcut de om sau întors dintr-o copie de rezervă, pe un telefon nou.
    albums ??= collections.filter(c => !c.isPrivate).map(c => ({ name: c.name, ids: new Set(c.memberIds) }));
    if (albums.some(c => offer.photos.filter(p => c.ids.has(p.id)).length >= offer.photos.length * 0.6)) continue;
    return offer;
  }
  return null;
}

/* ── Albumul ── */
/** Face albumul (colecție obișnuită) și îl ține minte. Un nume scris de om care există deja: pozele intră acolo. */
export async function saveEvent(e: Span, name: string, photos: readonly PhotoView[], typed = false): Promise<boolean> {
  const s = useStore.getState(), trimmed = name.trim();
  if (!trimmed || !photos.length) return false;
  const twin = s.collections.find(c => !c.isPrivate && c.name === trimmed);
  const title = twin && !typed ? `${trimmed} (${new Date(e.start).toLocaleDateString(intlTag(s.locale), { day: 'numeric', month: 'short' })})` : trimmed;
  const album = twin && typed ? twin : await s.createCollection(title);
  if (!album) return false;
  await s.addPhotosToCollection(album.id, photos.map(p => p.id));
  answerEvent(e, album.id);
  s.setNotice(t(s.locale, 'v41.event.saved', { name: title }));
  return true;
}

/** Albumele omului, ca momente, din colecții; cele mai noi întâi. Dosarele doar cu bonuri și capturi rămân la ele. */
export function savedAlbums(collections: readonly CollectionRecord[], photos: readonly PhotoView[]): MomentAlbum<PhotoView>[] {
  const open = collections.filter(c => !c.isPrivate && c.memberIds.length);
  if (!open.length) return [];
  const want = new Set(open.flatMap(c => c.memberIds));
  const byId = new Map(photos.filter(p => want.has(p.id) && !p.aside).map(p => [p.id, p]));
  const hidden = hiddenPeople();
  const at = (p: PhotoView) => p.capturedAt ?? p.importedAt;
  return open.flatMap(c => {
    const list = c.memberIds.map(id => byId.get(id)).filter((p): p is PhotoView => !!p).sort((a, b) => at(a) - at(b));
    if (!list.length) return [];
    const face = list.filter(p => !p.personNames.some(n => hidden.has(n)));
    const from = face.length ? face : list;
    return [{ id: `album-${c.id}`, album: c.id, start: at(list[0]), end: at(list[list.length - 1]), photos: list, cover: coverFrom(from) ?? [...from].sort(byShow)[0], part: 'morning' as const, title: c.name }];
  }).sort((a, b) => b.start - a.start);
}
