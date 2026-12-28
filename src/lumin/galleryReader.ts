import { noteTrainingInvite, trainingInvitedThisSession } from './trainInvite';
import { beginLibrarySession, endLibrarySession } from '../core/librarySession';
import { jankSpan } from '../core/jankLog';
import { crashSkippedUris } from '../core/crashGuard';
import { quizReady } from './quizReady';
import { allowGalleryPrompt, getPhotosAccess, isNativeMediaLibraryAvailable, listPhotosInRange, readPhotoFiles } from '../core/nativeMediaLibrary';
import { useStore } from '../state/store';
import { useLx } from './lxStore';
import { startOfDay } from '../core/todayDigest';
import { t } from '../i18n';
import { analysisPool } from '../core/workerPool';
import { userActive } from '../core/userIdle';
import { canEmbedFaces } from './faceIdentity';
import { learnFaces } from './learnFaces';
import { holdRejectsUntilTrained, holdUntilLearned, keepBestOfDays, protectNamedPeople, trainedEnough } from './trainingGate';
import { readTasteQuizDone } from '../state/tasteQuiz';
import { holdBackgroundAnalysis, releaseBackgroundAnalysis, updateHeldBackground } from '../core/backgroundAnalysis';
import { addFindings, lotShare, NO_FINDINGS } from './readFindings';
import { createQuickScanAccumulator } from '../core/quickDuplicateScan';

/**
 * lumin/galleryReader.ts
 * Lumi citește TOATĂ galeria, singură, în fundal: de la cele mai noi poze spre
 * cele vechi, câte un pachet mic, cu pauze. Omul vede imediat zilele recente
 * (primele pachete) și poate folosi aplicația cât timp restul se citește.
 *
 * De ce nu dintr-odată: 1.300 de poze țineau ~10 minute de ecran blocat și
 * toate fișierele în memorie. Așa: lista întâi (ieftină), apoi doar ce lipsește,
 * 24 de poze odată. Pauză cu bateria sub 20% (fără încărcător) și cât aplicația
 * e în spate; data viitoare continuă de unde a rămas — ce e citit nu se recitește.
 */
/**
 * Pozele dintr-un pachet. Fiecare import are și o parte fixă (seriile, momentele,
 * reclasificarea pe toată biblioteca), deci pachetele mai mari merg mai repede pe
 * total; dar fișierele pachetului stau în memorie, deci doar pe telefoanele cu 6 GB+.
 */
const MEMORY_GB = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4;
/** Pachete mai mari = mai puține treceri fixe pe toată biblioteca, deci mai repede pe total. */
const CHUNK = MEMORY_GB >= 6 ? 64 : MEMORY_GB >= 4 ? 40 : 24;
/** Primul pachet e mic: primele poze apar pe Azi în câteva secunde, nu după un minut. */
const FIRST_CHUNK = 8;
/**
 * Câte poze are pachetul care începe la `i`. Al doilea pachet e cel mult 32, ca
 * primele ~40 de poze să fie gata repede: acolo citirea face pauza de antrenament.
 */
export function chunkSizeAt(i: number, chunk = CHUNK): number {
  return i === 0 ? FIRST_CHUNK : i === FIRST_CHUNK ? Math.min(chunk, 32) : chunk;
}

/**
 * Pauza de antrenament (cerut: „după ce încarcă 30–40 de poze să facă o pauză și
 * să te pună să îl antrenezi”). O singură dată; omul poate continua și fără.
 */
const TRAIN_PAUSE_AT = 30;
const TRAIN_OFFERED_KEY = 'cherrypic.reader.trainOffered';
let skipTraining = false;
export function continueWithoutTraining(): void { skipTraining = true; }
function trainingOffered(): boolean {
  try { return localStorage.getItem(TRAIN_OFFERED_KEY) === '1'; } catch { return true; }
}
/**
 * „Prima privire”: la prima pornire se citesc doar cele mai noi ~150 de poze, la viteză
 * maximă, ca omul să vadă în 2–3 minute ce face aplicația (alese, serii, neclare, editorul,
 * antrenamentul). Restul galeriei pornește abia când apasă „Analizează toată galeria”.
 * Cerut: „un utilizator nou nu știe ce se întâmplă, poate crede că nu merge”.
 */
export const SAMPLE_SIZE = 150;
/** Cât așteaptă citirea întreagă după antrenament, fără răspuns (Muse val 17, D4). */
const TRAIN_PAUSE_MAX_MS = 3 * 60_000;
/** Atât fără niciun lot nou hotărât înseamnă că nu mai vine nimic: rezultatul se arată cu ce e gata. */
export const VERDICTS_MAX_MS = 8_000;
/** Cu atâta din eșantion hotărât, rezultatul nu mai stă după ultimele loturi: ele se văd pe Azi. */
const VERDICTS_ENOUGH = 0.6;
async function awaitVerdicts(all: Promise<unknown>, share: () => number): Promise<void> {
  let settled = false;
  void all.then(() => { settled = true; }, () => { settled = true; });
  let best = share(), since = Date.now();
  while (!settled && best < VERDICTS_ENOUGH && Date.now() - since < VERDICTS_MAX_MS) {
    await sleep(100);
    const now = share();
    if (now > best) { best = now; since = Date.now(); }
  }
}
const SAMPLE_DONE_KEY = 'cp.sample.done';
const FULL_KEY = 'cp.sample.full';
const SAMPLE_RESULT_KEY = 'cp.sample.result';
/** Ce era în bibliotecă la începutul primei priviri: aplicația închisă la mijloc o continuă de unde a rămas. */
const SAMPLE_RUN_KEY = 'cp.sample.run';
function readSampleRun(): Set<string> | null {
  try { const v = JSON.parse(localStorage.getItem(SAMPLE_RUN_KEY) ?? 'null') as unknown; return Array.isArray(v) ? new Set(v as string[]) : null; } catch { return null; }
}
/** Rezultatul primei priviri, și după repornirea aplicației (până pornește citirea întreagă). */
type SampleResult = NonNullable<ReturnType<typeof useLx.getState>['sampleResult']>;
export function storedSampleResult(): SampleResult | null {
  if (!sampleDone() || fullReadAccepted()) return null;
  try { return JSON.parse(localStorage.getItem(SAMPLE_RESULT_KEY) ?? 'null') as SampleResult | null; } catch { return null; }
}
/**
 * Rezultatul primei priviri ține Azi doar în ziua lui (și câteva ore după miezul nopții). Înainte rămânea până la
 * „Analizează toată galeria”: cine nu apăsa acolo vedea în fiecare zi „Am văzut primele tale poze”, iar pozele noi,
 * amintirile și minutul zilei nu mai apăreau deloc.
 */
export function sampleOfToday(live: SampleResult | null = useLx.getState().sampleResult, now = Date.now()): SampleResult | null {
  const r = live ?? storedSampleResult();
  return r?.at && (startOfDay(r.at) === startOfDay(now) || now - r.at < 6 * 3_600_000) ? r : null;
}
function flag(k: string): boolean { try { return localStorage.getItem(k) === '1'; } catch { return true; } }
function setFlag(k: string): void { try { localStorage.setItem(k, '1'); } catch { /* fără stocare */ } }
export function sampleDone(): boolean { return flag(SAMPLE_DONE_KEY); }
export function fullReadAccepted(): boolean { return flag(FULL_KEY); }
/** Mărimea primei priviri: doar pentru o bibliotecă nouă și o galerie destul de mare. */
export function sampleLimit(known: number, missing: number): number | null {
  if (known >= 50 || missing <= SAMPLE_SIZE + 50) return null;
  return SAMPLE_SIZE;
}
/** „Analizează toată galeria”, după prima privire. */
export function startFullRead(): Promise<void> {
  setFlag(FULL_KEY);
  // Notificările se cer abia acum (Muse val 17, D7): omul a apăsat „Analizează toată galeria” și
  // tocmai a citit de ce („în fundal… te anunț când termin”). Nu mai e o cerere înainte de orice valoare.
  void import('../core/nativeNotifications').then(m => { if (m.isNativeNotificationsAvailable()) return m.requestNotificationAccess(); }).catch(() => undefined);
  return readWholeGallery(true);
}
const ANNOUNCED_KEY = 'lumin-gallery-read-announced';
let running = false;
/** „Continuă acum”: omul a ales să nu aștepte încărcătorul (până la următoarea pornire). */
let ignoreBattery = false;
export function continueOnLowBattery(): void { ignoreBattery = true; }

/**
 * „Oprește”: omul nu vrea acum citirea galeriei. Se oprește pachetul în curs
 * (ce s-a analizat deja rămâne) și NU mai pornește singură la deschidere, până
 * apasă „Continuă citirea” (sau „Sortează tot”). Ținut minte între porniri.
 */
const STOPPED_KEY = 'lumin-gallery-read-stopped';
let stopRequested = false;
export function readerStopped(): boolean {
  try { return localStorage.getItem(STOPPED_KEY) === '1'; } catch { return false; }
}
export function stopGalleryReader(): void {
  stopRequested = true;
  try { localStorage.setItem(STOPPED_KEY, '1'); } catch { /* fără stocare */ }
  if (running) useStore.getState().cancelImport();
}
/**
 * A pornit omul măcar o dată citirea galeriei (butonul de la început, „Sortează tot”,
 * „Continuă citirea”)? Până atunci nimic nu citește singur — raportat de două ori:
 * „am dat mai târziu, dar tot încarcă singur niște poze”. Cine are deja poze în
 * aplicație (de dinainte de regula asta) e socotit pornit.
 */
const STARTED_KEY = 'lumin-gallery-read-started';
export function readerStarted(): boolean {
  try { return localStorage.getItem(STARTED_KEY) === '1'; } catch { return true; }
}
/** La pornire: biblioteca de dinainte de regula asta (poze deja citite, citirea neoprită) contează ca pornită. */
export function markReaderStartedIfLegacy(): void {
  try {
    if (localStorage.getItem(STARTED_KEY) || readerStopped()) return;
    if (useStore.getState().photos.length > 0) localStorage.setItem(STARTED_KEY, '1');
  } catch { /* fără stocare */ }
}
/** Pornește din nou, la cererea omului. */
export function resumeGalleryReader(): Promise<void> {
  try { localStorage.removeItem(STOPPED_KEY); } catch { /* fără stocare */ }
  return readWholeGallery(true);
}

const placeFaces = (): Promise<unknown> => learnFaces();

// v2: lista veche putea conține poze sărite din greșeală de bucla cu pasul greșit (5 dec.), notate
// „de ignorat” pentru totdeauna. Cheia nouă le lasă să fie citite din nou.
const SKIPPED_KEY = 'lumin-gallery-read-skipped.v2';
function readSkipped(): Set<string> {
  // Și pozele care au închis aplicația de două ori (core/crashGuard.ts).
  const crashed = crashSkippedUris();
  try { return new Set([...JSON.parse(localStorage.getItem(SKIPPED_KEY) ?? '[]') as string[], ...crashed]); } catch { return crashed; }
}
function writeSkipped(uris: string[]): void {
  try { localStorage.setItem(SKIPPED_KEY, JSON.stringify([...new Set(uris)].slice(-5000))); } catch { /* fără stocare */ }
}

/**
 * Jurnalul încercărilor eșuate, scris după fiecare pachet (raportul Muse val 2, S8-3).
 * Lista de sărite se scria doar la capătul unei citiri complete: o citire întreruptă
 * (oprită de sistem, sau agățată) relua la fiecare pornire aceleași poze stricate.
 * Acum o poză care n-a intrat de două ori e sărită; butonul omului o reîncearcă.
 */
const ATTEMPTS_KEY = 'lumin-gallery-read-attempts.v1';
export const MAX_FAILED_ATTEMPTS = 2;
function readAttempts(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(ATTEMPTS_KEY) ?? '{}') as Record<string, number>; } catch { return {}; }
}
/** Notează pozele din pachet care n-au intrat; întoarce cele care au atins pragul. */
export function noteChunkOutcome(chunkUris: string[], known: Set<string>): string[] {
  const attempts = readAttempts();
  const exhausted: string[] = [];
  for (const uri of chunkUris) {
    if (known.has(uri)) { delete attempts[uri]; continue; }
    const n = (attempts[uri] ?? 0) + 1;
    attempts[uri] = n;
    if (n >= MAX_FAILED_ATTEMPTS) exhausted.push(uri);
  }
  const keys = Object.keys(attempts);
  // Plafon, ca jurnalul să nu crească la nesfârșit.
  if (keys.length > 5000) for (const k of keys.slice(0, keys.length - 5000)) delete attempts[k];
  try { localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(attempts)); } catch { /* fără stocare */ }
  if (exhausted.length) {
    const prev = (() => { try { return JSON.parse(localStorage.getItem(SKIPPED_KEY) ?? '[]') as string[]; } catch { return []; } })();
    writeSkipped([...prev, ...exhausted]);
  }
  return exhausted;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

interface BatteryLike { level: number; charging: boolean }
async function lowBattery(): Promise<boolean> {
  if (ignoreBattery) return false;
  try {
    const b = await (navigator as unknown as { getBattery?: () => Promise<BatteryLike> }).getBattery?.();
    return !!b && !b.charging && b.level < 0.2;
  } catch { return false; }
}

/**
 * Ritmul citirii. La încărcat, cu ecranul nefolosit (aplicația în spate sau nicio
 * atingere de 20 s), analiza merge la viteză maximă; altfel lasă loc ecranului.
 * Așa galeria mare se termină peste noapte, iar ziua telefonul rămâne fluid.
 */
/**
 * Telefon modest sau galerie foarte mare: întâi ultimul an, restul doar la încărcat
 * (auditul pe persoane: pe 2–3 GB RAM, 15.000 de poze însemnau ~10 ore de procesor
 * în mijlocul zilei). Pozele noi și ultimul an se citesc ca înainte.
 */
export function oldPhoneMode(memoryGb: number, missing: number): boolean {
  return memoryGb <= 2 || missing >= 10_000;
}

export function readerPace(s: { charging: boolean; visible: boolean; active: boolean }): 'full' | 'gentle' {
  // Nefolosit 20 s (sau ecranul stins): viteză maximă, și fără încărcător. Înainte cerea
  // încărcătorul, iar cu aplicația pe ecran citea ~13 poze pe minut (raportat: „foarte lentă,
  // aici utilizatorii erau pa”). O atingere o oprește oricum pe loc (AnalysisPool).
  return !s.visible || !s.active ? 'full' : 'gentle';
}
/** Încărcarea și nivelul bateriei (0..1). Necunoscute: prudent, „nu se încarcă, nivel 0”. */
export async function batteryState(): Promise<{ charging: boolean; level: number }> {
  try {
    const b = await (navigator as unknown as { getBattery?: () => Promise<BatteryLike> }).getBattery?.();
    return b ? { charging: !!b.charging, level: typeof b.level === 'number' ? b.level : 0 } : { charging: false, level: 0 };
  } catch { return { charging: false, level: 0 }; }
}

export async function isCharging(): Promise<boolean> {
  try {
    const b = await (navigator as unknown as { getBattery?: () => Promise<BatteryLike> }).getBattery?.();
    return !!b && b.charging;
  } catch { return false; }
}

function importBusy(): boolean {
  const s = useStore.getState();
  return s.supervisorImporting || (!!s.progress && s.progress.phase !== 'finalizat');
}

export function readerRunning(): boolean {
  return running;
}

/** Pornește (sau continuă) citirea galeriei. Tăcută când n-are ce face. */
/**
 * De ce n-a pornit citirea (ultima dată). Ecranul „Lucrez la galeria ta” îl arată în loc să rămână
 * la „Pornesc… 0%” la nesfârșit (raportat cu înregistrare). null = citește sau n-a încercat încă.
 */
export type ReaderBlock = 'engines' | 'limited' | 'denied' | 'nothingNew' | 'empty' | 'stopped' | 'failed' | null;
let readerBlock: ReaderBlock = null;
/** Pauza de antrenament are rost doar când mai e mult de citit: la 48 din 52, omul aștepta degeaba 3 minute. */
export const worthPausing = (left: number): boolean => left >= 40;
export function lastReaderBlock(): ReaderBlock { return readerBlock; }
/**
 * Omul a apăsat, iar citirea nu poate porni (fără acces, fără nicio poză): i se spune pe ecranul de
 * lucru, cu ce are de făcut. Android nu mai arată dialogul după două refuzuri, deci „Citește galeria”
 * și „Sortează toată galeria” nu făceau nimic.
 */
function sayBlocked(byUser: boolean): void { if (byUser) useLx.getState().setWorkMode(true); }
/** Pasul la care a ajuns pornirea citirii (doar pentru diagnoza din build-urile de test). */
let readerStage = '';
export function lastReaderStage(): string { return readerStage; }

/**
 * Ultimul semn de viață al citirii. Butonul „Pornește citirea” de pe ecranul „Durează mai
 * mult decât de obicei” era mort cât prima încercare stătea agățată (Muse val 2, S8-2):
 * acum, cerut de om și fără progres de un minut, citirea veche e lăsată deoparte
 * (generația ei expiră, iar ea iese la primul pas) și pornește una nouă.
 */
let lastAliveAt = 0;
let generation = 0;
export const STALE_READER_MS = 60_000;
function alive(): void { lastAliveAt = Date.now(); }

export async function readWholeGallery(byUser = false): Promise<void> {
  if (running && byUser && Date.now() - lastAliveAt > STALE_READER_MS) {
    generation++;
    running = false;
    void releaseBackgroundAnalysis();
    useStore.getState().cancelImport();
  }
  readerStage = running ? 'deja pornită' : 'start';
  if (running || !isNativeMediaLibraryAvailable()) return;
  // Modelele de analiză se încarcă în paralel cu verificarea motoarelor și lista galeriei:
  // altfel primele 8 poze stăteau ~25 s la „0%” (video 3 dec.), cât se încărcau abia la import.
  void analysisPool.init().catch(() => undefined);
  // Cerut de om: se reîncearcă și pozele sărite data trecută.
  if (byUser) allowGalleryPrompt();
  readerBlock = null;
  if (byUser) { try { localStorage.removeItem(STOPPED_KEY); localStorage.removeItem(SKIPPED_KEY); localStorage.removeItem(ATTEMPTS_KEY); localStorage.setItem(STARTED_KEY, '1'); } catch { /* fără stocare */ } }
  else if (readerStopped() || !readerStarted()) { readerBlock = 'stopped'; return; }
  // După prima privire, restul galeriei pornește doar la cererea omului.
  if (!byUser && sampleDone() && !fullReadAccepted()) { readerBlock = 'stopped'; return; }
  // Întâi motoarele AI, apoi galeria (cerut: „încărcarea galeriei să nu pornească până
  // nu descarci toate modelele”). Și pornirea cerută de om așteaptă: când motoarele sunt
  // pe telefon, ENGINES_READY_EVENT repornește citirea (vezi LuminApp).
  readerStage = 'motoare';
  const { enginesReadyForGallery } = await import('./engines');
  if (!(await enginesReadyForGallery())) {
    const { enginesPromptPending } = await import('./dataMode');
    if (!enginesPromptPending()) void import('./clipBackfill').then(m => m.startClipBackfill());
    // Prima privire NU mai așteaptă motorul mare (Muse val 17, D5, aprobat de Alin): pornește pe
    // analiza de bază (fețe, ochi, claritate, serii, etichete), iar CLIP-ul vine din urmă și
    // re-punctează pozele (clipBackfill). Citirea întreagă așteaptă în continuare motoarele.
    if (sampleDone()) { readerBlock = 'engines'; return; }
  }
  if (running) return;
  running = true;
  const myGeneration = ++generation;
  // Pauza legitimă e semn de viață; o generație preluată iese din orice buclă de pauză (Muse val 11, K3-3).
  const live = (): boolean => { if (generation !== myGeneration) return false; alive(); return true; };
  alive();
  stopRequested = false;
  let holding = false;
  // Cât citește în fundal, analiza lasă loc ecranului (vezi AnalysisPool.setGentle).
  analysisPool.setGentle(true);
  analysisPool.setBackground(true);
  const lx = useLx.getState();
  try {
    // Cu acces parțial nu avem ce citi singuri; fără acces încă, citirea listei cere permisiunea.
    readerStage = 'acces';
    if ((await getPhotosAccess()) === 'limited') { readerBlock = 'limited'; sayBlocked(byUser); return; }
    readerStage = 'lista galeriei';
    const list = await listPhotosInRange(0, Date.now() + 1);
    if (!list.granted) { readerBlock = 'denied'; sayBlocked(byUser); return; }
    const known = new Set(useStore.getState().photos.map(p => p.mediaUri).filter(Boolean));
    const skipped = readSkipped();
    const allMissing = list.photos.filter(p => !known.has(p.uri) && !skipped.has(p.uri)).sort((a, b) => b.capturedAt - a.capturedAt);
    if (!allMissing.length) { readerBlock = list.photos.length ? 'nothingNew' : 'empty'; if (!list.photos.length) sayBlocked(byUser); return; }
    readerStage = `citesc ${allMissing.length}`;
    // Prima privire: doar cele mai noi poze, o singură dată. O bibliotecă veche (deja citită)
    // sau o galerie mică trece direct la citirea întreagă.
    // Întreruptă la mijloc (aplicația închisă), prima privire continuă până la cele 150. Înainte, cu peste
    // 50 de poze deja citite, repornirea trecea singură la toată galeria, fără ca omul s-o fi cerut.
    const run = sampleDone() ? null : readSampleRun();
    const already = run ? useStore.getState().photos.filter(p => p.mediaUri && !run.has(p.id)) : [];
    const limit = sampleDone() ? null : run ? Math.max(0, SAMPLE_SIZE - already.length) : sampleLimit(known.size, allMissing.length);
    if (limit === null && !sampleDone()) { setFlag(SAMPLE_DONE_KEY); setFlag(FULL_KEY); }
    const sampling = limit !== null;
    const missing = sampling ? allMissing.slice(0, limit) : allMissing;
    useLx.getState().setSampling(sampling);

    const beforeIds = run ?? new Set(useStore.getState().photos.map(p => p.id));
    if (sampling && !run) { try { localStorage.setItem(SAMPLE_RUN_KEY, JSON.stringify([...beforeIds])); } catch { /* fără stocare */ } }
    const locale = useStore.getState().locale;
    // Progresul se arată din toată galeria, nu din runda de acum: după o repornire, contorul o lua
    // de la „1%” deși pozele citite rămăseseră (raportat). La prima privire, din cele 150.
    const base = sampling ? already.length : Math.max(0, list.photos.length - allMissing.length);
    const all = base + missing.length;
    const bgText = (d: number) => t(locale, 'lx.reader.title', { done: base + d, total: all });
    // Câteva poze (ex. una salvată din editor) se citesc fără notificare: raportat
    // „a apărut 0 din o poză citite, deși nu era nimic”.
    if (missing.length >= 5) { await holdBackgroundAnalysis(all, bgText(0)); holding = true; }
    // Cifra din primul minut: copiile identice, adunate peste toate pachetele (S4-1/S4-2).
    const wowScan = createQuickScanAccumulator();
    useLx.getState().setWow(null);
    useLx.getState().setFound(already.length ? addFindings(NO_FINDINGS, useStore.getState().photos, new Set(already.map(p => p.id))) : NO_FINDINGS);
    let done = 0;
    /** Bara nu merge înapoi: partea făcută dintr-un lot se estimează, iar estimarea se corectează. */
    let shown = 0;
    // Prima privire: analizele complete și verdictele seriilor vin în fundal, lot cu lot.
    let settled = 0;
    const verdicts: Promise<void>[] = [];
    const ready = () => (sampling ? { ready: (already.length + settled) / Math.max(1, all) } : {});
    const settle = (uris: ReadonlySet<string>) => {
      const photos = useStore.getState().photos;
      const lot = new Set(photos.filter(p => p.mediaUri && uris.has(p.mediaUri)).map(p => p.id));
      useLx.getState().setFound(addFindings(useLx.getState().found, photos, lot));
    };
    let lastNotified = 0;
    let recentAnnounced = false;
    // Fără informații despre baterie n-avem cum aștepta încărcatul: citește ca până acum.
    const hasBattery = typeof (navigator as unknown as { getBattery?: unknown }).getBattery === 'function';
    const slowPhone = hasBattery && !ignoreBattery && oldPhoneMode(MEMORY_GB, missing.length);
    const yearAgo = Date.now() - 365 * 86_400_000;
    let yearAnnounced = false;
    lx.setReader({ done: base + done, total: all });
    // Pasul buclei e EXACT mărimea pachetului citit. Bug găsit (raportat „150 la început, 56 la final”):
    // pachetul era de 16, dar bucla înainta cu 32/64, deci sărea peste poze.
    let size = 0;
    // Indexul bibliotecii construit o dată pe citire, nu per pachet (Muse val 16, D).
    beginLibrarySession();
    for (let i = 0; i < missing.length; i += size) {
      // Cât omul se uită la ecranul de lucru: pachete mici, ca procentul să urce des (în pachete de
      // 64, bara stătea la 0% și la 69% cât se pregătea tot pachetul, raportat cu video).
      size = chunkSizeAt(i, sampling || useLx.getState().workMode ? 16 : CHUNK);
      // Așteaptă: alt import, aplicația în spate, bateria slabă.
      if (stopRequested || generation !== myGeneration) break;
      alive();
      // Nu mai așteaptă cât aplicația e în spate: serviciul din fundal (cu notificarea
      // lui) ține analiza pornită, cât îi permite telefonul — vezi Setări → Lucru în fundal.
      // Editorul deschis: pachetul următor așteaptă, ca tragerea de reglaje să rămână fluidă.
      // Editorul deschis ține citirea doar cât aplicația e pe ecran: plecat din aplicație cu o poză
      // deschisă, citirea stătea pe loc la nesfârșit (raportat: „în fundal tot nu a mers”).
      while (!stopRequested && live() && analysisPool.uiHeld() && document.visibilityState === 'visible') await sleep(700);
      // Cu aplicația pe ecran, un pachet întreg (citirea fișierelor, salvarea, seriile) pornește
      // abia după 8 s fără atingeri, nu doar analiza din el (video 12 nov.: derularea greoaie și
      // poza care abia se deschidea, cât citea galeria). Cu ecranul stins merge ca până acum.
      while (!stopRequested && live() && !sampling && !useLx.getState().workMode && document.visibilityState === 'visible' && (userActive(8_000) || analysisPool.uiHeld())) await sleep(600);
      while (!stopRequested && live() && (importBusy() || await lowBattery())) {
        // Alt import (ales de om) are întâietate; cititorul spune că așteaptă, nu pare blocat.
        const paused = importBusy() ? 'import' as const : await lowBattery() ? 'battery' as const : undefined;
        useLx.getState().setReader({ done: base + done, total: all, ...(paused ? { paused } : {}) });
        await sleep(4000);
      }
      if (stopRequested || generation !== myGeneration) break;
      if (slowPhone && missing[i].capturedAt < yearAgo) {
        if (!yearAnnounced) {
          yearAnnounced = true;
          useStore.getState().setNotice(t(useStore.getState().locale, 'lx.reader.yearDone', { left: missing.length - i }));
        }
        while (!stopRequested && live() && !(await isCharging())) {
          useLx.getState().setReader({ done: base + done, total: all, paused: 'charging' });
          await sleep(15_000);
        }
        if (stopRequested || generation !== myGeneration) break;
      }
      // Prima privire și ecranul „Lucrez la galeria ta”: viteză maximă, omul se uită la progres.
      const focus = sampling || useLx.getState().workMode;
      const fast = focus || readerPace({ charging: await isCharging(), visible: document.visibilityState === 'visible', active: userActive(20_000) }) === 'full';
      analysisPool.setGentle(!fast);
      analysisPool.setBackground(!focus);
      analysisPool.setFocus(focus);
      useLx.getState().setReader({ done: base + done, total: all, fast, ...ready() });
      const files = await jankSpan('citire-fisiere', () => readPhotoFiles(missing.slice(i, i + size), { lazy: true }));
      if (files.length) {
        try { useLx.getState().setWow(await wowScan.add(files.map(f => f.file))); } catch { /* doar o cifră în plus */ }
        const notice = useStore.getState().notice;
        // Bara urcă poză cu poză, nu din 24 în 24: altfel pare blocată.
        const chunkStart = i;
        const unsub = useStore.subscribe(s => {
          const p = s.progress;
          if (p && p.total > 0 && p.phase !== 'finalizat') {
            // Munca lotului = verdictele ușoare + analizele complete așteptate la grupare (A3):
            // altfel cifra părea înghețată minute întregi în interiorul unui pachet greu.
            shown = Math.max(shown, Math.min(missing.length, chunkStart + Math.round(lotShare(p, sampling) * files.length)));
            const d = shown;
            alive();
            useLx.getState().setReader({ done: base + d, total: all, ...ready() });
            // Notificarea urmează cifra din aplicație (raportat: 985 în aplicație, 936 în notificare),
            // cel mult o dată la 2 s, ca să nu încarce telefonul.
            if (holding && Date.now() - lastNotified >= 2000) { lastNotified = Date.now(); void updateHeldBackground(base + d, all, bgText(d)); }
          }
        });
        // Momentele (cele mai bune 1–3 din fiecare) trec prin toată biblioteca:
        // nu după fiecare pachet, ci la ~200 de poze și la final.
        // La prima privire, doar la capăt, o dată (mai jos), după verdictele seriilor.
        const momentsNow = !sampling && (Math.floor((i + size) / 200) > Math.floor(i / 200) || i + size >= missing.length);
        const uris = new Set(files.map(f => f.uri));
        const onVerdicts = sampling ? (gata: Promise<void>) => {
          const lotSize = size;
          // Verdictele abia venite trec prin aceeași reținere ca restul lotului (oamenii rămân „de văzut”).
          verdicts.push(gata.then(() => holdRejectsUntilTrained(useStore.getState().photos.filter(p => p.mediaUri && uris.has(p.mediaUri)).map(p => p.id))).catch(() => 0).then(() => {
            if (generation !== myGeneration) return;
            settled += lotSize;
            settle(uris);
            const r = useLx.getState().reader;
            if (r) useLx.getState().setReader({ ...r, ...ready() });
          }));
        } : undefined;
        try {
          await jankSpan(momentsNow ? 'analiza+momente' : 'analiza', () => useStore.getState().runImport(files.map(f => f.file), undefined, files.map(f => f.uri), { deferMoments: !momentsNow, quiet: true, firstLook: sampling, ...(onVerdicts ? { onVerdicts } : {}) }));
        } finally { unsub(); }
        // Fără mesajul „am importat 24 de poze” după fiecare pachet: rezumatul vine la final.
        useStore.setState({ notice });
        // Antrenat prea puțin: ce ar arunca AI-ul rămâne „de văzut” (vezi trainingGate.ts).
        await jankSpan('retinere-refuzuri', () => holdRejectsUntilTrained(useStore.getState().photos.filter(p => p.mediaUri && uris.has(p.mediaUri)).map(p => p.id)).catch(() => 0));
        // Mâncarea, locurile și obiectele: „de văzut” până știe că omul le păstrează.
        await holdUntilLearned(useStore.getState().photos.filter(p => p.mediaUri && uris.has(p.mediaUri)).map(p => p.id)).catch(() => 0);
        // Oamenii se umplu pe parcurs, nu abia la final (raportat: „nu a citit toată
        // galeria să o repartizeze la persoane”): fețele din pachetele citite primesc
        // amprenta și numele la fiecare ~200 de poze — după import, nu în paralel cu el.
        if (momentsNow && canEmbedFaces() && !stopRequested) await jankSpan('fete', () => placeFaces());
        // Cine are nume nu e scos de AI singur (vezi trainingGate.protectNamedPeople).
        if (momentsNow) { await protectNamedPeople().catch(() => 0); await keepBestOfDays().catch(() => 0); }
      }
      if (generation !== myGeneration) return;
      if (files.length && !sampling) settle(new Set(files.map(f => f.uri)));
      {
        const knownNow = new Set(useStore.getState().photos.map(p => p.mediaUri).filter(Boolean) as string[]);
        noteChunkOutcome(missing.slice(i, i + size).map(p => p.uri), knownNow);
      }
      done = Math.min(missing.length, i + size);
      shown = Math.max(shown, done);
      // Ultimele 3 luni sunt gata (primele citite): omul află că le poate folosi deja.
      const recentEdge = Date.now() - 90 * 86_400_000;
      if (!recentAnnounced && i + size < missing.length && missing[i + size].capturedAt < recentEdge && missing[0].capturedAt >= recentEdge) {
        recentAnnounced = true;
        useStore.getState().setNotice(t(useStore.getState().locale, 'lx.reader.recentDone', { left: missing.length - done }));
      }
      alive();
      useLx.getState().setReader({ done: base + done, total: all, ...ready() });
      if (holding) void updateHeldBackground(base + done, all, bgText(done));
      // Primele ~40 de poze sunt gata: pauză, ca omul să-l antreneze pe ele înainte de
      // restul galeriei. Continuă singur după test (sau când omul alege să continue fără).
      // Doar când antrenamentul chiar are din ce face perechi: dacă primele poze sunt capturi
      // sau documente, citirea merge mai departe și pauza vine la un pachet următor.
      if (!sampling && !trainingOffered() && !trainingInvitedThisSession() && done >= TRAIN_PAUSE_AT && worthPausing(missing.length - done) && !readTasteQuizDone() && !(await trainedEnough()) && quizReady(useStore.getState().photos)) {
        try { localStorage.setItem(TRAIN_OFFERED_KEY, '1'); } catch { /* fără stocare */ }
        noteTrainingInvite();
        skipTraining = false;
        analysisPool.setGentle(false);
        // Cu termen (Muse val 17, D4): cine a pornit citirea și a pus telefonul jos o găsea oprită
        // la +30 de poze, ore întregi. După 3 minute fără răspuns, sau 20 s cu aplicația în spate,
        // citirea merge mai departe singură; antrenamentul rămâne oferit pe card.
        const pauseStart = Date.now();
        let hiddenSince: number | null = null;
        while (!stopRequested && live() && !skipTraining && !readTasteQuizDone() && !(await trainedEnough())) {
          const now = Date.now();
          hiddenSince = document.visibilityState === 'visible' ? null : (hiddenSince ?? now);
          if (now - pauseStart > TRAIN_PAUSE_MAX_MS || (hiddenSince !== null && now - hiddenSince > 20_000)) break;
          useLx.getState().setReader({ done: base + done, total: all, paused: 'training' });
          await sleep(1200);
        }
        analysisPool.setGentle(true);
        if (generation !== myGeneration) return;
        useLx.getState().setReader({ done: base + done, total: all });
      }
      // Cu ecranul la vedere, telefonul respiră între pachete (aplicația rămâne fluidă);
      // în spate nu are pentru cine.
      // În fundal, fără niciun temporizator: Chromium le rărește la unul pe minut în paginile
      // ascunse, iar fiecare pachet aștepta un minut întreg (raportat: „ieșeam din aplicație
      // și nu rula”).
      if (document.visibilityState === 'visible' && i + size < missing.length) await sleep(sampling ? 150 : 800);
    }

    if (generation !== myGeneration) return;
    if (stopRequested) { void useStore.getState().applyMoments().catch(() => {}); return; } // oprit de om: fără rezumat
    // Pozele citite care tot n-au intrat (aceeași poză deja în Cherrypic sub alt fișier,
    // un fișier stricat): ținute minte, altfel se recitesc la fiecare revenire în aplicație
    // (raportat: „Cherrypic citește galeria 8/20” apărea de mai multe ori).
    const nowKnown = new Set(useStore.getState().photos.map(p => p.mediaUri).filter(Boolean));
    writeSkipped([...skipped, ...missing.map(p => p.uri).filter(u => !nowKnown.has(u))]);
    const fresh = useStore.getState().photos.filter(p => !beforeIds.has(p.id));
    if (sampling) {
      // `read`: câte s-au citit; diferența față de cele intrate e spusă pe card (raportat: „a scris 150, a terminat 56”).
      const result = { ids: fresh.map(p => p.id), left: allMissing.length - missing.length, read: already.length + missing.length, at: Date.now() };
      // Scris înainte de așteptarea de mai jos: aplicația închisă chiar acum își găsește rezultatul la repornire.
      if (fresh.length) { try { localStorage.setItem(SAMPLE_RESULT_KEY, JSON.stringify(result)); } catch { /* fără stocare */ } }
      setFlag(SAMPLE_DONE_KEY);
      // Antrenamentul se oferă pe cardul rezultatului, nu ca pauză în mijlocul citirii.
      try { localStorage.setItem(TRAIN_OFFERED_KEY, '1'); localStorage.removeItem(SAMPLE_RUN_KEY); } catch { /* fără stocare */ }
      if (fresh.length) {
        // Verdictele seriilor, cu termen: ce nu e gata până atunci nu se arată ca hotărât (`found.ids`).
        await awaitVerdicts(Promise.all(verdicts), () => ready().ready ?? 1);
        if (generation !== myGeneration) return;
        await useStore.getState().applyMoments().catch(() => {});
        await holdRejectsUntilTrained(result.ids).catch(() => 0);
        await holdUntilLearned(result.ids).catch(() => 0);
        await protectNamedPeople().catch(() => 0);
        await keepBestOfDays().catch(() => 0);
        // Amprentele fețelor (poza decodată mare, una câte una, după 4 s fără atingeri) țineau ecranul
        // la „150 din 150” câteva secunde bune. Rezultatul nu are nevoie de ele: „Cine e?” apare după.
        if (canEmbedFaces()) void placeFaces();
        useLx.getState().setSampleResult(result);
      }
      return;
    }
    // Gata cu toată galeria, cu aplicația în spate: o notificare îl aduce pe om înapoi exact
    // când merită (cerut). Doar pentru citirile mari; prima privire are ecranul ei.
    if (fresh.length >= 20 && document.visibilityState !== 'visible') {
      const st = useStore.getState();
      const kept = fresh.filter(p => p.status === 'selected').length;
      void import('../core/nativeNotifications').then(m => m.showNotification({
        title: t(st.locale, 'lx.reader.notifyTitle'),
        body: t(st.locale, 'lx.reader.notifyBody', { total: fresh.length, kept }),
        channelName: t(st.locale, 'lx.reader.notifyChannel')
      })).catch(() => false);
    }
    let announced = false;
    try { announced = localStorage.getItem(ANNOUNCED_KEY) === '1'; localStorage.setItem(ANNOUNCED_KEY, '1'); } catch { /* fără stocare */ }
    // Prima citire completă primește un rezumat; completările de mai târziu, nu.
    if (!announced && fresh.length) {
      useLx.getState().setReaderResult({
        total: list.photos.length,
        kept: useStore.getState().photos.filter(p => p.status === 'selected').length,
        waiting: useStore.getState().photos.filter(p => !p.aside && (p.status === 'review' || p.status === 'pending' || p.status === 'candidate')).length
      });
    }
  } catch (err) {
    // O citire eșuată nu oprește aplicația; data viitoare reia de unde a rămas. Dar nu mai e tăcută
    // (Muse val 15, C-6): ecranul de lucru arată că s-a oprit, cu „Pornește citirea”, iar eroarea
    // intră în jurnalul din „Raportează o problemă”.
    readerBlock = 'failed';
    void import('../core/errorLog').then(m => m.logError('galleryReader', String((err as Error)?.message ?? err), (err as Error)?.stack)).catch(() => undefined);
  } finally {
    // O citire lăsată deoparte (S8-2) nu strică starea celei care a preluat.
    if (generation === myGeneration) {
      endLibrarySession();
      if (holding) void releaseBackgroundAnalysis();
      analysisPool.setGentle(false);
      analysisPool.setBackground(false);
      analysisPool.setFocus(false);
      useLx.getState().setSampling(false);
      running = false;
      useLx.getState().setReader(null);
      // Fețele mici amânate la prima privire se caută acum, în liniște.
      if (!stopRequested) void import('./resumeFaces').then(m => m.resumePendingFaces(undefined, () => void learnFaces())).then(n => { if (n) void learnFaces(); return import('./receivedPass'); }).then(m => m.receivedPass()).catch(() => undefined);
    }
  }
}


/**
 * Câte poze sunt de citit și cât ar dura, ca omul să știe la ce să se aștepte
 * înainte să pornească (cerut: „să-l întrebe dacă vrea s-o pornească și să-l
 * anunțe de timpul estimat”). Viteza: din ultimul import măsurat, altfel o
 * medie prudentă pentru un telefon obișnuit.
 */
export const PHOTOS_PER_MINUTE = 40;
export async function galleryReadEstimate(): Promise<{ count: number; minutes: number } | null> {
  if (!isNativeMediaLibraryAvailable()) return null;
  try {
    const list = await listPhotosInRange(0, Date.now() + 1);
    if (!list.granted) return null;
    const known = new Set(useStore.getState().photos.map(p => p.mediaUri).filter(Boolean));
    const count = list.photos.filter(p => !known.has(p.uri)).length;
    const st = useStore.getState().lastImportStats;
    const measured = st && st.count >= 8 && st.durationMs > 0 ? (st.count / st.durationMs) * 60_000 : 0;
    const rate = measured > 5 ? Math.min(120, measured) : PHOTOS_PER_MINUTE;
    return { count, minutes: Math.max(1, Math.round(count / rate)) };
  } catch { return null; }
}
