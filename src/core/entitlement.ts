/**
 * core/entitlement.ts
 * Fundatia LOCALA a modelului freemium: TRIAJUL e gratuit la nesfarsit —
 * import, scor AI, sortare, grupare, oricate poze. Se plateste pentru ce faci
 * cu rezultatul: pentru pozele SCOASE din aplicatie peste un plafon lunar
 * generos (EXPORTATE — stergerea de pe telefon nu se numara, vezi
 * FREE_PHOTOS_PER_MONTH si deleteRejected in state/store.ts),
 * pentru a doua persoana recunoscuta, si pentru functiile de dupa triaj (vezi
 * isPremiumFeatureLocked).
 *
 * Sursa de adevar e Google Play, nu acest fisier: refreshEntitlement() intreaba
 * plugin-ul de billing si scrie raspunsul in PREMIUM_FLAG_KEY. isPremium()
 * ramane SINCRON si citeste doar cache-ul acela — altfel fiecare apelant
 * (state/store.ts, PersonsPanel, SessionOutcome) ar fi trebuit sa devina async
 * pentru o intrebare la care raspunsul se schimba de cateva ori pe an.
 *
 * De ce se pastreaza ultima stare cunoscuta: verificarea are nevoie de retea.
 * Fara cache, un abonat care deschide aplicatia in avion ar fi tratat ca
 * neabonat pana la urmatoarea conexiune. Cache-ul se actualizeaza doar cand Play
 * chiar RASPUNDE — un esec de retea nu sterge niciodata un abonament valid.
 *
 * Ce NU face: validare de chitanta pe server. Aplicatia n-are server, si a
 * adauga unul ar contrazice direct promisiunea ca nimic nu pleaca de pe telefon.
 * Un flag din localStorage e falsificabil de cine vrea neaparat; pentru un
 * abonament de consum la o aplicatie locala, ala e compromisul corect.
 */

import { isBillingAvailable, queryPremiumStatusAnswer, queryPremiumPriceAnswer } from './billing';
import { cancelTrialReminder, clearTrialCancelled } from '../lumin/trialReminder';

const PREMIUM_FLAG_KEY = 'lumin-premium';
/** Play a confirmat cel putin o data ca abonamentul chiar poate fi cumparat — vezi isPurchasable(). */
const PURCHASABLE_KEY = 'lumin-billing-ready';
/** Play a raspuns explicit ca NU exista produsul (nu "n-am putut intreba") — vezi billingAnswerPending(). */
const NO_PRODUCT_KEY = 'lumin-billing-absent';
/** Numele cheii ramane cel vechi ca sa nu se piarda contorul celor care au deja aplicatia. */
const USAGE_LOG_KEY = 'lumin-export-log';
/** Când a pierdut omul Premium (era abonat, Play spune acum „nu”): plată eșuată, cont suspendat. */
const LOST_KEY = 'cp.premium.lost';
const RENEW_KEY = 'cp.premium.autoRenew';
/** O plată PENDING cunoscută (numerar, transfer): ține minte între sesiuni (Muse val 3, T6-2). */
const PENDING_KEY = 'cp.premium.pending';
const PENDING_DONE_KEY = 'cp.premium.pendingDone';

/**
 * Abonati la schimbarile de drepturi.
 *
 * De ce exista: isPremium() citeste localStorage SINCRON, deci React n-are cum
 * sa afle ca raspunsul s-a schimbat. Bug real: cine cumpara abonamentul (sau il
 * are deja cumparat pe alt telefon, si refreshEntitlement() il descopera la
 * pornire) ramanea cu lacatele pe ecran pana la urmatoarea re-randare provocata
 * de cu totul altceva — adica exact utilizatorul care tocmai a platit vedea in
 * continuare "Premium". Acum orice schimbare de stare anunta abonatii, iar
 * state/store.ts oglindeste raspunsul intr-un camp de care UI-ul chiar asculta.
 */
type EntitlementListener = () => void;
const listeners = new Set<EntitlementListener>();

/** Returneaza functia de dezabonare. */
export function subscribeEntitlement(listener: EntitlementListener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notifyEntitlementChanged(): void {
  for (const listener of [...listeners]) {
    // Un abonat care arunca nu are voie sa-i taie pe ceilalti de la notificare.
    try { listener(); } catch (err) { console.error('Abonat la drepturi a esuat:', err); }
  }
}

/**
 * Cate poze poate EXPORTA gratuit un utilizator neabonat dintr-o fereastra
 * glisanta de 30 de zile.
 *
 * A acoperit o vreme si stergerea din telefon, cu argumentul (adevarat) ca si
 * aia incaseaza rezultatul triajului si ca un plafon doar pe export ar fi o
 * portita. Argumentul a picat la auditul de dinaintea lansarii, nu pe logica,
 * ci pe cine plateste pretul lui: omul care instaleaza aplicatia ca sa faca
 * loc pe telefon lovea plafonul exact pe singurul lucru pentru care venise, si
 * abia DUPA ce triase. Verdictul lui, cuvant cu cuvant: "nu, si m-as simti
 * pacalit".
 *
 * Portita ramane deschisa, deliberat. Cine isi curata galeria gratis si pleaca
 * multumit costa mai putin decat cine se simte santajat si spune si altora.
 */
export const FREE_PHOTOS_PER_MONTH = 150;
/**
 * Cate persoane poate numi gratuit un utilizator neabonat. Practic fara plafon:
 * in Lumin AI („copia ta”) oamenii tai sunt chiar ce invata AI-ul despre tine,
 * iar plafonul de 1 arata ca o eroare (raportat: „nu se pot salva numele la
 * fete” — a doua persoana deschidea Pro si nu salva nimic). Abonamentul se
 * plateste pentru ce face copia singura, nu pentru cine e in poze.
 */
export const FREE_ENROLLED_PERSONS = 1000;

const ROLLING_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/** Raspunsul verificarii, cu distinctia pe care un boolean o pierde — vezi refreshEntitlementAnswer. */
export interface EntitlementAnswer {
  /** Play a raspuns la intrebarea despre abonament. */
  answered: boolean;
  /** Starea valabila dupa verificare: raspunsul lui Play, sau cache-ul cand Play a tacut. */
  active: boolean;
}

/**
 * Reintreaba Google Play si actualizeaza cache-ul local. De apelat la pornire si
 * dupa o cumparare reusita.
 *
 * Scrie numai dupa un raspuns explicit din Play. O problema temporara de retea
 * sau de Play Services nu este un raspuns „neabonat” si nu are voie sa schimbe
 * cache-ul local al utilizatorului.
 *
 * Distinctia `answered` conteaza pentru cine trebuie sa-i spuna omului ce s-a
 * intamplat (restaurarea din ecranul Premium): „Play n-a raspuns” si „Play a
 * raspuns ca nu ai nimic” sunt propozitii diferite, iar a le amesteca il poate
 * trimite pe un cumparator sa plateasca a doua oara.
 */
export async function refreshEntitlementAnswer(): Promise<EntitlementAnswer> {
  if (!isBillingAvailable()) return { answered: false, active: isPremium() };
  const [statusAnswer, priceAnswer] = await Promise.all([queryPremiumStatusAnswer(), queryPremiumPriceAnswer()]);
  const before = { premium: isPremium(), purchasable: isPurchasable(), locked: isPremiumFeatureLocked() };
  try {
    if (statusAnswer.answered) {
      // Pierderea accesului nu e tăcută: o plată respinsă (account hold) scoate abonamentul din
      // lista lui Play, iar omul trebuie să afle de ce și unde o repară (premiumLostAt, pe Azi).
      // O anulare a omului, ajunsă la capăt, nu e o plată picată (Muse val 5, V5-2): cardul „plata
      // n-a putut fi încasată” afirma o cauză falsă. Ultima stare de reînnoire știută decide.
      if (before.premium && !statusAnswer.active && localStorage.getItem(RENEW_KEY) !== '0') localStorage.setItem(LOST_KEY, String(Date.now()));
      if (statusAnswer.active && typeof statusAnswer.autoRenewing === 'boolean') localStorage.setItem(RENEW_KEY, statusAnswer.autoRenewing ? '1' : '0');
      if (statusAnswer.active) localStorage.removeItem(LOST_KEY);
      // Proba sau abonamentul nu se mai reînnoiesc (anulate de om): mementoul de probă tace (V2-2).
      if (statusAnswer.active && statusAnswer.autoRenewing === false) cancelTrialReminder();
      else if (statusAnswer.active && statusAnswer.autoRenewing === true) clearTrialCancelled();
      // Plata în curs s-a încheiat: un anunț, o singură dată (takePendingResolved).
      if (statusAnswer.active && localStorage.getItem(PENDING_KEY)) {
        localStorage.removeItem(PENDING_KEY);
        if (!before.premium) localStorage.setItem(PENDING_DONE_KEY, '1');
      }
      localStorage.setItem(PREMIUM_FLAG_KEY, statusAnswer.active ? '1' : '0');
    }
    // Doar cand chiar am primit un pret. Un pret absent poate insemna "n-am
    // aflat" (fara retea, serviciu picat), nu "nu se poate cumpara" — deci nu
    // stergem un `1` scris cand Play chiar raspunsese.
    if (priceAnswer.price) {
      localStorage.setItem(PURCHASABLE_KEY, '1');
      // Produsul a aparut intre timp (publicat in Play Console, build semnat):
      // un "nu exista" scris mai demult n-are voie sa tina functiile deschise.
      localStorage.removeItem(NO_PRODUCT_KEY);
    } else if (priceAnswer.answered) {
      // Play A RASPUNS si n-are produsul. Asta, spre deosebire de un esec de
      // retea, e un raspuns definitiv: nu exista cale de plata, deci nu se
      // blocheaza nimic. Vezi billingAnswerPending().
      localStorage.setItem(NO_PRODUCT_KEY, '1');
    }
  } catch {
    // stocare indisponibila — ramane starea din memoria sesiunii curente
  }
  // Doar cand chiar s-a schimbat ceva: pornirea aplicatiei reverifica mereu
  // abonamentul, iar un anunt la fiecare pornire ar re-randa degeaba tot UI-ul.
  if (
    before.premium !== isPremium() || before.purchasable !== isPurchasable() ||
    before.locked !== isPremiumFeatureLocked()
  ) {
    notifyEntitlementChanged();
  }
  return { answered: statusAnswer.answered, active: statusAnswer.answered ? statusAnswer.active : isPremium() };
}

/** Varianta simpla: doar starea, pentru apelantii carora nu le pasa de ce n-a raspuns Play. */
export async function refreshEntitlement(): Promise<boolean> {
  return (await refreshEntitlementAnswer()).active;
}

/**
 * Intrebarea de la pornire, cu reincercari cat timp Play n-a raspuns.
 *
 * Prima conectare la serviciul Play dupa o pornire la rece nu e instantanee, si
 * uneori esueaza de tot pe primul apel. Cu o singura incercare pierduta,
 * `isPurchasable()` ramanea fals pana cand utilizatorul se nimerea sa deschida
 * ecranul Premium — adica o sesiune intreaga cu toate functiile platite
 * deschise. Reincercam de cateva ori, in fundal, si ne oprim la primul raspuns
 * definitiv (pret sau "nu exista produsul").
 */
const STARTUP_RETRY_DELAYS_MS = [0, 1500, 4000, 9000];

export async function refreshEntitlementAtStartup(): Promise<void> {
  if (!isBillingAvailable()) return;
  for (const delay of STARTUP_RETRY_DELAYS_MS) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    await refreshEntitlement();
    if (!billingAnswerPending()) return;
  }
}

/**
 * Intrebarea la revenirea in aplicatie (raport Muse val 1, R3-2).
 *
 * O plata PENDING (numerar la chioșc, transfer) se finalizeaza in afara
 * aplicatiei, adesea dupa ore. Fara asta, Pro se aprindea abia la urmatoarea
 * pornire la rece — omul platise si vedea in continuare lacatele. La fiecare
 * revenire in prim-plan reintrebam Play, cel mult o data la 30 de secunde.
 */
const RESUME_MIN_INTERVAL_MS = 30_000;
let lastResumeCheck = 0;
let resumeWatcherInstalled = false;

export async function refreshEntitlementOnResume(now = Date.now()): Promise<boolean> {
  if (!isBillingAvailable()) return false;
  if (now - lastResumeCheck < RESUME_MIN_INTERVAL_MS) return false;
  lastResumeCheck = now;
  await refreshEntitlement();
  return true;
}

export function watchEntitlementOnResume(): void {
  if (resumeWatcherInstalled || typeof document === 'undefined') return;
  resumeWatcherInstalled = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshEntitlementOnResume();
  });
}

/**
 * Exista o cale reala de plata pe acest dispozitiv.
 *
 * De asta atarna TOATE blocarile de plafon, si e singurul lucru care le
 * deosebeste de o inselatorie: un plafon care opreste utilizatorul fara sa-i dea
 * cum sa treaca de el nu e un model freemium, e un perete. Cat timp produsul nu
 * e configurat in Play Console sau build-ul nu e semnat, plafoanele raman pur
 * informative, exact ca inainte — iar cand configurarea e gata, se activeaza
 * singure, fara nicio schimbare de cod.
 */
export function isPurchasable(): boolean {
  try {
    return localStorage.getItem(PURCHASABLE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Cat timp mai presupunem ca SE POATE cumpara, pe un telefon unde Play exista,
 * dar inca n-a apucat sa raspunda.
 *
 * De ce o fereastra si nu "pentru totdeauna": pe un build de debug, sau pe un
 * telefon fara servicii Play, raspunsul nu vine niciodata. A bloca la nesfarsit
 * acolo ar fi exact peretele pe care tot fisierul asta il evita — un plafon fara
 * nicio cale de a trece de el. Dupa fereastra, ramane deschis ca inainte.
 */
const BILLING_ANSWER_GRACE_MS = 20_000;
/** Momentul incarcarii modulului = pornirea aplicatiei. */
const startedAt = Date.now();

/**
 * Inca asteptam raspunsul lui Play despre existenta produsului.
 *
 * BUG REAL, raportat de utilizator dupa ce a deschis ecranul Locatii fara sa fie
 * abonat: `isPurchasable()` e fals si INAINTE de primul raspuns al lui Play, nu
 * doar cand nu exista ce cumpara. Cum toate blocarile atarnau doar de el, prima
 * pornire de dupa instalare (si orice pornire in care interogarea esua) lasa
 * complet deschise ecranele rezervate abonatilor. Acum "n-am aflat inca" e o
 * stare distincta de "nu exista produs", si cat tine ea se blocheaza — pe un
 * telefon cu Play si cu plugin de billing, presupunerea corecta e ca exista o
 * cale de plata.
 */
function billingAnswerPending(): boolean {
  if (!isBillingAvailable()) return false; // web/PWA: n-a existat niciodata un magazin
  if (isPurchasable()) return false;       // stim deja: da, se poate cumpara
  try {
    if (localStorage.getItem(NO_PRODUCT_KEY) === '1') return false; // stim deja: nu exista produsul
  } catch {
    // stocare indisponibila — tratam ca "inca nu stim", si decide fereastra
  }
  return Date.now() - startedAt < BILLING_ANSWER_GRACE_MS;
}

/** Plafonul chiar opreste actiunea: nu esti abonat, ai depasit, SI ai de unde cumpara. */
/**
 * Plafonul de export (FREE_PHOTOS_PER_MONTH) nu se mai aplică. O limită pe 30
 * de zile se simte ca o probă expirată și ascunde exact valoarea pe care omul
 * ar trebui s-o vadă (reports/Direcție Lumin AI de sortare.md). Pro se vinde
 * acum pe „Acceptă tot” — alegerea zilei dintr-o atingere — și pe uneltele de
 * după triaj, nu pe câte poze ai voie să scoți.
 */
export function isExportCapEnforced(): boolean {
  return false;
}

export function isCapEnforced(): boolean {
  return !isPremium() && (isPurchasable() || billingAnswerPending());
}

/**
 * O functie rezervata abonatilor e blocata acum.
 *
 * Aceeasi regula ca la plafoane, si din acelasi motiv: nu blocam nimic cat timp
 * nu exista o cale reala de plata pe dispozitiv. Diferenta e doar de forma —
 * plafoanele sunt despre CAT, astea sunt despre CE.
 *
 * "Nu exista cale de plata" inseamna insa ceva precis: Play a spus-o, sau nu e
 * niciun Play (web/PWA). Cat timp intrebarea e inca pe drum, se blocheaza —
 * altfel prima pornire de dupa instalare deschide tot. Vezi billingAnswerPending().
 *
 * Ce e blocat, si de ce tocmai astea: predarea catre Lightroom (XMP),
 * plansa de contact, sugestia de combinare a doua cadre, recapul lunar,
 * prezentarea, locatiile si dosarul privat. Toate vin DUPA ce triajul s-a
 * terminat — sunt despre ce faci cu rezultatul, nu despre a-l obtine.
 *
 * Ce ramane gratuit desi s-ar fi putut bloca, ca decizie explicita: importul si
 * analiza AI (oricate poze), supervizorul galeriei, gruparea, stergerea pozelor
 * respinse, statisticile, si backup-ul profilului antrenat. Ultimul mai ales:
 * sunt deciziile TALE, iar a le tine ostatice ar fi santaj — si contrazice
 * dreptul la portabilitatea datelor.
 */
export function isPremiumFeatureLocked(): boolean {
  return !isPremium() && (isPurchasable() || billingAnswerPending());
}

/**
 * „Fără limite” pentru dezvoltare: doar în APK-urile de test (VITE_TEST_IDENTITY=1,
 * vezi android-debug-build.yml) — build-ul de Play nu are comutatorul, deci nici
 * ocolirea. Cerut: „un buton până termin de lucrat aplicația, să nu am restricții”.
 */
export const DEV_UNLIMITED_KEY = 'lumin-dev-unlimited';
export const devUnlimitedAvailable = import.meta.env.VITE_TEST_IDENTITY === '1';
export function devUnlimited(): boolean {
  if (!devUnlimitedAvailable) return false;
  try { return localStorage.getItem(DEV_UNLIMITED_KEY) === '1'; } catch { return false; }
}

export function isPremium(): boolean {
  if (devUnlimited()) return true;
  try {
    return localStorage.getItem(PREMIUM_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * O intrare in jurnal: [inceputul orei, cate poze in acea ora].
 *
 * De ce pe ore, si nu un timestamp per poza (formatul vechi): jurnalul sta in
 * localStorage, unde bugetul e de ordinul a 5 MB pentru TOATA aplicatia. Un
 * fotograf care scoate 300 000 de poze intr-o luna producea 300 000 de numere,
 * adica ~4 MB de JSON — destul cat scrierea sa inceapa sa esueze cu
 * QuotaExceededError, iar `writeExportLog` inghite eroarea, deci contorul se
 * oprea in tacere din numarat. Pe ore, o fereastra de 30 de zile are cel mult
 * 720 de intrari, indiferent cate poze trec prin ea.
 *
 * Rotunjirea in jos la ora inseamna ca o intrare iese din fereastra cu pana la
 * o ora mai devreme decat momentul real. Diferenta e aleasa in favoarea
 * utilizatorului, si e neglijabila fata de o fereastra de 30 de zile.
 */
type UsageEntry = [bucketStart: number, count: number];

/**
 * Citeste jurnalul, acceptand SI formatul vechi (un `number` simplu per poza)
 * ca sa nu se piarda contorul celor care au deja aplicatia instalata: intrarile
 * vechi se convertesc la mers, iar prima scriere le persista comprimate.
 */
function readExportLog(): UsageEntry[] {
  try {
    const raw = localStorage.getItem(USAGE_LOG_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Adunate PE ORA chiar aici, nu doar transcrise una cate una. Fara pasul
    // asta, migrarea nu comprima nimic: formatul vechi are un timestamp per
    // poza, deci zeci de mii de intrari care cad toate in aceleasi cateva ore,
    // si prima scriere le-ar persista pe toate in noul format — adica exact
    // jurnalul nemarginit pe care formatul pe ore exista ca sa-l previna. Mai
    // rau, l-ar face si MAI MARE: o pereche `[1755000000000,1]` ocupa mai multi
    // octeti decat numarul `1755000000000` singur, deci prima scriere de dupa
    // actualizare umfla jurnalul cu ~30% si apropie QuotaExceededError-ul pe
    // care schimbarea trebuia sa-l indeparteze. Aceeasi unire repara si un
    // jurnal in formatul nou care ar contine, din orice motiv, doua intrari
    // pentru aceeasi ora.
    const merged = new Map<number, number>();
    const add = (bucket: number, count: number) => merged.set(bucket, (merged.get(bucket) ?? 0) + count);
    for (const item of parsed) {
      if (typeof item === 'number' && Number.isFinite(item)) {
        add(bucketOf(item), 1); // format vechi: un timestamp per poza
      } else if (
        Array.isArray(item) && typeof item[0] === 'number' && Number.isFinite(item[0]) &&
        typeof item[1] === 'number' && Number.isFinite(item[1]) && item[1] > 0
      ) {
        add(item[0], Math.floor(item[1]));
      }
      // orice altceva = intrare corupta, se ignora tacut (jurnalul nu e critic)
    }
    // Perechi PROASPETE la fiecare citire: recordPhotosUsed incrementeaza pe loc
    // (`existing[1] += added`), deci n-are voie sa primeasca vreodata un tuplu
    // partajat cu altcineva.
    return [...merged].map(([bucket, count]): UsageEntry => [bucket, count]);
  } catch {
    return [];
  }
}

function writeExportLog(entries: UsageEntry[]): void {
  try {
    localStorage.setItem(USAGE_LOG_KEY, JSON.stringify(entries));
  } catch {
    // stocare indisponibila (mod privat strict etc.) — folosirea continua fara sa fie numarata, degradare sigura
  }
}

function bucketOf(ts: number): number {
  return Math.floor(ts / HOUR_MS) * HOUR_MS;
}

/**
 * Intrarile care conteaza ACUM: in fereastra de 30 de zile si nu din viitor.
 *
 * Filtrul de viitor nu e teoretic: ceasul telefonului poate sari inainte (fus
 * orar gresit la prima pornire, sincronizare NTP dupa o baterie descarcata,
 * sau utilizatorul insusi). Fara el, o singura intrare scrisa cu un ceas dat
 * cu un an inainte ramanea in fereastra un an intreg dupa corectarea ceasului,
 * si epuiza plafonul gratuit al cuiva care nu scosese nimic.
 */
function activeEntries(entries: UsageEntry[], now: number): UsageEntry[] {
  const cutoff = now - ROLLING_WINDOW_MS;
  const horizon = now + HOUR_MS; // o ora de toleranta = exact latimea unui bucket
  return entries.filter(([ts]) => ts > cutoff && ts <= horizon);
}

/** Cate poze au fost EXPORTATE in ultimele 30 de zile — fereastra glisanta, nu "luna calendaristica". Stergerea de pe telefon nu intra aici (vezi deleteRejected). */
export function photosUsedInRollingMonth(now = Date.now()): number {
  return activeEntries(readExportLog(), now).reduce((sum, [, count]) => sum + count, 0);
}

/**
 * Inregistreaza `count` poze exportate ACUM. Stergerea de pe telefon nu se
 * inregistreaza: golirea galeriei e gratuita, oricat de mult ai de golit.
 * Apelata neconditionat, chiar si pentru abonati — jurnalul ramane util pentru
 * ecranul de folosire, indiferent de abonament.
 */
export function recordPhotosUsed(count: number, now = Date.now()): void {
  if (!Number.isFinite(count) || count <= 0) return;
  const added = Math.floor(count);
  const kept = activeEntries(readExportLog(), now);
  const bucket = bucketOf(now);
  const existing = kept.find(([ts]) => ts === bucket);
  if (existing) existing[1] += added;
  else kept.push([bucket, added]);
  writeExportLog(kept);
  // Ecranul Premium si randul de folosire arata contorul asta — vezi
  // subscribeEntitlement: fara anunt, raman pe cifra dinainte de export.
  notifyEntitlementChanged();
}

/** Cate poze mai poate scoate gratuit utilizatorul in fereastra curenta (Infinity daca e premium). */
export function remainingFreePhotos(now = Date.now()): number {
  if (isPremium()) return Infinity;
  return Math.max(0, FREE_PHOTOS_PER_MONTH - photosUsedInRollingMonth(now));
}

/** true daca utilizatorul mai poate inrola inca o persoana fara abonament. */
export function canEnrollAnotherPersonFree(currentPersonCount: number): boolean {
  return isPremium() || currentPersonCount < FREE_ENROLLED_PERSONS;
}

/** Momentul în care s-a pierdut Premium (de arătat omului), sau null. */
export function markPaymentPending(now = Date.now()): void {
  try { localStorage.setItem(PENDING_KEY, String(now)); } catch { /* fără stocare */ }
}
/** Există o plată PENDING cunoscută, încă neîncheiată (după 14 zile o socotim abandonată). */
export function paymentPending(now = Date.now()): boolean {
  try {
    const at = Number(localStorage.getItem(PENDING_KEY));
    return at > 0 && now - at < 14 * 86_400_000 && !isPremium();
  } catch { return false; }
}
/** O dată: plata în curs tocmai s-a încheiat și Pro s-a aprins. */
export function takePendingResolved(): boolean {
  try {
    if (localStorage.getItem(PENDING_DONE_KEY) !== '1') return false;
    localStorage.removeItem(PENDING_DONE_KEY);
    return true;
  } catch { return false; }
}

export function premiumLostAt(): number | null {
  try {
    const v = Number(localStorage.getItem(LOST_KEY));
    return Number.isFinite(v) && v > 0 && !isPremium() ? v : null;
  } catch {
    return null;
  }
}

export function dismissPremiumLost(): void {
  try { localStorage.removeItem(LOST_KEY); } catch { /* fără stocare */ }
}
