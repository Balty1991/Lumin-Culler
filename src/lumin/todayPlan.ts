/**
 * lumin/todayPlan.ts
 * „Azi” răspunde la o singură întrebare: ce am de făcut acum? Aici se hotărăște răspunsul
 * (un singur fel de erou, cu un singur buton) și cele cel mult trei rânduri liniștite de
 * sub el. Logică pură, fără React; ecranul (TodayHero, TodayQuiet) doar o desenează.
 */
import type { PhotoView } from '../state/store';
import type { Day } from './days';
import { photoTime } from './days';
import { dayPhotoScore } from './dayPhoto';
import { hasAnimal } from '../core/life';
import { coverable } from './coverable';

export type HeroMode =
  /** Nicio poză încă și nimic în lucru. */
  | 'empty'
  /** Un import sau prima privire: progres viu, cu pozele care apar. */
  | 'reading'
  /** Rezultatul primei priviri e pe ecran: el e pasul, eroul doar îl deschide. */
  | 'sample'
  /** Galeria telefonului are poze de azi pe care nu le-am citit. */
  | 'fresh'
  /** Pozele de azi, de ales. */
  | 'choose'
  /** Ziua e hotărâtă. */
  | 'done'
  /** Azi, doar capturi și documente. */
  | 'captures'
  /** Azi nimic nou, dar AI-ul are nevoie de exemple. */
  | 'train'
  /** Azi nimic nou: un minut pentru pozele vechi, nehotărâte. */
  | 'minute'
  /** Nimic de făcut: o amintire sau cea mai frumoasă poză recentă. */
  | 'rest';

export interface PlanInput {
  photos: readonly PhotoView[];
  today?: Day<PhotoView>;
  /** Un import cerut de om, în curs. */
  busy: boolean;
  /** Citirea galeriei merge acum. */
  reading: boolean;
  /** Citirea curentă e prima privire. */
  sampling: boolean;
  /** Rezultatul primei priviri e pe ecran. */
  sampleShown: boolean;
  /** Poze de azi din galerie, necitite. */
  inGallery: number;
  /** Ritualul de azi e făcut. */
  ritualDone: boolean;
  /** AI-ul mai are nevoie de exemple (trainingGate). */
  training: boolean;
  /** Câte carduri are lotul „Un minut azi” (minuteBatch.ts). */
  minute: number;
}

export interface TodayNumbers {
  /** Pozele zilei, fără capturi. */
  made: number;
  /** Păstrările de care AI-ul e sigur (sau hotărâte de om). */
  worth: PhotoView[];
  /** Restul: nehotărâte sau păstrate înainte să fi căutat fețele. */
  unsure: PhotoView[];
  /** Încă în analiză. */
  looking: number;
}

/**
 * „Merită păstrate” se spune doar despre pozele de care AI-ul e sigur. O păstrare cu fețele
 * încă nemăsurate (`facesPending`) e provizorie: sortarea o arată la „nu sunt sigur”, deci nici
 * Azi n-o laudă.
 */
export function todayNumbers(today: Day<PhotoView> | undefined): TodayNumbers {
  if (!today) return { made: 0, worth: [], unsure: [], looking: 0 };
  const sure = (p: PhotoView) => !p.facesPending || p.aiDecided === false;
  return {
    made: today.photos.length - today.aside.length,
    worth: today.kept.filter(sure),
    unsure: [...today.kept.filter(p => !sure(p)), ...today.waiting],
    looking: today.waiting.filter(p => p.status === 'pending' || p.status === 'candidate').length
  };
}

export function heroMode(i: PlanInput): HeroMode {
  if (i.busy) return 'reading';
  if (!i.photos.length) return i.reading ? 'reading' : 'empty';
  if (i.reading && i.sampling) return 'reading';
  if (i.sampleShown) return 'sample';
  if (i.inGallery > 0) return 'fresh';
  const made = i.today ? i.today.photos.length - i.today.aside.length : 0;
  if (i.today && made > 0) {
    if (i.today.waiting.length > 0) return 'choose';
    // Totul hotărât deja de om, sau minutul de azi făcut: ziua e gata, nu o mai cerem.
    const memories = i.today.photos.filter(p => !p.aside);
    const byYou = memories.every(p => p.aiDecided === false);
    return made >= 3 && !i.ritualDone && !byYou ? 'choose' : 'done';
  }
  if (i.training && !i.reading) return 'train';
  // Un singur „minut” pe zi cerut cu butonul mare; după el, rămâne un rând liniștit.
  if (i.minute >= 5 && !i.ritualDone && !i.reading) return 'minute';
  return i.today && i.today.aside.length > 0 ? 'captures' : 'rest';
}

/** Butonul mare cere deja alegeri dintre pozele mai vechi: niciun rând de sub el nu le cere încă o dată. */
export const heroAsksOlder = (mode: HeroMode): boolean => mode === 'minute' || mode === 'train';

/** Imaginea mare: o poză care poate fi copertă, cea mai frumoasă; fără una, `null`. */
export function coverFrom(list: readonly PhotoView[]): PhotoView | null {
  const ok = list.filter(coverable);
  if (!ok.length) return null;
  // O pisică pictată pe un ceas are și ea „față” (raportat): fără animale când e vorba de oameni.
  const people = ok.filter(p => (p.faceCount ?? 0) > 0 && !hasAnimal(p));
  return [...(people.length ? people : ok)].sort((a, b) => dayPhotoScore(b) - dayPhotoScore(a) || photoTime(b) - photoTime(a))[0];
}

export type QuietKind =
  | 'pilot' | 'pilotRule' | 'payIssue' | 'trialEnd' | 'result' | 'birthday' | 'wow' | 'memory' | 'year' | 'week' | 'morning'
  | 'firstWeek' | 'guess' | 'return' | 'auto' | 'training' | 'autonomy' | 'space' | 'minute' | 'stopped' | 'pro' | 'album' | 'weekOrder' | 'lesson' | 'blind' | 'likes' | 'event' | 'restGallery' | 'away';

/**
 * Ce contează azi, întâi. Contul (plata, proba) nu așteaptă; ce ține de o zi anume (amintirea,
 * dimineața, weekendul) trece înaintea a ce se poate face oricând (spațiul, minutul).
 */
export function quietWeight(kind: QuietKind, now = Date.now()): number {
  const d = new Date(now);
  const dow = d.getDay();
  switch (kind) {
    case 'payIssue': return 100;
    case 'trialEnd': return 95;
    case 'pilotRule': return 94;
    case 'pilot': return 93;
    case 'result': return 92;
    // Albumul lunii trecute, în primele 7 zile; după ele nu mai apare (monthAlbumStore.ts).
    case 'album': return d.getDate() <= 7 ? 90 : 40;
    case 'birthday': return 88;
    case 'wow': return 86;
    case 'stopped': return 84;
    // Un album propus, cel mult unul pe zi (eventOffer.ts): galeria ținută în ordine e chiar scopul.
    case 'event': return 83;
    // Duminica și lunea, săptămâna pusă în ordine e chiar treaba aplicației (weekOrder.ts).
    case 'weekOrder': return 82;
    // Pozele aduse din zilele sărite: la prima deschidere după ele, spuse înaintea celorlalte cifre.
    case 'away': return 82.5;
    case 'lesson': return 81;
    // O singură dată, când a învățat destul ca să merite proba.
    case 'blind': return 71;
    case 'memory': return 80;
    // Între Crăciun și primele zile din ianuarie, anul e ce trimite lumea.
    case 'year': return (d.getMonth() === 11 && d.getDate() >= 24) || (d.getMonth() === 0 && d.getDate() <= 3) ? 78 : 42;
    // Săptămâna se trimite la sfârșitul ei: duminică și luni dimineața (ca în LumiFeed), altfel la urmă.
    case 'week': return dow === 0 || (dow === 1 && d.getHours() < 12) ? 79 : 46;
    case 'morning': return 74;
    case 'firstWeek': return 72;
    case 'return': return 70;
    // Cât AI-ul abia începe: câteva bife înaintea primelor alegeri (core/likes.ts).
    case 'likes': return 69;
    case 'restGallery': return 68;
    case 'guess': return 66;
    case 'training': return 64;
    case 'autonomy': return 60;
    case 'auto': return 58;
    case 'pro': return 56;
    case 'space': return 54;
    case 'minute': return 50;
  }
}

export const MAX_QUIET = 3;

/**
 * Ce îi cere un rând omului: să aleagă poze nehotărâte („choose”) sau să răspundă la o întrebare („answer”).
 * Fără semn, doar arată ceva.
 */
export type QuietAsk = 'choose' | 'answer';

/**
 * Primele `slots` după greutate; restul merge la „Mai multe”, nu se pierde. La vedere, din fiecare fel de cerere
 * cel mult una: lunea stăteau unul sub altul „8 te așteaptă”, „te întreb doar de 6” și „2 te așteaptă”, toate despre
 * aceleași poze. `heroAsks`: butonul mare cere deja poze mai vechi, deci niciun rând nu le mai cere.
 */
export function splitQuiet<T extends { kind: QuietKind; asks?: QuietAsk }>(items: readonly T[], slots = MAX_QUIET, now = Date.now(), heroAsks = false): { shown: T[]; rest: T[] } {
  const ordered = [...items].sort((a, b) => quietWeight(b.kind, now) - quietWeight(a.kind, now));
  const n = Math.max(0, slots), asked = new Set<QuietAsk>(heroAsks ? ['choose'] : []);
  const shown: T[] = [], rest: T[] = [];
  for (const i of ordered) {
    if (shown.length >= n || (i.asks && asked.has(i.asks))) { rest.push(i); continue; }
    if (i.asks) asked.add(i.asks);
    shown.push(i);
  }
  return { shown, rest };
}
