import { PILOT, recentAiActivity } from '../core/aiJournal';
import { lookalike, proven } from '../core/evidence';
import type { PhotoView } from '../state/store';
import type { PilotWeek } from './autoSort';
import { ageAt, readBirthdays } from './birthdays';
import { last7 } from './weekOrder';

/**
 * lumin/offerFit.ts
 * Ecranul Pro, potrivit omului: are sau nu copii în poze, ce ar lua Pilotul de pe umerii lui din ultimele
 * 7 zile (înainte de plată) și ce a hotărât pentru el (după). Doar cifre din datele lui, niciuna estimată.
 */
type Tr = (key: string, params?: Record<string, string | number>) => string;

/** Sub atâtea poze, „le pot hotărî eu” nu e un motiv de plată. */
export const WEEK_MIN = 3;
/** Sub atâtea poze cu etichete, lipsa copiilor nu spune nimic. */
const SEEN_MIN = 20;
const KIDS_MIN = 3;
const CHILD_AGE = 15;

/** Copii în poze: un an de naștere scris de om sau etichete dovedite pe mai multe poze. `null` = încă nu știm. */
export function kidsInPhotos(photos: readonly PhotoView[], now = Date.now()): boolean | null {
  if (Object.values(readBirthdays()).some(b => (ageAt(b, now)?.years ?? CHILD_AGE) < CHILD_AGE)) return true;
  const seen = photos.filter(p => !p.aside && p.sceneTags?.length);
  const kids = seen.filter(p => p.faceCount > 0 && !lookalike(p) && proven(p, /^(child|baby|toddler)$/i, /^(child|baby|toddler|toy|playground)$/i));
  return kids.length >= KIDS_MIN ? true : seen.length < SEEN_MIN ? null : false;
}

export function weekLine(w: PilotWeek, kids: boolean, tr: Tr): string {
  const ask = w.waiting - w.alone;
  const first = tr(ask === 0 ? 'v41.offer.askNone' : ask === 1 ? 'v41.offer.askOne' : 'v41.offer.ask', { waiting: w.waiting, ask });
  return `${first} ${tr(kids ? 'v41.offer.kids' : 'v41.offer.back')}`;
}

/** `back` = puse înapoi de om; `read` = jurnalul a fost citit. */
export interface PilotDone { keep: number; drop: number; back: number; read: boolean }
export const NO_WEEK: PilotDone = { keep: 0, drop: 0, back: 0, read: false };

/** Din jurnalul AI, ca raportul: exact ce s-a întâmplat, fără ce a pus omul înapoi. */
export async function readPilotDone(now = Date.now()): Promise<PilotDone> {
  const out = { ...NO_WEEK, read: true };
  for (const e of await recentAiActivity(500)) {
    if (e.category !== PILOT || e.at < last7(now)) continue;
    for (const i of e.autoUndo ?? []) out[i.back || e.undoneAt ? 'back' : i.to === 'selected' ? 'keep' : 'drop']++;
  }
  return out;
}

export function weekDoneLine(d: PilotDone, tr: Tr): string {
  if (!d.drop) return tr('v41.offer.didKeep');
  if (!d.keep) return tr('v41.offer.didDrop');
  const n = (v: number) => (v === 1 ? tr('v41.week.one') : v);
  return tr('v41.offer.didBoth', { keep: n(d.keep), drop: n(d.drop) });
}
