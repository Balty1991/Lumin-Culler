import { useEffect, useSyncExternalStore } from 'react';
import { plural } from '../i18n';
import { useStore } from '../state/store';
import { pilotRules } from './autoSort';
import { useLx } from './lxStore';
import { countLessons, MIN_LESSONS } from './trainingGate';
import { readAutonomy, readTwin } from './twin';

/**
 * lumin/learning.ts
 * Cât a învățat AI-ul: UN singur număr, același pe Azi, în „AI-ul tău”, la Pilot și în setări. Omul vedea
 * „încă 7 alegeri”, „4 verificări” și „83%” în aceeași zi, fără să știe care e al lui.
 *
 * Unitatea e alegerea lui. Întâi MIN_LESSONS ca să sortez singur; cu Pilotul pornit, și cele PILOT_CHECKS alegeri la
 * poze nesigure (o verificare e tot o alegere, deci se numără o dată: rămâne cea mai mare dintre cele două
 * lipsuri). Aici se schimbă doar ce se ARATĂ: ce are voie Pilotul hotărăsc tot core/pilot.ts și trainingGate.ts.
 * Procentul („aleg ca tine în 83%”) e dovada de la capăt, nu altă progresie: apare abia când nu mai lipsește nimic.
 */
export interface Learning {
  /** Ce urmează: să sortez singur, să hotărăsc și la nesigure, sau nimic. */
  goal: 'sort' | 'unsure' | 'done';
  done: number;
  need: number;
  left: number;
  /** În câte la sută alegem la fel; doar la capăt și doar măsurat. */
  percent: number | null;
}

export function learningFrom(o: { lessons: number; pilotMissing: number; percent: number | null }): Learning {
  const toSort = Math.max(0, MIN_LESSONS - o.lessons);
  const left = Math.max(toSort, o.pilotMissing);
  if (!left) return { goal: 'done', done: MIN_LESSONS, need: MIN_LESSONS, left: 0, percent: o.percent };
  return { goal: toSort > 0 ? 'sort' : 'unsure', done: MIN_LESSONS - left, need: MIN_LESSONS, left, percent: null };
}

/** Ultima numărătoare, ca textele care se scriu fără să aștepte baza să spună același număr. */
let lessons: number | null = null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
/**
 * Numărul de alegeri, împărțit de toți: cardul de antrenament și rândul „AI-ul tău” îl citeau separat, la momente
 * diferite, și scriau pe același ecran „Încă 24” și „Încă 20” (raportat).
 */
export const useLessons = (): number | null => useSyncExternalStore(subscribe, () => lessons);
export function learningAt(count: number): Learning {
  const pilotOn = readAutonomy() === 'all' && !useStore.getState().premiumLocked;
  return learningFrom({ lessons: count, pilotMissing: pilotOn ? pilotRules().missing : 0, percent: readTwin().percent });
}
export const learningNow = (): Learning | null => (lessons === null ? null : learningAt(lessons));
export async function refreshLearning(): Promise<Learning> {
  const n = await countLessons();
  if (n !== lessons) { lessons = n; for (const fn of listeners) fn(); }
  return learningNow()!;
}

/** Se recitește la deschidere, după fiecare sortare închisă și după fiecare hotărâre. */
export function useLearning(): Learning | null {
  useLessons();
  const sorting = useLx(s => s.sortIds !== null);
  const photos = useStore(s => s.photos);
  useEffect(() => {
    if (sorting) return;
    // Cât se citește galeria, pozele se schimbă de multe ori pe secundă: se numără o dată, după ce se liniștesc.
    const timer = window.setTimeout(() => void refreshLearning(), lessons === null ? 0 : 500);
    return () => window.clearTimeout(timer);
  }, [sorting, photos]);
  return learningNow();
}

type Tr = (key: string, vars?: Record<string, string | number>) => string;
/** Propoziția de peste tot: câte mai lipsesc și ce câștigă omul la capăt. */
export function learningLine(l: Learning, tr: Tr): string {
  if (l.goal === 'done') return l.percent === null ? tr('v40.alege.learn.done') : tr('lx.twin.percent', { percent: l.percent });
  return tr(plural(l.left, `v40.alege.learn.${l.goal}.one`, `v40.alege.learn.${l.goal}`), { count: l.left });
}
