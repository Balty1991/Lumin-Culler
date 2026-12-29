import { startOfDay } from '../core/todayDigest';
import { photoTime } from './days';
import { localDayKey } from './dailyAssistant';
import type { PhotoView } from '../state/store';

/**
 * lumin/weekOrder.ts
 * „Săptămâna ta, în ordine”: o dată pe săptămână, câte poze ai făcut, câte sunt deja alese și de câte mai
 * întreabă AI-ul. Despre ordine și alegere, nu despre spațiu (cerut de Alin). Cifre reale, fără promisiuni.
 */
export interface WeekOrder { made: number; kept: number; sorted: number; ask: string[] }

/** Sub atât, săptămâna nu merită un mesaj. */
export const WEEK_ORDER_MIN = 10;

export const isSunday = (now = Date.now()): boolean => new Date(now).getDay() === 0;
/** Rândul stă pe Azi duminica și luni; mesajul de seară, doar duminica. */
export const weekOrderShown = (now = Date.now()): boolean => { const d = new Date(now).getDay(); return d === 0 || d === 1; };

/** Luni–duminică; lunea, săptămâna care tocmai s-a încheiat. `null` = prea puține poze. */
export function weekOrder(photos: readonly PhotoView[], now = Date.now()): WeekOrder | null {
  const d = new Date(startOfDay(now));
  const back = d.getDay() === 1 ? 7 : (d.getDay() + 6) % 7;
  const from = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime();
  const to = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back + 7).getTime();
  const week = photos.filter(p => { const t = photoTime(p); return !p.aside && t >= from && t < to; });
  if (week.length < WEEK_ORDER_MIN) return null;
  const kept = week.filter(p => p.status === 'selected').length;
  const sorted = kept + week.filter(p => p.status === 'rejected').length;
  // Cele mai grele întâi, ca la „te întreb doar de 4”.
  const ask = week.filter(p => p.status === 'review').sort((a, b) => Math.abs(a.aiScore - 50) - Math.abs(b.aiScore - 50)).map(p => p.id);
  return { made: week.length, kept, sorted, ask };
}

/** Începutul ultimelor 7 zile, cu azi cu tot: pentru „ce a făcut” și „ce ar face” Pilotul Pro, în orice zi a săptămânii. */
export function last7(now = Date.now()): number {
  const d = new Date(startOfDay(now));
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 6).getTime();
}

/**
 * Mesajul pentru duminica următoare (nu cea de azi), dacă aplicația nu e deschisă până atunci: fiecare deschidere îl
 * mută cu o săptămână. Fără nicio cifră: ce e adevărat azi poate să nu mai fie duminică.
 */
export function weekNote(tr: Tr, now = Date.now()): { day: string; title: string; body: string } {
  const d = new Date(now);
  const sunday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 - d.getDay(), 12);
  return { day: localDayKey(sunday.getTime()), title: tr('v41.sunday.title'), body: tr('v41.sunday.body') };
}

type Tr = (key: string, params?: Record<string, string | number>) => string;
/** Titlul și fraza, aceleași pe Azi și în mesajul de duminică seara. `null` = nimic ales încă, deci nimic de spus. */
export function weekOrderText(w: WeekOrder, tr: Tr): { title: string; body: string } | null {
  if (!w.sorted) return null;
  const looking = w.made - w.sorted - w.ask.length;
  const title = tr('v41.week.title', { count: w.made });
  // Cât mai sunt poze necitite, „e în ordine” ar fi fals.
  if (!w.ask.length) return looking > 0 ? null : { title, body: tr(w.kept === 0 ? 'v41.week.doneNone' : w.kept === 1 ? 'v41.week.doneOne' : 'v41.week.done', { kept: w.kept }) };
  const sorted = w.sorted === 1 ? tr('v41.week.one') : w.sorted;
  return { title, body: tr(w.ask.length === 1 ? 'v41.week.askOne' : 'v41.week.ask', { sorted, ask: w.ask.length }) };
}
