/**
 * lumin/clipBackfill.ts
 * După ce modelul CLIP ajunge pe telefon (o dată, pe Wi-Fi), trece în liniște și
 * prin pozele analizate înainte: scor estetic + etichete mai sigure. Nu schimbă
 * nicio decizie (păstrat/respins; excepție: gluma cu o față în ea și bonul trec la „de decis”) — doar scorul AI și etichetele, deci căutarea,
 * dosarele și „cea mai bună poză” devin mai bune fără să mute nimic sub ochii omului.
 *
 * Merge câte o poză, cu pauze, și stă cât timp rulează un import.
 */
import { corrected } from '../core/notSo';
import { db } from '../core/db';
import { contextEngine } from '../core/learning/ContextEngine';
import { clipAnalyze, prepareClip, refineTags, releaseClip, isClipPlatform } from '../core/clip/clipEngine';
import { contentNotesOf, peopleInFrame, type ContentNote } from '../core/contentNotes';
import { receivedGraphic } from '../core/photoVerdict';
import { clipPaper } from '../core/singletonVerdict';
import { safeToDropForDuplicate } from '../core/trustGuard';
import { downloadModels, getModelsState, refreshModels, setModelsState, syncDownloadGate } from './aiModels';
import { humanChoice, useStore, writeAuto, sampleOnlyLibrary, type PhotoView } from '../state/store';
import { holdBackgroundAnalysis, releaseBackgroundAnalysis, updateHeldBackground } from '../core/backgroundAnalysis';
import { t } from '../i18n';
import { waitForUserIdle } from '../core/userIdle';
import { weakDevice } from '../core/deviceClass';
import { dataMode } from './dataMode';
import { releaseTranslator, translateLangFor, translateTexts } from '../core/translate';
import { ENGINES, engineReady, refreshEngines } from './engines';
import { captionPhoto, closeFlorence, joyOf, prepareFlorence } from '../core/extraEngines';
import { mergeCaptionTags } from '../core/captionTags';
import { cryingIn, readFaces, type FaceReading } from '../core/evidence';
import type { AnalysisRecord } from '../core/db';
/** Câte poze nesigure descrie Florence-2 la o trecere (doar la încărcare, pe telefoane puternice). */
const UNSURE_PER_PASS = 30;
/** Pe baterie: mai puține, și doar cu bateria peste 30 %. */
const UNSURE_ON_BATTERY = 10;
const BATTERY_MIN = 0.3;
import { analysisIdsWithoutClip, filterAnalyses } from '../core/photoVectors';

const BATCH = 12;
// v4: curba notelor de peste 85 și plafonul pozelor cu marginile întinse; altfel se amestecă două scări.
const RESCORE_KEY = 'cherrypic.rescore.v4';
const PAUSE_MS = 40;
let running = false;
/** Raportat: „în fundal nu face analiza”. Notificarea ține aplicația activă și când ieși din ea. */
let holding = false;

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Un pas de după analiză care se agață nu mai oprește restul: cel mult 3 minute, erorile se înghit. */
const capped = <T,>(work: Promise<T>, ms = 180_000): Promise<T | undefined> =>
  Promise.race([work.catch(() => undefined), sleep(ms).then(() => undefined)]);
/**
 * Așteaptă cât rulează un import (are prioritate). „finalizat” nu mai e import: rămânea uneori
 * agățat după ultimul pachet, iar trecerile de aici așteptau la nesfârșit (raportat: „Analizez
 * pozele: 0 din 8” și „Ultimele detalii: 0 din 21” pe loc). Cel mult 10 minute, apoi mergem mai departe.
 */
async function waitImportDone(): Promise<void> {
  const until = Date.now() + 10 * 60_000;
  while (Date.now() < until) {
    const p = useStore.getState().progress;
    if (!p || p.phase === 'finalizat') return;
    await sleep(3000);
  }
}
interface ClipSeen { sceneTags?: string[]; aiScore: number; aiFactors: PhotoView['aiFactors']; aesthetic: number; contentNotes: ContentNote[]; status?: 'review'; aside?: 'document' }
/** Ce a văzut CLIP, pe ecran: nota cu tot cu motivele ei (pilot.ts le citește). Ce a ales omul cât a mers lotul rămâne. */
export function afterClip(p: PhotoView, { status, aside, ...seen }: ClipSeen): PhotoView {
  return { ...p, ...seen, ...(status && !humanChoice(p) ? { status } : {}), ...(aside ? { aside } : {}) };
}

/**
 * Pauza dintre poze, ca derularea să rămână fluidă — dar numai cât ecranul e aprins. Cu ecranul
 * stins (aplicația în fundal), WebView-ul încetinește temporizatoarele până la una pe minut, deci
 * „40 ms” ajungea aproape un minut pe poză (raportat: „50 din 150” în 29 de minute). Fără ecran
 * nu are ce sacada: trecem direct mai departe (un microtask, nu un temporizator).
 */
const breathe = () => (document.visibilityState === 'visible' ? sleep(PAUSE_MS) : Promise.resolve());

export async function startClipBackfill(anyNetwork = dataMode() !== 'wifi'): Promise<void> {
  if (running || !isClipPlatform()) return;
  // Prima pornire: întâi omul alege rețeaua (cardul de pe Azi), apoi descărcăm.
  if (dataMode() === null) { await refreshModels().catch(() => undefined); if (!getModelsState().visionReady) return; }
  running = true;
  try {
    // Motoarele deja pe telefon: analiza nu descarcă nimic, deci merge și pe date mobile
    // (altfel, pornită acum la fiecare deschidere, ar fi arătat „aștept Wi-Fi” degeaba).
    const ready = await (await import('./engines')).enginesReadyForGallery().catch(() => false);
    const allow = ready || anyNetwork || await syncDownloadGate();
    if (!allow) {
      setModelsState({ phase: 'metered', error: undefined });
      return;
    }
    // Întâi toate motoarele. Analiza galeriei pornește la sfârșitul descărcării,
    // nu în timpul ei (raportat: „Analizez pozele” cât 2 din 12 motoare erau pe telefon).
    // Doar motoarele esențiale (~124 MB) înainte de galerie; restul vin în fundal, în liniște
    // (descărcarea în trepte: prima pornire nu mai așteaptă ~1 GB).
    const engines = await import('./engines');
    if (!(await engines.enginesReadyForGallery())) {
      const got = await engines.downloadEssentialEngines();
      if (!got) { setModelsState({ phase: 'error' }); return; }
    }
    void engines.fetchRemainingEngines();
    engines.wireEngineRetry();
    // Rețeaua a fost verificată deja; prepare() nu mai are voie să refuze Wi-Fi-ul real.
    // Pe date mobile, doar ce e deja pe telefon: căutarea (136 MB) vine pe Wi-Fi (S3-2).
    await downloadModels(await engines.onRealWifi());
    if (!getModelsState().visionReady && !(await prepareClip(true))) return;
    // Lista se reface până nu mai rămâne nimic: pozele citite DUPĂ ce trecerea a pornit (citirea
    // galeriei merge în paralel) rămâneau fără CLIP, iar cardul arăta „Gata” (raportat: „fără CLIP”
    // la sute de poze după citirea întregii galerii). Pozele la care CLIP dă greș nu se reiau la infinit.
    const failed = new Set<string>();
    let total = 0;
    for (let round = 0; round < 20; round++) {
    const todo = (await analysisIdsWithoutClip()).filter(id => !failed.has(id));
    if (round > 0 && !todo.length) break;
    total += todo.length;
    setModelsState({ phase: 'scanning', scanned: 0, toScan: todo.length });
    const bgText = (d: number) => t(useStore.getState().locale, 'lx.models.scanning', { done: d, total: todo.length });
    if (todo.length > 0 && !holding) { await holdBackgroundAnalysis(todo.length, bgText(0)); holding = true; }
    for (let i = 0; i < todo.length; i += BATCH) {
      const changed = new Map<string, ClipSeen>();
      let k = i;
      for (const id of todo.slice(i, i + BATCH)) {
        k++;
        await waitImportDone();
        await waitForUserIdle();
        const [photo, analysis] = await Promise.all([db.photos.get(id as string), db.analyses.get(id as string)]);
        // Fără adresă în galerie (import de pe web) sau fără analiză (poză ștearsă între timp): nu se
        // reia la fiecare din cele 20 de runde (găsit la verificare: lista nu se golea niciodată, iar
        // trecerea repeta „Analizez pozele” de 20 de ori, cu totalul umflat în anunțul de la final).
        if (!photo?.mediaUri || !analysis) { failed.add(id as string); continue; }
        if (analysis.clipEmbedding !== undefined) continue;
        const clip = await clipAnalyze({ uri: photo.mediaUri, maxSide: 480 });
        if (!clip) { failed.add(id as string); await breathe(); continue; }
        const tags = refineTags(analysis.sceneTags, clip.embedding);
        const next = corrected({ ...analysis, aesthetic: clip.aesthetic, clipEmbedding: clip.embedding, clipQuality: clip.quality, sceneTags: tags.length ? tags : undefined });
        const prediction = await contextEngine.predict(next, photo.genre);
        next.aiScore = prediction.score;
        next.aiFactors = prediction.topFactors;
        next.aiUncertainty = prediction.uncertainty;
        next.aiPersonalDelta = prediction.personalDelta;
        await db.analyses.put(next);
        // Singura decizie care se schimbă aici, și doar spre „întreabă-mă”: gluma sau felicitarea cu o față în
        // ea și bonul abia recunoscut erau aprobate înainte ca CLIP să le vadă. Ce a hotărât omul rămâne.
        const now = await db.photos.get(photo.id);
        const paper = !!now && !now.aside && !now.groupId && clipPaper(next, analysis.sceneTags);
        const doubt = !!now && now.aiDecided !== false && (paper || (now.status === 'selected' && receivedGraphic(next)));
        if (doubt) await db.photos.update(photo.id, { status: 'review', ...(paper ? { aside: 'document' as const } : {}) });
        // Și motivele din conținut: „oamenii sunt departe” se vede abia cu CLIP (altfel apărea doar
        // după repornirea aplicației, iar plasele care îl citesc din galerie nu-l vedeau).
        changed.set(photo.id, { sceneTags: next.sceneTags, aiScore: next.aiScore, aiFactors: next.aiFactors, aesthetic: clip.aesthetic, contentNotes: contentNotesOf(next), ...(doubt ? { status: 'review' as const, ...(paper ? { aside: 'document' as const } : {}) } : {}) });
        // Notificarea se mișcă după fiecare poză, nu doar la final de pachet („0 din 8” pe loc, raportat).
        void updateHeldBackground(k, todo.length, bgText(k));
        await breathe();
      }
      setModelsState({ scanned: Math.min(todo.length, i + BATCH) });
      void updateHeldBackground(Math.min(todo.length, i + BATCH), todo.length, bgText(Math.min(todo.length, i + BATCH)));
      if (changed.size) {
        useStore.setState(s => ({
          photos: s.photos.map(p => {
            const c = changed.get(p.id);
            return c ? afterClip(p, c) : p;
          })
        }));
      }
    }
    }
    setModelsState({ phase: getModelsState().textReady ? 'ready' : getModelsState().phase === 'scanning' ? 'idle' : getModelsState().phase });
    // Analiza s-a terminat: notificarea pleacă acum, nu după pașii de mai jos (raportat: „Analizez
    // pozele: 6 din 6” rămasă pe ecran). Trecerea adâncă își ia singură notificarea, dacă are ce face.
    if (holding) { holding = false; void releaseBackgroundAnalysis(); }
    // Întâi seriile: un cadru străin de serie nu are voie să fie judecat drept „dublură” mai jos.
    await capped((async () => (await import('./seriesCheck')).checkSeriesByClip())());
    await capped(rescueMisrejected());
    // O dată, după regulile noi (claritatea pe întuneric, notele plafonate pentru pozele mișcate,
    // pozele fără nimeni cu notă mică): notele vechi se refac, iar deciziile AI-ului cu ele. Ce a
    // hotărât omul nu se atinge (core/redecide.ts). Raportat: poze mișcate și „strada cu mașina” păstrate.
    try {
      // Nu peste o bibliotecă încă eșantion (Muse val 18, B1): re-hotărârea așteaptă citirea întreagă.
      if (localStorage.getItem(RESCORE_KEY) !== '1' && !sampleOnlyLibrary()) {
        await capped(useStore.getState().rescorePhotos(), 300_000);
        localStorage.setItem(RESCORE_KEY, '1');
      }
    } catch { /* data viitoare */ }
    // Re-evaluarea din fundal nu dă mesaj și nu schimbă ecranul la care se uită omul (heldPhotos.ts).
    if (total >= 50 && getModelsState().textReady) {
      // O dată, după o trecere mare: omul află că poate căuta în cuvinte.
      useStore.getState().setNotice(t(useStore.getState().locale, 'lx.models.doneNotice', { count: total }));
    }
    await capped(recheckSpecies());
    // Claritatea pe față: portretele cu fundal estompat nu mai sunt „neclare”; apoi plasele.
    if (((await capped((async () => (await import('./faceFocus')).faceFocusPass())())) ?? 0) > 0) {
      const g = await import('./trainingGate');
      await g.protectNamedPeople(); await g.keepBestOfDays();
    }
    // Amprentele noi: modelul de gust personal le poate folosi acum.
    await capped((async () => (await import('./tasteApply')).trainAndApplyTaste())());
    await capped(paperTextPass());
    await deepPass();
  } catch {
    // CLIP e un bonus: dacă ceva nu merge, aplicația rămâne exact ca înainte.
  } finally {
    if (holding) { holding = false; void releaseBackgroundAnalysis(); }
    running = false;
    // Pe 3–4 GB, modelele rămase în memorie făceau ca Android să închidă aplicația din fundal.
    if (await weakDevice()) {
      const p = useStore.getState().progress;
      if (!p || p.phase === 'finalizat') void releaseClip();
    }
  }
}

/**
 * După fiecare import (bara de progres dispare), pozele noi trec prin CLIP în
 * fundal. Așa importul rămâne la fel de rapid ca înainte de CLIP.
 */
let watching = false;
export function watchImportsForClip(): void {
  if (watching || !isClipPlatform()) return;
  watching = true;
  // La pus în încărcare: descrierile amânate pornesc acum.
  void (navigator as unknown as { getBattery?: () => Promise<EventTarget & { charging: boolean }> }).getBattery?.()
    .then(b => b.addEventListener('chargingchange', () => { if (b.charging) window.setTimeout(() => { void startClipBackfill(); }, 5000); }))
    .catch(() => undefined);
  let was = !!useStore.getState().progress;
  useStore.subscribe(st => {
    const now = !!st.progress;
    if (was && !now) window.setTimeout(() => { void startClipBackfill(); }, 1500);
    was = now;
  });
}

/**
 * Plasa de siguranță, pe pozele scoase deja de motor (nu de om): înapoi „de decis” dacă CLIP vede
 * oameni fără față detectată (glugă, fular) sau dacă „dublura” nu e o dublură după regulile de acum
 * (raportat: fetița în zăpadă scoasă ca „aproape la fel” cu o poză de departe). Rulează după CLIP.
 */
async function rescueMisrejected(): Promise<number> {
  const st = useStore.getState();
  const rejected = st.photos.filter(p => p.status === 'rejected' && p.aiDecided !== false && !p.aside);
  if (!rejected.length) return 0;
  const byId = new Map(st.photos.map(p => [p.id, p]));
  const keptInGroup = new Map<string, string>();
  for (const p of st.photos) if (p.groupId && p.status === 'selected' && !keptInGroup.has(p.groupId)) keptInGroup.set(p.groupId, p.id);
  // Totul dintr-o dată (trei citiri în bloc), nu trei citiri pe fiecare poză respinsă dintr-o serie.
  const keptIds = [...new Set(rejected.map(p => (p.groupId ? keptInGroup.get(p.groupId) : undefined)).filter((id): id is string => !!id))];
  const [analyses, keptAnalyses, rows] = await Promise.all([
    db.analyses.bulkGet(rejected.map(p => p.id)),
    db.analyses.bulkGet(keptIds),
    db.photos.bulkGet([...rejected.map(p => p.id), ...keptIds])
  ]);
  const keptA = new Map(keptIds.map((id, i) => [id, keptAnalyses[i]]));
  const hashOf = new Map(rows.filter(r => !!r).map(r => [r!.id, r!.dHash]));
  const back: string[] = [];
  for (let i = 0; i < rejected.length; i++) {
    const p = rejected[i], a = analyses[i];
    if (!a) continue;
    const e = a.clipEmbedding;
    const keptId = p.groupId ? keptInGroup.get(p.groupId) : undefined;
    if (keptId && keptId !== p.id) {
      const k = byId.get(keptId);
      const ka = keptA.get(keptId);
      if (k && ka && !safeToDropForDuplicate(
        { id: p.id, hash: hashOf.get(p.id), faceCount: a.faceCount, persons: p.personNames, clipEmbedding: e },
        { id: k.id, hash: hashOf.get(k.id), faceCount: ka.faceCount, persons: k.personNames, clipEmbedding: ka.clipEmbedding })) back.push(p.id);
      continue;
    }
    // Oamenii nu pleacă singuri, fără o dublură păstrată: nici cei fără față găsită (CLIP sau
    // etichetele îi văd), nici cei a căror față a fost găsită abia mai târziu (fularul, culcată
    // pe o parte) — raportat: Ada, nota 93, „AI: n-aș păstra-o”, fără niciun motiv.
    if ((a.faceCount ?? 0) > 0 || p.personNames.length > 0 || peopleInFrame(a)) back.push(p.id);
  }
  if (!back.length) return 0;
  const set = await writeAuto(back.map(id => [id, { status: 'review' }] as const));
  useStore.setState(s => ({ photos: s.photos.map(p => (set.has(p.id) && !humanChoice(p) ? { ...p, status: 'review' } : p)) }));
  return set.size;
}

const DEEP_SKIP_KEY = 'cherrypic.deepSkip.v1'; // gitleaks:allow — nume de cheie localStorage, nu un secret
function readDeepSkip(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(DEEP_SKIP_KEY) ?? '[]') as string[]); } catch { return new Set(); }
}
function writeDeepSkip(s: Set<string>): void {
  try { localStorage.setItem(DEEP_SKIP_KEY, JSON.stringify([...s].slice(-3000))); } catch { /* fără stocare */ }
}

/**
 * A doua trecere, mai adâncă: expresia fețelor (FER+) la pozele cu oameni și
 * descrierea în cuvinte (Florence-2) la pozele păstrate. Ambele doar pe telefon,
 * în fundal; descrierea intră la căutare, bucuria în scorul AI.
 */
async function deepPass(): Promise<void> {
  // Traducerea descrierii: doar dacă motorul limbii aplicației e pe telefon.
  const trLang = translateLangFor(useStore.getState().locale);
  await refreshEngines().catch(() => undefined);
  const trEngine = trLang ? ENGINES.find(e => e.id === `translate_${trLang}`) : undefined;
  const canTranslate = !!trEngine && engineReady(trEngine);
  const needsTr = (a: { aiDescription?: string; aiDescriptionLang?: string }) => canTranslate && !!a.aiDescription && a.aiDescriptionLang !== trLang;
  // Doar pozele la care chiar e ceva de făcut: descrierea se face numai la cele păstrate (și nu pe
  // telefoanele slabe). Înainte intrau în listă toate pozele fără descriere, parcurse degeaba una
  // câte una (raportat: „Ultimele detalii: 50 din 150” după aproape jumătate de oră).
  // Pe baterie (peste 30 %), Florence-2 citește doar câteva poze nesigure, unde schimbă alegerea; descrierile
  // pozelor deja păstrate așteaptă încărcătorul (cerut de Alin: „să pornească și fără telefonul la încărcat”).
  const bat = await (await import('./galleryReader')).batteryState();
  const onBattery = !bat.charging;
  const keptNow = new Set(onBattery ? [] : useStore.getState().photos.filter(p => p.status === 'selected').map(p => p.id));
  // Și pozele nesigure (de decis): acolo citirea scenei schimbă alegerea, nu doar descrierea din galerie
  // (raportat cu video, 23 dec.: copiii de la serbare, „nu sunt sigur”).
  // Cel mult UNSURE_PER_PASS pe trecere, cele mai noi întâi: aplicația nu se îngreunează (cerut de Alin).
  const unsure = useStore.getState().photos
    .filter(p => !p.aside && p.status !== 'selected' && p.status !== 'rejected' && !p.aiDescription)
    .sort((x, y) => (y.capturedAt ?? 0) - (x.capturedAt ?? 0)).slice(0, onBattery ? UNSURE_ON_BATTERY : UNSURE_PER_PASS);
  for (const p of unsure) keptNow.add(p.id);
  const weakNow = await weakDevice();
  // Descrierile doar cu motorul deja pe telefon: altfel pregătirea îl descărca pe loc (275 MB) și
  // notificarea stătea la „0 din 21” (raportat). Îl aduce descărcarea din fundal, pe rețeaua aleasă.
  const describeEngine = ENGINES.find(e => e.id === 'describe');
  // Descrierile durează câteva secunde pe poză: doar cât telefonul se încarcă (raportat: „se pierde
  // mult timp aici și sunt doar câteva poze”). Zâmbetele, rapide, se fac oricând.
  const describeReady = (bat.charging || bat.level >= BATTERY_MIN) && !weakNow && !!describeEngine && engineReady(describeEngine);
  // Pozele la care treaba n-a reușit (descriere goală, poză mutată) nu mai intră la fiecare pornire.
  const skip = readDeepSkip();
  const wantsCaption = (a: { photoId: string; aiDescription?: string; clipEmbedding?: number[] }) =>
    describeReady && !a.aiDescription && a.clipEmbedding !== undefined && keptNow.has(a.photoId) && !skip.has(a.photoId);
  // Și fețele cu gura larg deschisă și ochii strânși, citite înainte ca supărarea să fie ținută minte.
  const wantsExpression = (a: Pick<AnalysisRecord, 'joy' | 'faces'>) => a.faces.length > 0
    && (a.joy === undefined || a.faces.some(f => f.distress === undefined && f.isBlinking && f.mouthOpen === true));
  const rows = await filterAnalyses(a => !skip.has(a.photoId) && (wantsExpression(a) || wantsCaption(a) || needsTr(a)), {
    // Pre-sita fără vectori: doar rândurile candidate se citesc întregi (CLIP-ul se verifică după).
    scalar: a => !skip.has(a.photoId) && (wantsExpression(a) || (describeReady && !a.aiDescription && keptNow.has(a.photoId)) || needsTr(a))
  });
  if (!rows.length) return;
  // Vizibil în Setări și ținut viu în fundal, ca trecerea CLIP.
  setModelsState({ phase: 'scanning', scanned: 0, toScan: rows.length });
  // Totalul acestei treceri, nu al celei dinainte (raportat: „1060 din 348”).
  // Alt text decât citirea: după „Gata” omul vedea iar „Analizez pozele: 10 din 38” și credea că
  // a luat-o de la capăt (raportat cu captură).
  const bgText = (d: number) => t(useStore.getState().locale, 'lx.models.polishing', { done: Math.min(d, rows.length), total: rows.length });
  if (!holding) { await holdBackgroundAnalysis(rows.length, bgText(0)); holding = true; }
  else void updateHeldBackground(0, rows.length, bgText(0));
  const kept = keptNow;
  let captioned = 0, crying = 0;
  // Descrierile (Florence-2, ~275 MB în lucru) doar pe telefoanele cu memorie destulă.
  const weak = await weakDevice();
  const needFlorence = !weak && rows.some(a => wantsCaption(a) && kept.has(a.photoId));
  // Încărcarea motorului de descrieri durează: notificarea spune asta, nu „0 din 21” fără mișcare (raportat).
  if (needFlorence) void updateHeldBackground(0, rows.length, t(useStore.getState().locale, 'lx.models.polishPrep'));
  // Fiecare apel nativ are o limită: unul agățat (memorie, un fișier ciudat) ținea notificarea
  // „Ultimele detalii: x din N” pe loc la nesfârșit și bloca trecerile următoare (`running`).
  const florence = needFlorence ? (await capped(prepareFlorence())) === true : false;
  let done = 0;
  const pending = new Map<string, { joy?: number; reading?: FaceReading; aiScore: number; aiFactors: PhotoView['aiFactors']; sceneTags?: string[]; aiDescription?: string; aiDescriptionTr?: string; aiDescriptionLang?: string }>();
  const flush = () => {
    if (!pending.size) return;
    const ch = new Map(pending); pending.clear();
    useStore.setState(st => ({ photos: st.photos.map(p => { const c = ch.get(p.id); return c ? { ...p, ...c } : p; }) }));
  };
  for (const a of rows) {
    await waitImportDone();
    await waitForUserIdle();
    const photo = await db.photos.get(a.photoId);
    if (!photo?.mediaUri) { skip.add(a.photoId); done++; continue; }
    let next = { ...a };
    let changed = false;
    if (wantsExpression(a)) {
      const read = (await capped(joyOf(photo.mediaUri, a.faces.map(f => f.box as number[])), 30_000)) ?? null;
      const joy = read?.joy ?? null;
      next.joy = joy ?? a.joy ?? 0;
      // Fără citire (față prea mică), 0: altfel poza ar fi întrebată din nou la fiecare trecere.
      next.faces = a.faces.map((f, i) => ({ ...f, distress: read?.distress[i] ?? 0 }));
      if (joy !== null && joy > 0.85 && !(next.sceneTags ?? []).includes('laughing')) next.sceneTags = [...(next.sceneTags ?? []), 'laughing'];
      changed = true;
    }
    if (florence && wantsCaption(a) && kept.has(a.photoId)) {
      const cap = (await capped(captionPhoto(photo.mediaUri), 90_000)) ?? null;
      if (cap) {
        next.aiDescription = cap;
        // Ce a citit în scenă intră în etichete: decizia, momentul și explicația îl folosesc.
        next.sceneTags = mergeCaptionTags(next.sceneTags, cap);
        changed = true; captioned++;
      } else skip.add(a.photoId);
    }
    if (canTranslate && trLang && next.aiDescription && next.aiDescriptionLang !== trLang) {
      const [t] = (await capped(translateTexts(trLang, [next.aiDescription]), 30_000)) ?? [];
      if (t) { next.aiDescriptionTr = t; next.aiDescriptionLang = trLang; changed = true; }
    }
    if (changed) {
      next = corrected(next);
      if (cryingIn(next)) crying++;
      const prediction = await contextEngine.predict(next, photo.genre);
      next.aiScore = prediction.score;
      next.aiFactors = prediction.topFactors;
      await db.analyses.put(next);
      pending.set(a.photoId, { joy: next.joy, reading: readFaces(next.faces), aiScore: next.aiScore, aiFactors: next.aiFactors, sceneTags: next.sceneTags, aiDescription: next.aiDescription, aiDescriptionTr: next.aiDescriptionTr, aiDescriptionLang: next.aiDescriptionLang });
    }
    done++;
    // Galeria se redesenează o dată la 10 poze, nu după fiecare (sacadări la derulare).
    if (pending.size >= 10 || done === rows.length) flush();
    // După fiecare poză: sunt puține (doar cele cu ceva de făcut), iar fiecare durează câteva secunde.
    void updateHeldBackground(done, rows.length, bgText(done)); setModelsState({ scanned: done });
    await breathe();
  }
  flush();
  writeDeepSkip(skip);
  if (florence) await closeFlorence();
  // Pozele citite acum pot fi momente (copiii cu Moș Crăciun): verdictul AI-ului se reia pe ele.
  if (captioned > 0 || crying > 0) await useStore.getState().rescorePhotos().catch(() => undefined);
  if (canTranslate) await releaseTranslator();
  setModelsState({ phase: getModelsState().textReady ? 'ready' : 'idle', scanned: rows.length });
}

const SPECIES_KEY = 'cherrypic.speciesRecheck.v1';
/**
 * O singură dată: pozele care aveau deja amprenta CLIP își refac eticheta de pisică/câine
 * cu regula nouă din refineTags (raportat: „poze cu câini” arăta pisici și un om pe canapea).
 */
async function recheckSpecies(): Promise<void> {
  try { if (localStorage.getItem(SPECIES_KEY)) return; } catch { return; }
  const species = /^(cat|kitten|dog|puppy)$/i;
  const rows = await filterAnalyses(a => !!a.clipEmbedding && (a.sceneTags ?? []).some(tag => species.test(tag)), { scalar: a => (a.sceneTags ?? []).some(tag => species.test(tag)) });
  const changed = new Map<string, string[] | undefined>();
  for (const a of rows) {
    const tags = refineTags(a.sceneTags, a.clipEmbedding!);
    if (tags.length === (a.sceneTags ?? []).length && tags.every((tag, i) => tag === a.sceneTags![i])) continue;
    const next = tags.length ? tags : undefined;
    await db.analyses.update(a.photoId, { sceneTags: next });
    changed.set(a.photoId, next);
  }
  if (changed.size) {
    useStore.setState(s => ({ photos: s.photos.map(p => (changed.has(p.id) ? { ...p, sceneTags: changed.get(p.id) } : p)) }));
  }
  try { localStorage.setItem(SPECIES_KEY, '1'); } catch { /* data viitoare */ }
}

/**
 * Textul bonurilor și documentelor, citit după galerie, nu în timpul ei: la citire, hârtia
 * recunoscută din prima trecere sare peste OCR (vezi analyzeNative skipOcr), ca un șir de
 * bonuri să nu țină toată galeria pe loc. Aici se citesc, câte una, ca să rămână căutabile.
 */
async function paperTextPass(): Promise<void> {
  const { detectTextNative, isNativeTextRecognitionAvailable } = await import('../core/nativeTextRecognition');
  if (!isNativeTextRecognitionAvailable()) return;
  const { photoTextFromBlocks } = await import('../core/photoText');
  const { useLx } = await import('./lxStore');
  // Cât citește galeria, nu: bonurile au fost sărite tocmai ca citirea să nu stea după ele.
  if (useLx.getState().reader) return;
  const papers = useStore.getState().photos.filter(p => p.aside === 'document' && p.mediaUri).map(p => p.id);
  for (const id of papers) {
    if (useLx.getState().reader) return;
    await waitImportDone();
    await waitForUserIdle();
    const [photo, analysis] = await Promise.all([db.photos.get(id), db.analyses.get(id)]);
    if (!photo?.mediaUri || !analysis || analysis.textCoverage !== undefined || analysis.ocrText !== undefined) continue;
    try {
      const ocr = await detectTextNative({ uri: photo.mediaUri, maxSide: 1600 });
      const text = photoTextFromBlocks(ocr.blocks);
      await db.analyses.update(id, { textCoverage: ocr.textCoverage, ...(text ? { ocrText: text } : {}) });
    } catch { /* o poză care nu se citește nu oprește restul */ }
    await breathe();
  }
}
