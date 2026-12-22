/**
 * state/reviewPrompt.ts
 * CAND ii cerem omului o nota in Google Play — o singura data, la momentul
 * potrivit. Mecanica e in core/inAppReview.ts.
 *
 * DE CE. Aplicatia a iesit in productie cu zero note, iar fara note Play n-o
 * arata in cautari. Pana acum, cine voia sa lase o nota trebuia sa iasa din
 * aplicatie si sa caute fisa.
 *
 * MOMENTUL: primul export reusit de cel putin MIN_EXPORTED_FOR_REVIEW poze.
 * Atunci omul chiar a scos ceva util din aplicatie — pozele pe care a decis sa
 * le pastreze —, deci are pe ce isi forma o parere. Nu la prima pornire, nu in
 * mijlocul unui import, nu dupa trei poze.
 *
 * O SINGURA DATA, marcat INAINTE de cerere. Daca s-ar marca dupa, o cadere a
 * aplicatiei intre cele doua ar face-o sa intrebe din nou la urmatorul export —
 * exact felul de insistenta care strica notele in loc sa le aduca. Google isi
 * aplica oricum si propria cota; a noastra e mai stricta.
 *
 * FARA NICIO INTREBARE INAINTE ("Iti place?") si fara nicio recompensa: ambele
 * sunt interzise de politica Play, si ar face notele primite sa nu insemne
 * nimic.
 */
import { requestInAppReview, isInAppReviewAvailable } from '../core/inAppReview';
import { bigAskBlocks, markBigAsk } from '../lumin/paywallMoment';

const ASKED_KEY = 'lumin-review-asked-at';

/**
 * Sub atatea poze exportate nu intrebam. Un export de trei poze e un test, nu
 * o sesiune de triat terminata.
 */
export const MIN_EXPORTED_FOR_REVIEW = 10;

/**
 * Cat asteptam dupa export inainte sa cerem fereastra. Omul trebuie sa apuce
 * sa vada confirmarea exportului; o fereastra Play aparuta peste ea arata ca o
 * reclama, nu ca o intrebare.
 */
export const REVIEW_DELAY_MS = 1500;

/**
 * S-a mai intrebat pe dispozitivul asta? Stocarea indisponibila se citeste ca
 * DA: fara memorie, n-am avea cum sa stim ca n-am intrebat deja, iar a intreba
 * la fiecare export e mai rau decat a nu intreba deloc.
 */
export function readReviewAsked(now = Date.now()): boolean {
  try {
    if (localStorage.getItem(ASKED_KEY) !== null) return true;
    // Încercările în care Play n-a arătat nimic (launched=false): încă o șansă, după 30 de
    // zile, de cel mult 2 ori (Muse val 4, U5-3). Înainte, singura cerere pe viață se
    // ardea exact când omul sigur n-a văzut fereastra.
    const tries = readAttempts();
    if (!tries.length) return false;
    return tries.length > MAX_RETRIES || now - tries[tries.length - 1] < RETRY_AFTER_MS;
  } catch {
    return true;
  }
}

const ATTEMPTS_KEY = 'lumin-review-attempts';
export const MAX_RETRIES = 2;
export const RETRY_AFTER_MS = 30 * 24 * 3_600_000;
function readAttempts(): number[] {
  try { const v = JSON.parse(localStorage.getItem(ATTEMPTS_KEY) ?? '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'number') : []; } catch { return []; }
}
function noteNotShown(now: number): void {
  try {
    localStorage.removeItem(ASKED_KEY);
    localStorage.setItem(ATTEMPTS_KEY, JSON.stringify([...readAttempts(), now]));
  } catch { /* fără stocare */ }
}

function markReviewAsked(now: number): void {
  try { localStorage.setItem(ASKED_KEY, String(now)); } catch { /* vezi readReviewAsked */ }
}
/** Amânată (nu consumată): următorul câștig poate întreba din nou. */
function unmarkReviewAsked(): void {
  try { localStorage.removeItem(ASKED_KEY); } catch { /* fără stocare */ }
}

export function shouldAskForReview(opts: { available: boolean; asked: boolean; exported: number }): boolean {
  return opts.available && !opts.asked && opts.exported >= MIN_EXPORTED_FOR_REVIEW;
}

/**
 * Asteapta pana cand aplicatia e pe ecran, apoi inca REVIEW_DELAY_MS.
 *
 * Un export catre "alte aplicatii" deschide foaia de partajare a sistemului;
 * cand promisiunea exportului se incheie, omul poate fi deja in alta aplicatie.
 * O fereastra de recenzie ceruta atunci ori nu apare, ori apare peste altceva.
 */
function laUrmatoareaVedere(fn: () => void): void {
  if (typeof document === 'undefined') return;
  const cand = () => {
    setTimeout(() => { if (document.visibilityState === 'visible') fn(); }, REVIEW_DELAY_MS);
  };
  if (document.visibilityState === 'visible') { cand(); return; }
  const laIntoarcere = () => {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', laIntoarcere);
    cand();
  };
  document.addEventListener('visibilitychange', laIntoarcere);
}

/**
 * Cererea propriu-zisă, la momentul afișării: dacă oferta Pro s-a arătat în ultimele 48 de
 * ore (sau e deschisă acum), cererea se AMÂNĂ — nu se consumă — până la un câștig următor
 * (U5-1). Dacă Play n-a arătat nimic (launched=false), încercarea se notează (U5-3).
 */
async function askNow(): Promise<void> {
  const now = Date.now();
  // Oferta Pro abia arătată (sau deschisă acum: PremiumPanel o notează la deschidere).
  if (bigAskBlocks('review', now)) { unmarkReviewAsked(); return; }
  markBigAsk('review', now);
  const launched = await requestInAppReview();
  if (!launched) noteNotShown(now);
}

/** Decizia de a întreba, marcată pe loc (anti-dublare); vezi askNow pentru amânare. */
function decideToAsk(now = Date.now()): void {
  markReviewAsked(now);
  laUrmatoareaVedere(() => { void askNow(); });
}

/** De chemat dupa fiecare export reusit. Decide singur daca intreaba. */
export function maybeAskForReview(exported: number): void {
  if (!shouldAskForReview({ available: isInAppReviewAvailable(), asked: readReviewAsked(), exported })) return;
  decideToAsk();
}

/**
 * Momentele bune, pe lângă export: după ce Cherrypic a eliberat cel puțin 1 GB
 * (în total) sau după a 100-a poză hotărâtă. Omul tocmai a văzut că aplicația
 * i-a fost de folos; o singură dată pe dispozitiv, ca la export.
 */
export const REVIEW_FREED_BYTES = 1024 * 1024 * 1024;
// 30, nu 100 (Play, 22 dec.: 0 recenzii la 68 de instalări): cu „Un minut azi” (10 poze pe zi) și
// oameni care revin rar, aproape nimeni nu ajungea la 100. 30 = trei zile de sortare.
export const REVIEW_DECIDED = 30;
/** O curățenie făcută acum, cu cel puțin atâtea poze scoase, e un moment bun de cerut recenzia. */
export const REVIEW_CLEANED = 10;
export function maybeAskForReviewAfterWin(win: { freedBytes?: number; decided?: number; cleaned?: number }): void {
  const earned = (win.freedBytes ?? 0) >= REVIEW_FREED_BYTES || (win.decided ?? 0) >= REVIEW_DECIDED || (win.cleaned ?? 0) >= REVIEW_CLEANED;
  if (!earned || !isInAppReviewAvailable() || readReviewAsked()) return;
  decideToAsk();
}

/**
 * O curățenie de acum ar consuma cererea de recenzie (încă nefăcută pe telefonul ăsta)? Atunci
 * recenzia are întâietate față de oferta Pro: cu 0 recenzii, Play nu arată aplicația în căutări,
 * iar oferta deschisă la 1,2 s amâna cererea 48 de ore — pentru cei mai mulți, pentru totdeauna.
 */
export function reviewWinsCleanup(cleaned: number): boolean {
  return cleaned >= REVIEW_CLEANED && isInAppReviewAvailable() && !readReviewAsked();
}
