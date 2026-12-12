/**
 * lumin/dayPhoto.ts
 * Alegerea „pozei zilei" pentru eroul din Azi (redesign C): cea mai bună poză
 * PĂSTRATĂ de azi; dacă azi nu s-a păstrat nimic, cea mai bună din ultimele
 * 7 zile; dacă nici acolo nu e nimic păstrat, null — ecranul arată rezerva
 * (plăcile din D). „Cea mai bună" e criteriul pe care aplicația îl folosește
 * deja pentru coperte: beautyScore (scorul estetic + gustul omului) cu bonus
 * dacă apar oameni numiți — aceeași formulă ca vechiul useHeroPick — și poza
 * trebuie să poată fi copertă (coverable: nu capturi, documente, meme).
 * Funcție pură, fără React, ca să se poată testa.
 */
import { beautyScore, type BeautyInput } from './beauty';
import { coverable } from './coverable';
import { photoTime, type DayPhoto } from './days';
import { startOfDay } from '../core/todayDigest';

/** Câmpurile de care au nevoie beautyScore și coverable, peste DayPhoto.
 *  (Nu extinde CoverInput direct: `aside` are alt tip acolo.) */
export interface DayPhotoInput extends DayPhoto, BeautyInput {
  personNames?: string[];
  fileName?: string;
  sceneTags?: string[];
  textCoverage?: number;
}

export interface DayPick<P extends DayPhotoInput = DayPhotoInput> {
  photo: P;
  scope: 'today' | 'week';
  /** Candidatele din fereastra aleasă, ordonate descrescător după scor: prima e aleasa. */
  list: P[];
}

const DAY_MS = 86_400_000;

/** Scorul existent pentru „cea mai bună poză de copertă" (beauty.ts + oameni numiți). */
export function dayPhotoScore(p: DayPhotoInput): number {
  return beautyScore(p) + (p.personNames?.length ? 0.6 : 0);
}

function ranked<P extends DayPhotoInput>(pool: readonly P[]): P[] {
  return [...pool].sort((a, b) =>
    dayPhotoScore(b) - dayPhotoScore(a)
    || photoTime(b) - photoTime(a)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function pickDayPhoto<P extends DayPhotoInput>(photos: readonly P[], now: number = Date.now()): DayPick<P> | null {
  const kept = photos.filter(p => p.status === 'selected' && coverable(p));
  if (!kept.length) return null;
  const todayStart = startOfDay(now);
  const inWindow = (daysBack: number) => kept.filter(p => {
    const t = photoTime(p);
    return t >= todayStart - daysBack * DAY_MS && t < todayStart + DAY_MS;
  });
  const today = inWindow(0);
  if (today.length) {
    const list = ranked(today);
    return { photo: list[0], scope: 'today', list };
  }
  const week = inWindow(6);
  if (!week.length) return null;
  const list = ranked(week);
  return { photo: list[0], scope: 'week', list };
}
