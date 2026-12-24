/**
 * lumin/studioNeeds.ts
 * Ce îi lipsește unei creații ca să se poată face, în cifre, și pozele potrivite ca s-o faci.
 * Înainte, o creație fără poze destule răspundea cu un mesaj scurt care dispărea și lăsa omul
 * fără nimic de făcut. Logică pură, testată.
 */
import { byShow } from './beauty';
import type { PhotoView } from '../state/store';
import { photoTime } from './days';
import { familyRound } from './FamilyPick';
import { withoutHidden } from './hiddenPeople';
import { duelPairs, photoProfile, profilePeriod } from './insights';
import { yearDays } from './moments';
import { weekPicks } from './reelPicks';

/** Unde duce butonul: la sortarea pozelor potrivite, la Oameni, în Galerie sau la adăugat poze. */
export type NeedGo = 'sort' | 'people' | 'gallery' | 'add';
export interface Need {
  /** Ce fel de poze lipsesc (cheia textului). */
  what: 'people' | 'kept' | 'photos' | 'days' | 'series' | 'names';
  have: number;
  need: number;
  /** Pozele potrivite, cele mai bune întâi, de păstrat. */
  ids: string[];
  /** Poze la care fețele încă nu s-au căutat: pot completa singure. */
  pending: number;
  go: NeedGo;
}

const DAY = 86_400_000;
const hasPeople = (p: PhotoView) => (p.faceCount ?? 0) > 0 || p.personNames.length > 0;

/** Pozele „Luna pentru bunici”: cu oameni, din ultima lună, una din fiecare serie, cele mai bune întâi. */
export function familyMonth(all: readonly PhotoView[], now = Date.now(), max = 20): string[] {
  const recent = withoutHidden(all).filter(p => !p.aside && p.status === 'selected' && photoTime(p) >= now - 31 * DAY);
  const seen = new Set<string>();
  const best = (list: PhotoView[]) => list.sort(byShow).filter(p => !p.groupId || (!seen.has(p.groupId) && !!seen.add(p.groupId)));
  const people = best(recent.filter(hasPeople));
  // Cât fețele încă se caută, „nicio poză cu oameni” ar fi fals: intră și cele necitite, după oameni.
  // Se numără după serii: trei cadre ale aceleiași clipe sunt o singură poză.
  const pool = people.length >= 3 ? people : [...people, ...best(recent.filter(p => p.facesPending && !hasPeople(p)))];
  return pool.slice(0, max).map(p => p.id);
}

/** Ce lipsește, sau null când creația se poate deschide. */
export function needOf(tool: string, all: readonly PhotoView[], now = Date.now()): Need | null {
  const photos = withoutHidden(all).filter(p => !p.aside);
  const live = photos.filter(p => p.status !== 'rejected');
  const undecided = (from: number, test: (p: PhotoView) => boolean = () => true) => live
    .filter(p => p.status !== 'selected' && photoTime(p) >= from && test(p)).sort((a, b) => b.aiScore - a.aiScore).slice(0, 40).map(p => p.id);
  const make = (what: Need['what'], have: number, need: number, ids: string[], go: NeedGo, pending = 0): Need | null =>
    have >= need ? null : { what, have, need, ids, pending, go: ids.length ? 'sort' : !live.length ? 'add' : go };
  const month = now - 31 * DAY;
  const kept = live.filter(p => p.status === 'selected');
  switch (tool) {
    case 'family': {
      const have = familyMonth(all, now).length;
      return make('people', have, 3, undecided(month, p => hasPeople(p) || !!p.facesPending), 'gallery', live.filter(p => p.facesPending && photoTime(p) >= month).length);
    }
    case 'reel': return make('kept', kept.length, 2, undecided(0), 'gallery');
    case 'week': case 'recaps': return make('kept', weekPicks(all, 6, now).length, 3, undecided(now - 7 * DAY), 'gallery');
    case 'collage': case 'film': return make('photos', live.length, 2, [], 'gallery');
    case 'card': return make('photos', live.length, 1, [], 'gallery');
    case 'together': return make('photos', familyRound(photos, now).length, 2, [], 'gallery');
    case 'yearMin': {
      const years = [...new Set(photos.filter(p => p.capturedAt).map(p => new Date(p.capturedAt!).getFullYear()))];
      return make('days', Math.max(0, ...years.map(y => yearDays(photos, y).length)), 10, [], 'gallery');
    }
    case 'joy': return make('people', live.filter(hasPeople).length, 1, [], 'gallery', live.filter(p => p.facesPending).length);
    case 'profile': case 'cover': {
      const { from, to } = profilePeriod(now);
      return make('photos', photoProfile(photos, from, to).total, 1, [], 'gallery');
    }
    case 'duel': return make('series', duelPairs(photos, 1).length, 1, [], 'gallery');
    case 'links': {
      const names = new Map<string, number>();
      for (const p of photos) for (const n of p.personNames) names.set(n, (names.get(n) ?? 0) + 1);
      return make('names', [...names.values()].filter(n => n >= 3).length, 2, [], 'people');
    }
    default: return null;
  }
}
