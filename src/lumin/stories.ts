/**
 * lumin/stories.ts
 * „Poveștile” de pe Azi: câteva cadre pe tot ecranul, făcute din ce știe deja
 * aplicația (amintirea de azi, cele mai bune poze, ce așteaptă, seriile, oamenii).
 * Logică pură: primește pozele și ora, întoarce cel mult șase povești.
 */
import type { PhotoView } from '../state/store';
import { startOfDay } from '../core/todayDigest';
import { photoTime } from './days';
import { onThisDay } from './momentAlbums';
import { yearSeason, yearStats } from './yearStats';
import { coverScore, frameOf } from './beauty';
import { coverable } from './coverable';
import { withoutHidden } from './hiddenPeople';

export type StoryKind = 'year' | 'today' | 'day' | 'lastDay' | 'memory' | 'best' | 'waiting' | 'series' | 'person' | 'forgotten';
export interface Story {
  id: string;
  kind: StoryKind;
  cover: PhotoView;
  photos: PhotoView[];
  /** memory: câți ani au trecut. */
  years?: number;
  /** year: anul rezumat. */
  year?: number;
  /** series: câte serii. */
  sets?: number;
  /** person: numele. */
  person?: string;
  /** day: câte au rămas păstrate azi. */
  keptCount?: number;
  /** best: din ultima săptămână (altfel din toată galeria). */
  recent?: boolean;
}

const DAY = 86_400_000;
const byScore = (a: PhotoView, b: PhotoView) => coverScore(b) - coverScore(a);
/** Ca `sort(byScore).slice(0, n)`, dintr-o trecere: din zece mii de poze păstrate trebuie doar câteva. */
export function topOf(list: readonly PhotoView[], n: number): PhotoView[] {
  const top: PhotoView[] = [];
  for (const p of list) {
    if (top.length === n && byScore(p, top[n - 1]) >= 0) continue;
    let i = top.length;
    while (i > 0 && byScore(p, top[i - 1]) < 0) i--;
    top.splice(i, 0, p);
    if (top.length > n) top.pop();
  }
  return top;
}
/** Coperta unei povești: întâi o poză cu oameni (o captură de ecran nu are ce căuta acolo — raportat). */
const coverOf = (list: readonly PhotoView[]): PhotoView => {
  // Fără capturi, documente sau meme ca imagine mare, chiar nemarcate la import.
  const ok = list.filter(coverable);
  const pool = ok.length ? ok : list;
  const people = pool.filter(p => (p.faceCount ?? 0) > 0);
  return topOf(people.length ? people : pool, 1)[0];
};

export function buildStories(allPhotos: readonly PhotoView[], now = Date.now(), ritualDoneToday = false): Story[] {
  // Oamenii ascunși din amintiri nu apar în povești (lumin/hiddenPeople.ts).
  const photos = withoutHidden(allPhotos);
  const out: Story[] = [];
  const used = new Set<string>();
  const push = (s: Story) => { if (!used.has(s.cover.id)) { used.add(s.cover.id); out.push(s); } };
  const kept = photos.filter(p => p.status === 'selected' && !p.aside);

  // 0. Ritualul zilei: pozele de azi, alese într-un minut (o dată pe zi).
  const today = startOfDay(now);
  const todays = photos.filter(p => !p.aside && startOfDay(photoTime(p)) === today);
  if (todays.length >= 3 && !ritualDoneToday) {
    const list = [...todays].sort((a, b) => photoTime(a) - photoTime(b));
    push({ id: 'today', kind: 'today', cover: coverOf(list), photos: list });
  }

  // Azi e despre azi (raportat: prima poveste era „Oamenii tăi”, nu ziua de azi). Ritualul
  // terminat sau sub 3 poze: tot ziua de azi deschide, cu cele mai bune poze ale ei.
  if (todays.length && !out.some(s => s.kind === 'today')) {
    const list = [...todays].sort(byScore);
    push({ id: 'day', kind: 'day', cover: coverOf(list), photos: list, keptCount: todays.filter(p => p.status === 'selected').length });
  }

  // 1. Amintirea de azi (acum un an, doi…).
  const mem = onThisDay(photos as PhotoView[], now)[0];
  if (mem?.photos.length) {
    const list = [...mem.photos].sort(byScore);
    push({ id: `memory-${mem.years}`, kind: 'memory', cover: list[0], photos: list, years: mem.years });
  }

  // Nicio poză azi și nicio amintire: ultima zi în care ai făcut poze (ieri, alaltăieri…).
  if (!todays.length && !out.some(s => s.kind === 'memory')) {
    const last = kept.filter(p => startOfDay(photoTime(p)) < today).sort((a, b) => photoTime(b) - photoTime(a))[0];
    if (last) {
      const d = startOfDay(photoTime(last));
      const list = kept.filter(p => startOfDay(photoTime(p)) === d).sort(byScore);
      push({ id: `last-${d}`, kind: 'lastDay', cover: coverOf(list), photos: list.slice(0, 24) });
    }
  }

  // Sfârșit de an: „Anul tău în poze” (25 nov. – 15 ian.), imediat după ziua de azi: prima poveste
  // e mereu despre azi (raportat: între 25 nov. și 15 ian. deschidea „Anul tău”, nu ziua de azi).
  const season = yearSeason(now);
  const ys = season ? yearStats(photos, season) : null;
  if (ys && ys.best.length) {
    const cover = ys.best.find(p => !used.has(p.id) && coverable(p)) ?? ys.best.find(coverable) ?? ys.best[0];
    push({ id: `year-${ys.year}`, kind: 'year', cover, photos: ys.best, year: ys.year });
  }

  // 2. Cea mai frumoasă: din ultima săptămână, altfel una din cele mai bune 30, alta în fiecare zi.
  const week = kept.filter(p => photoTime(p) >= now - 7 * DAY).sort(byScore);
  if (week.length >= 2) push({ id: 'best-week', kind: 'best', cover: week[0], photos: week.slice(0, 12), recent: true });
  else if (kept.length >= 3) {
    const top = topOf(kept, 30);
    const star = top[Math.floor(now / DAY) % top.length];
    const day = startOfDay(photoTime(star));
    const same = kept.filter(p => p.id !== star.id && startOfDay(photoTime(p)) === day).sort(byScore);
    push({ id: `best-${star.id}`, kind: 'best', cover: star, photos: [star, ...same].slice(0, 12) });
  }

  // 3. Ce așteaptă decizia omului.
  const waiting = photos.filter(p => !p.aside && (p.status === 'review' || p.status === 'pending' || p.status === 'candidate'));
  if (waiting.length) {
    const list = [...waiting].sort((a, b) => photoTime(b) - photoTime(a));
    push({ id: 'waiting', kind: 'waiting', cover: coverOf(list), photos: list });
  }

  // 4. Seriile: pozele în plus, aproape la fel.
  const groups = new Map<string, PhotoView[]>();
  for (const p of photos) {
    if (!p.groupId || p.aside) continue;
    const g = groups.get(p.groupId);
    if (g) g.push(p); else groups.set(p.groupId, [p]);
  }
  let sets = 0;
  const extras: PhotoView[] = [];
  let seriesCover: PhotoView | null = null;
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const best = frameOf(g);
    const rest = g.filter(p => p !== best && p.status !== 'selected' && p.mediaUri);
    if (rest.length) { sets++; extras.push(...rest); if (!seriesCover || rest.length > 2) seriesCover = best; }
  }
  if (extras.length >= 3 && seriesCover) push({ id: 'series', kind: 'series', cover: seriesCover, photos: extras, sets });

  // 5. Omul care apare cel mai des.
  const people = new Map<string, PhotoView[]>();
  for (const p of kept) for (const n of p.personNames ?? []) { const l = people.get(n); if (l) l.push(p); else people.set(n, [p]); }
  const topPerson = [...people.entries()].sort((a, b) => b[1].length - a[1].length)[0];
  if (topPerson && topPerson[1].length >= 3) {
    const list = [...topPerson[1]].sort(byScore);
    const cover = list.find(p => !used.has(p.id)) ?? list[0];
    push({ id: `person-${topPerson[0]}`, kind: 'person', cover, photos: list.slice(0, 24), person: topPerson[0] });
  }

  // 6. O poză frumoasă, mai veche de un an.
  const old = topOf(kept.filter(p => photoTime(p) < now - 365 * DAY && !used.has(p.id)), 12);
  if (old.length) {
    const star = old[Math.floor(now / (7 * DAY)) % old.length];
    push({ id: `forgotten-${star.id}`, kind: 'forgotten', cover: star, photos: [star, ...old.filter(p => p !== star)] });
  }

  return out.slice(0, 8);
}
