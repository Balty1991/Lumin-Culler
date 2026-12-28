/**
 * lumin/momentAlbums.ts
 * Albume care se fac singure, pe momente: pozele făcute într-un interval de
 * câteva ore, fără o pauză mare între ele, sunt un „moment” — „Parc · marți
 * după-amiaza”. Numele vine din ce a recunoscut AI-ul cel mai des în poze,
 * coperta e cea mai bună poză păstrată.
 */
import { byShow, flaw } from './beauty';
import { pickFolderSceneTag, translateSceneTag } from '../core/sceneTagLabels';
import { hiddenPeople } from './hiddenPeople';
import { birthdayOf } from './birthdays';

export interface AlbumPhoto {
  id: string;
  capturedAt?: number;
  status: string;
  aiScore: number;
  aside?: string;
  sceneTags?: string[];
  personNames: string[];
  lqip?: string;
}

export interface MomentAlbum<P extends AlbumPhoto = AlbumPhoto> {
  id: string;
  start: number;
  end: number;
  photos: P[];
  cover: P;
  /** Eticheta de scenă dominantă (deja tradusă) sau numele cuiva din poze. */
  subject?: string;
  part: 'morning' | 'afternoon' | 'evening' | 'night';
  /** Numele unui eveniment (Crăciun, zi de naștere, vacanță); când e dat, e titlul albumului. */
  title?: string;
  /** Colecția din care vine, când e un album păstrat de om (eventOffer.ts). */
  album?: string;
  /** Felul evenimentului, pentru pictogramă. */
  kind?: EventKind;
}

export type EventKind = 'christmas' | 'newyear' | 'easter' | 'birthday' | 'party' | 'trip';

/** O pauză mai mare de atât desparte două momente. */
export const ALBUM_GAP_MS = 90 * 60_000;
const MIN_ALBUM = 3;
/** Sub o săptămână, o poză nu e încă amintire — vezi onThisDay. */
const MIN_MEMORY_AGE_MS = 7 * 86_400_000;

function partOfDay(at: number): MomentAlbum['part'] {
  const h = new Date(at).getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 18) return 'afternoon';
  if (h >= 18 && h < 23) return 'evening';
  return 'night';
}

export function buildMomentAlbums<P extends AlbumPhoto>(photos: readonly P[], locale: 'ro' | 'en'): MomentAlbum<P>[] {
  const timed = photos.filter(p => p.capturedAt !== undefined && !p.aside).sort((a, b) => a.capturedAt! - b.capturedAt!);
  const groups: P[][] = [];
  for (const p of timed) {
    const g = groups[groups.length - 1];
    if (g && p.capturedAt! - g[g.length - 1].capturedAt! <= ALBUM_GAP_MS) g.push(p);
    else groups.push([p]);
  }
  return groups.filter(g => g.length >= MIN_ALBUM).reverse().map(g => {
    const counts = new Map<string, number>();
    for (const p of g) {
      const tag = pickFolderSceneTag(p.sceneTags);
      if (tag) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    const names = new Map<string, number>();
    for (const p of g) for (const n of p.personNames) names.set(n, (names.get(n) ?? 0) + 1);
    const topName = [...names.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const topTag = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const kept = g.filter(p => p.status === 'selected');
    const cover = [...(kept.length ? kept : g)].sort(byShow)[0];
    const subject = topName ?? (topTag ? translateSceneTag(topTag, locale) : undefined);
    return {
      id: `${g[0].id}-${g.length}`,
      start: g[0].capturedAt!,
      end: g[g.length - 1].capturedAt!,
      photos: g,
      cover,
      subject: subject ? subject.charAt(0).toUpperCase() + subject.slice(1) : undefined,
      part: partOfDay(g[0].capturedAt!)
    };
  });
}

/**
 * Ziua din an (1–366) a unei perechi lună/zi, proiectată în anul dat.
 * Date.UTC normalizează singur ce nu există în anul-țintă: 29 februarie
 * devine 1 martie în anii fără 29 — exact unde vrea omul să o vadă.
 */
function dayOfYear(year: number, month: number, day: number): number {
  return Math.round((Date.UTC(year, month, day) - Date.UTC(year, 0, 1)) / 86_400_000) + 1;
}

const MEAN_YEAR_MS = 365.2425 * 86_400_000;
/** Pozele care ar putea fi „aceeași zi” pentru una din următoarele `days` zile (sită largă, fără calendar). */
export function aroundDays<P extends { capturedAt?: number }>(photos: readonly P[], now: number, days: number): P[] {
  const slack = 5 * 86_400_000;
  return photos.filter(p => {
    if (p.capturedAt === undefined || p.capturedAt > now + days * 86_400_000) return false;
    // Cât mai e până la următoarea aniversare a pozei.
    const left = MEAN_YEAR_MS - ((((now - p.capturedAt) % MEAN_YEAR_MS) + MEAN_YEAR_MS) % MEAN_YEAR_MS);
    return left <= days * 86_400_000 + slack || left >= MEAN_YEAR_MS - slack;
  });
}

/** Aceeași zi (lună și zi), din anii trecuți: „Acum un an”. */
export function onThisDay<P extends AlbumPhoto>(photos: readonly P[], now: number = Date.now()): { years: number; photos: P[] }[] {
  const today = new Date(now);
  const thisYear = today.getFullYear();
  const todayDoy = dayOfYear(thisYear, today.getMonth(), today.getDate());
  const yearLen = dayOfYear(thisYear, 11, 31);
  const byYear = new Map<number, P[]>();
  // Amintirile respectă omul (Muse val 5, V4-1/V4-2): fără pozele respinse de el și fără
  // oamenii pe care i-a ascuns („Nu-l arăta în amintiri”), pe ORICE suprafață care trece pe
  // aici — secțiunea de pe Azi, notificarea de dimineață, acțiunile ei, widgetul.
  const hidden = hiddenPeople();
  for (const p of photos) {
    if (p.capturedAt === undefined || p.aside) continue;
    if (p.status === 'rejected') continue;
    if (hidden.size && p.personNames?.some(n => hidden.has(n))) continue;
    // Cu toleranța circulară, pozele de aseară (31 decembrie) ar intra pe
    // 1 ianuarie ca „acum un an” — o poză de o zi nu e amintire, e doar ieri.
    if (now - p.capturedAt < MIN_MEMORY_AGE_MS) continue;
    // Sită ieftină înainte de calendar: departe de ziua de azi cu peste 5 zile, în orice an, nu poate fi
    // amintirea ei. Un Date pentru fiecare poză, de 15 ori la pornire, însemna jumătate de secundă la 20.000.
    const phase = (now - p.capturedAt) % MEAN_YEAR_MS;
    if (Math.min(phase, MEAN_YEAR_MS - phase) > 5 * 86_400_000) continue;
    const d = new Date(p.capturedAt);
    if (d.getFullYear() >= thisYear) continue;
    // Toleranța de ±1 zi (poze de la miezul nopții, fusuri orare) măsurată pe
    // cercul anului, nu pe calendarul lunii: forma veche — aceeași lună și
    // |ziua lunii| ≤ 1 — nu trecea niciodată granița de lună sau de an, deci
    // pozele din 31 decembrie nu apăreau pe 1 ianuarie, iar cele de pe 1 ale
    // lunii nu apăreau în ultima zi a lunii dinainte.
    const apart = Math.abs(dayOfYear(thisYear, d.getMonth(), d.getDate()) - todayDoy);
    if (Math.min(apart, yearLen - apart) > 1) continue;
    const list = byYear.get(d.getFullYear()) ?? [];
    list.push(p);
    byYear.set(d.getFullYear(), list);
  }
  return [...byYear.entries()].sort((a, b) => b[0] - a[0]).map(([year, list]) => ({
    years: today.getFullYear() - year,
    photos: [...list].sort((a, b) => (b.status === 'selected' ? 1 : 0) - (a.status === 'selected' ? 1 : 0) || byShow(a, b)).slice(0, 6)
  }));
}

const DAY = 86_400_000;
const dayStart = (at: number) => { const d = new Date(at); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Paștele ortodox (calendarul iulian, mutat în gregorian): duminica. */
export function orthodoxEaster(year: number): Date {
  const a = year % 4, b = year % 7, c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  return new Date(year, month - 1, day + 13);
}

const formats = new Map<boolean, Intl.DateTimeFormat>();
function dateFormat(ro: boolean): Intl.DateTimeFormat {
  let f = formats.get(ro);
  if (!f) { f = new Intl.DateTimeFormat(ro ? 'ro-RO' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); formats.set(ro, f); }
  return f;
}

/** `toLocaleDateString` face un formator nou la fiecare apel; la o sută de vacanțe se simțea. */
const short = new Map<string, Intl.DateTimeFormat>();
function shortDate(at: number, ro: boolean, o: Intl.DateTimeFormatOptions): string {
  const key = `${ro}|${o.month ?? ''}|${o.year ?? ''}`;
  let f = short.get(key);
  if (!f) { f = new Intl.DateTimeFormat(ro ? 'ro-RO' : 'en-GB', o); short.set(key, f); }
  return f.format(new Date(at));
}

const BIRTHDAY_TAGS = new Set(['birthday', 'cake', 'candle', 'balloon', 'gift', 'confetti']);
const PARTY_TAGS = new Set(['party', 'wedding', 'celebration', 'ceremony', 'festival', 'fireworks']);
const TRIP_TAGS = new Set(['beach', 'sea', 'ocean', 'mountain', 'travel', 'holiday', 'pool', 'lake', 'hotel', 'airport', 'island', 'snow']);

function albumOf<P extends AlbumPhoto>(list: P[], id: string, title: string, kind: EventKind): MomentAlbum<P> {
  const g = [...list].sort((a, b) => a.capturedAt! - b.capturedAt!);
  const kept = g.filter(p => p.status === 'selected');
  const cover = (kept.length ? kept : g).reduce((a, b) => (byShow(b, a) < 0 ? b : a));
  return { id, start: g[0].capturedAt!, end: g[g.length - 1].capturedAt!, photos: g, cover, part: partOfDay(g[0].capturedAt!), title, kind };
}

function topName(list: readonly AlbumPhoto[]): string | undefined {
  const names = new Map<string, number>();
  for (const p of list) for (const n of p.personNames) names.set(n, (names.get(n) ?? 0) + 1);
  return [...names.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/**
 * Evenimentele din galerie, găsite singure: Crăciunul, Revelionul și Paștele
 * (după dată), zilele de naștere și petrecerile (după ce vede AI-ul în poze:
 * tort, lumânări, baloane), și vacanțele — zile la rând cu mult mai multe poze
 * decât de obicei sau cu mare, munte, piscină.
 */
export function buildEvents<P extends AlbumPhoto>(photos: readonly P[], locale: 'ro' | 'en'): MomentAlbum<P>[] {
  const ro = locale !== 'en';
  const timed = photos.filter(p => p.capturedAt !== undefined && !p.aside);
  const byDay = new Map<number, P[]>();
  // Pozele vin aproape mereu în ordine: ziua celei dinainte ține și pentru următoarele, fără încă un calendar pentru
  // fiecare (la 30.000 de poze, jumătate din timp). Sub 20 de ore de la miezul nopții, ora de vară nu o poate muta.
  let day = NaN;
  for (const p of timed) {
    if (!(p.capturedAt! >= day && p.capturedAt! < day + 20 * 3_600_000)) day = dayStart(p.capturedAt!);
    const list = byDay.get(day);
    if (list) list.push(p); else byDay.set(day, [p]);
  }
  const out: MomentAlbum<P>[] = [];
  const used = new Set<number>();
  const years = [...new Set([...byDay.keys()].map(at => new Date(at).getFullYear()))];
  const span = (from: Date, days: number) => Array.from({ length: days }, (_, i) => dayStart(from.getTime() + i * DAY + 3_600_000));
  const holiday = (days: number[], id: string, title: string, kind: EventKind) => {
    const list = days.flatMap(d => byDay.get(d) ?? []);
    if (list.length < 3) return;
    days.forEach(d => used.add(d));
    out.push(albumOf(list, id, title, kind));
  };
  for (const y of years) {
    holiday(span(new Date(y, 11, 24), 3), `xmas-${y}`, ro ? `Crăciunul ${y}` : `Christmas ${y}`, 'christmas');
    const easter = orthodoxEaster(y);
    holiday(span(new Date(easter.getTime() - DAY), 3), `easter-${y}`, ro ? `Paștele ${y}` : `Easter ${y}`, 'easter');
  }
  // Revelionul trece granița de an: jumătate din el (1 ianuarie) aparține
  // anului următor, care poate să nu aibă nicio altă poză în galerie. Căutat
  // doar în bucla pe anii cu poze, pozele numai de 1 ianuarie nu formau
  // niciodată album — de aceea trecerea se face și pe anul dinaintea fiecărui
  // an cu poze. (În bucla lui proprie și după sărbătorile din an, ca zilele
  // consumate să fie aceleași ca înainte.)
  for (const y of new Set(years.flatMap(y => [y, y - 1]))) {
    holiday([...span(new Date(y, 11, 31), 1), ...span(new Date(y + 1, 0, 1), 1)], `ny-${y}`, ro ? `Revelionul ${y + 1}` : `New Year ${y + 1}`, 'newyear');
  }
  // Zile de naștere și petreceri: o zi în care mai multe poze arată tort, lumânări, baloane...
  for (const [d, list] of byDay) {
    if (used.has(d) || list.length < 4) continue;
    const bday = list.filter(p => p.sceneTags?.some(t => BIRTHDAY_TAGS.has(t.toLowerCase()))).length;
    const party = list.filter(p => p.sceneTags?.some(t => PARTY_TAGS.has(t.toLowerCase()))).length;
    if (bday < 2 && party < 2) continue;
    // Data scrisă doar pentru zilele care chiar devin album: formatarea pentru fiecare zi,
    // la fiecare lot de poze citite, era cel mai scump pas din recalcularea ecranelor
    // (profilul din 12 nov.: ~70% din timp, pe o galerie de 1500 de poze).
    const date = dateFormat(ro).format(new Date(d));
    if (bday >= 2) {
      const who = topName(list);
      used.add(d);
      out.push(albumOf(list, `bday-${d}`, who ? `${birthdayOf(who, ro ? 'ro' : 'en')} · ${date}` : (ro ? `Zi de naștere · ${date}` : `Birthday · ${date}`), 'birthday'));
    } else if (party >= 2) {
      used.add(d);
      out.push(albumOf(list, `party-${d}`, ro ? `Petrecere · ${date}` : `Party · ${date}`, 'party'));
    }
  }
  // Vacanțe: cel puțin 2 zile la rând, fiecare cu mult peste ziua obișnuită (sau cu peisaje de vacanță).
  const counts = [...byDay.values()].map(l => l.length).sort((a, b) => a - b);
  const median = counts[Math.floor(counts.length / 2)] ?? 0;
  const busy = (d: number) => {
    const list = byDay.get(d);
    if (!list || used.has(d)) return false;
    const tripLike = list.filter(p => p.sceneTags?.some(t => TRIP_TAGS.has(t.toLowerCase()))).length >= Math.max(2, list.length * 0.25);
    return list.length >= Math.max(8, median * 2.5) || (tripLike && list.length >= 4);
  };
  const days = [...byDay.keys()].sort((a, b) => a - b);
  for (let i = 0; i < days.length; i++) {
    if (!busy(days[i])) continue;
    let j = i;
    while (j + 1 < days.length && days[j + 1] - days[j] <= DAY * 1.5 && busy(days[j + 1])) j++;
    if (j > i) {
      const run = days.slice(i, j + 1);
      const list = run.flatMap(d => byDay.get(d)!);
      const fmt = (d: number, o: Intl.DateTimeFormatOptions) => shortDate(d, ro, o);
      // Peste granița de lună (sau de an), și începutul primește luna lui:
      // „30–2 feb. 2026” se citea ca și cum vacanța ar fi început în februarie.
      const first = new Date(run[0]);
      const last = new Date(run[run.length - 1]);
      const sameMonth = first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear();
      const range = sameMonth
        ? `${fmt(run[0], { day: 'numeric' })}–${fmt(run[run.length - 1], { day: 'numeric', month: 'short', year: 'numeric' })}`
        : `${fmt(run[0], { day: 'numeric', month: 'short' })} – ${fmt(run[run.length - 1], { day: 'numeric', month: 'short', year: 'numeric' })}`;
      run.forEach(d => used.add(d));
      out.push(albumOf(list, `trip-${run[0]}`, ro ? `Vacanță · ${range}` : `Trip · ${range}`, 'trip'));
    }
    i = j;
  }
  return out.sort((a, b) => b.start - a.start);
}

/**
 * „Cele mai bune 30” dintr-o vacanță de 300: timpul împărțit în `n` bucăți
 * egale (ca să fie și începutul, și sfârșitul, și fiecare loc), iar din fiecare
 * bucată cea mai bună poză (păstrată întâi, apoi cu oameni, apoi scor). Dacă
 * unele bucăți sunt goale, golurile se umplu cu următoarele cele mai bune.
 */
export function bestSpread<P extends AlbumPhoto>(photos: readonly P[], n: number): P[] {
  const list = photos.filter(p => p.capturedAt !== undefined);
  if (list.length <= n) return [...list];
  const score = (p: P) => (p.status === 'selected' ? 1000 : 0) + (p.personNames.length ? 15 : 0) + p.aiScore - 12 * flaw(p);
  const start = Math.min(...list.map(p => p.capturedAt!));
  const end = Math.max(...list.map(p => p.capturedAt!));
  const span = Math.max(1, end - start + 1);
  const buckets = new Map<number, P>();
  for (const p of list) {
    const b = Math.min(n - 1, Math.floor(((p.capturedAt! - start) / span) * n));
    const cur = buckets.get(b);
    if (!cur || score(p) > score(cur)) buckets.set(b, p);
  }
  const chosen = new Set(buckets.values());
  for (const p of [...list].sort((a, b) => score(b) - score(a))) {
    if (chosen.size >= n) break;
    chosen.add(p);
  }
  return [...chosen].sort((a, b) => a.capturedAt! - b.capturedAt!);
}
