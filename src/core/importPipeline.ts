/**
 * core/importPipeline.ts
 * Import: decodare la 2048px -> preview + miniatura + dHash -> analiza ML (worker)
 * -> scor ContextEngine -> persistare IndexedDB -> grupare serii (persistata).
 * Preview-ul de 2048px (standard Lightroom) este cel pe care se judeca claritatea.
 */
import { jankSpan } from './jankLog';
import { decodeHeicToJpegBlob, isHeicDecodingSupported } from './nativeHeicDecoder';
import { db, type AnalysisRecord, type PhotoRecord } from './db';
import { analysisPool, withTimeout } from './workerPool';
import { contextEngine, type Prediction } from './learning/ContextEngine';
import { blurDefect, clippingDefect, exposureDefect } from './qualityJudge';
import { qualityOf } from './clip/clipEngine';
import { peopleInFrame } from './contentNotes';
import { groupPhotosByHash } from './hashComparePool';
import type { HashInput } from '../workers/hashCompare.worker';
import { parseExif } from './exifParser';
import { timed, timedSync, record } from './stageTiming';
import { parseIptc } from './iptcParser';
import { hasManufacturedTag, looksManufactured } from './smartInbox';
import { isRawFile, decodeRawFile, RAW_EXTENSIONS } from './rawDecoder';
import type { FileSystemFileHandleLike } from './filePicker';
import { pickFolderSceneTag } from './sceneTagLabels';
import { detectFacesNative, isNativeFaceDetectionAvailable } from './nativeFaceDetection';
import type { MediaLocation } from './nativeMediaLibrary';
import { hasRealGps } from './gpsCoordinates';
import { deriveThresholds, FIXED_THRESHOLDS, type Thresholds, applyStrictness } from './scoreThresholds';
import { readCullingStrictness } from '../state/cullingStrictness';
import { quickDuplicateScan, type QuickScanResult } from './quickDuplicateScan';
import { hashBatchSuspects } from './importHashBackfill';
import { buildLibraryIndex, partitionAlreadyImported } from './alreadyImported';
import { writeGroupingMotive } from './groupingDiagnostics';
import { contradictsLightDecision, dHashFromRgba, FINE_SIDE, hamming64, thumbMetrics } from './dhash';
import { lightAnalysis } from './lightAnalysis';
import { derivativesOffMain } from './previewOffThread';
import { loadStageOne, saveStageOne } from './stageOneCache';
import { base64ToBlob, fingerprintBatch, fingerprintUri, isStageOneAvailable, type StageOneNativeResult } from './stageOneNative';
import { SERIES_CANDIDATE_HAMMING, isSeriesCandidate, stageOneKey, stageOneTime } from './twoStagePlan';
import { isMoment, MOMENT_MARGIN } from './momentKind';
import { asideOf, decideIsolate, PAPER_DOCUMENT_MIN, paperScoreFromRgba, statusFromScore } from './singletonVerdict';
import { seriesVerdict } from './seriesVerdict';
import { analyzeFaceMeshNative, isNativeFaceMeshAvailable } from './nativeFaceMesh';
import { MESH_BLINK_THRESHOLD, TEST_IDENTITY_EMBEDDINGS } from './faceEngine';
import { enrichAfterFirstResult, cropFaceBitmap } from './backgroundIdentity';
import { labelImageNative, isNativeImageLabelingAvailable } from './nativeImageLabeling';
import { detectObjectsNative, isNativeObjectDetectionAvailable } from './nativeObjectDetection';
import { embedImageNative, isNativeImageEmbedderAvailable } from './nativeImageEmbedder';
import type { RawExifMeta } from './rawDecoder';

/**
 * Un avertisment de import, ca CHEIE + parametri, nu ca propozitie gata scrisa.
 *
 * Pana aici, pipeline-ul returna text romanesc codificat direct — fara
 * diacritice, cu numele exceptiei JavaScript in fata. Un tester cu telefonul in
 * engleza primea "2 din 5 poze nu au putut fi procesate... Motiv:
 * InvalidStateError" in mijlocul unei interfete englezesti. Traducerea se face
 * unde se stie limba (state/store.ts), nu aici: pipeline-ul nu are locale, si
 * n-are de ce sa aiba.
 */
export interface ImportWarning {
  key: string;
  params?: Record<string, string | number>;
}

export interface ImportProgress {
  done: number;
  total: number;
  fileName: string;
  /** 'citire' = se aduc pozele din galerie, INAINTE de import (vezi nativeMediaLibrary.toFiles). */
  phase: 'citire' | 'incarcare' | 'pregatire' | 'analiza' | 'grupare' | 'finalizat';
  /** setat doar pe ultimul apel, daca importul s-a oprit inainte de a termina toate fisierele */
  warning?: ImportWarning;
  /**
   * Pragurile de decizie folosite pentru ACEST lot — raportate o singura data,
   * la inceput, pe acelasi canal ca `warning`. Utilizatorul trebuie sa poata
   * afla de ce s-au propus brusc mai multe sau mai putine poze decat se astepta;
   * fara asta, plasa de siguranta din core/scoreThresholds.ts ar fi o schimbare
   * de comportament complet invizibila.
   */
  thresholds?: Thresholds;
  /**
   * Bilantul in cifre al lotului, raportat o singura data, pe ultimul apel.
   *
   * Exista separat de `warning` pentru ca mesajul e o propozitie pentru om, iar
   * asta e ceva ce se poate pastra si insuma peste mai multe importuri (vezi
   * core/importOutcome.ts). Fara el, singurul loc in care traia numarul de
   * esecuri era un toast de cateva secunde.
   */
  outcome?: ImportOutcomeReport;
  /**
   * Copiile identice gasite INAINTE de analiza, fara sa se decodeze nicio
   * imagine — vezi core/quickDuplicateScan.ts. Raportat de indata ce e gata,
   * ca utilizatorul sa aiba o cifra concreta cat timp analiza abia porneste.
   */
  quickScan?: QuickScanResult;
  /**
   * Ceasurile de perete ale celor două trepte, pe ultimul apel. Nu sunt sume
   * per poză: pozele rulează în paralel.
   */
  scanPhases?: { stage1Ms: number; stage2Ms: number; prepMs?: number; dbMs?: number };
}

/** Numai cifre si motivul deja agregat — fara nume de fisier, fara cai. */
export interface ImportOutcomeReport {
  /** Fisiere intrate efectiv in analiza (dupa filtrarea formatelor nesuportate). */
  total: number;
  imported: number;
  failed: number;
  /** Alese, dar sarite inainte de analiza: video, HEIC, formate nesuportate. */
  skipped: number;
  /** Primele motive de esec, deja agregate. */
  reasons?: string;
}

export interface ImportedPhoto {
  photo: PhotoRecord;
  analysis: AnalysisRecord;
  prediction: Prediction;
}

const PREVIEW_MAX_SIDE = 2048;
const THUMB_SIZE = 512;
/** Placeholder blurat (LQIP) — latura cea mai lunga in pixeli reali; suficient de mic (cateva
    sute de octeti ca data: URI) ca sa fie stocat direct pe PhotoRecord, dar destul de detaliat
    cat sa se recunoasca formele/culorile dominante prin blur, nu doar un gradient generic. */
const LQIP_SIZE = 24;
/** Exportate (nu doar folosite local) — reutilizate de store.ts (rescorePhotos) ca sa clasifice
    exact la fel poze deja existente, re-scorate cu un model ContextEngine actualizat.
    Definitia traieste in core/scoreThresholds.ts, impreuna cu plasa de siguranta
    care le muta cand ar produce un rezultat degenerat (zero poze propuse, sau
    aproape toate). */
export { SELECT_THRESHOLD, REJECT_THRESHOLD } from './scoreThresholds';

/**
 * Un scor ContextEngine mare NU garanteaza ca AI-ul a recunoscut CEVA anume
 * in cadru — scorarea de claritate/expunere/compozitie functioneaza la fel
 * de bine (uneori chiar mai bine, fiind foarte "curate" optic) pe o poza a
 * unui document sau pe un detaliu de acoperis/perete fara niciun subiect
 * real, ca pe o poza buna. Fara nicio fata SI fara niciun obiect COCO
 * detectat (sceneTags), un scor peste prag NU devine 'selected' automat —
 * ramane 'review', ca utilizatorul sa confirme macar o data ca era
 * intentionat (bug real raportat: poze cu documente/texturi aprobate automat
 * alaturi de poze bune, fara nicio distinctie).
 */
/**
 * TEXT_DOMINANT_THRESHOLD: prag euristic (nu calibrat pe un set mare de date) —
 * peste aceasta fractiune din cadru acoperita de text (OCR nativ Android, vezi
 * core/nativeAnalysis.ts), cadrul e tratat ca document/captura de ecran
 * indiferent de fete/sceneTags — un document poate primi din intamplare o
 * eticheta COCO/scena (ex. "carte", "laptop") fara sa fie un subiect
 * fotografic real. Absent pe web/PWA (fara OCR acolo) — conditia devine
 * mereu falsa, deci fara efect.
 *
 * Exportat: core/documentShield.ts reutilizeaza acelasi prag pentru
 * "poza asta pare document/document sensibil" (UI de protectie, plan
 * modernizare) — un singur numar de calibrat, nu doua praguri care ar
 * putea diverge silentios.
 */
export const TEXT_DOMINANT_THRESHOLD = 0.15;
/** Cu cât sub pragul de păstrare se păstrează singură o poză reușită cu oameni (fără defect). */
export const GOOD_PEOPLE_MARGIN = 12;

/** Câte îmbogățiri de după primul rezultat (ochi, persoane, animale) rulează deodată. */
const POST_CONCURRENCY = 4;

/** Câte poze dintr-un lot se pregătesc și se analizează deodată. */
const IMPORT_LANES = 4;

/** Limitator simplu: cel mult `n` funcții rulează deodată, celelalte așteaptă la rând. */
function createLanes(n: number) {
  let active = 0;
  const queue: Array<() => void> = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    while (active >= n) await new Promise<void>(resolve => queue.push(resolve));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      queue.shift()?.();
    }
  };
}

/**
 * Exportat pentru core/reviewClusters.ts: rezumatul cozii de verificat trebuie
 * sa numere EXACT pozele pe care aceasta functie le-a oprit, nu poze care
 * seamana cu ele. O a doua definitie a aceleiasi conditii ar fi doua pareri in
 * aceeasi aplicatie — acelasi motiv pentru care DEFECT_SHARPNESS se importa
 * acolo, nu se copiaza.
 */
export function hasNoRecognizableSubject(analysis: Pick<AnalysisRecord, 'faceCount' | 'sceneTags' | 'textCoverage'>): boolean {
  if (analysis.textCoverage !== undefined && analysis.textCoverage >= TEXT_DOMINANT_THRESHOLD) return true;
  // pickFolderSceneTag() ignora etichetele abstracte/non-subiect (ex. "Text",
  // "Photography", "Pattern" — vezi NON_FOLDER_SCENE_TAGS in sceneTagLabels.ts);
  // pe native (ML Kit, ~400 etichete Open Images) o poza fara fete poate primi
  // DOAR astfel de etichete abstracte si totusi trece testul `.length > 0` de
  // mai devreme — nu inseamna ca AI-ul a recunoscut un subiect fizic real.
  return analysis.faceCount === 0 && !pickFolderSceneTag(analysis.sceneTags);
}

/**
 * Bug real raportat de utilizator, cu exemplu concret: o poza cu o mana +
 * floare in prim-plan (nete, aproape de camera) si copilul din spate vizibil
 * neclar a fost aprobata automat — sharpness-ul GLOBAL (dominat de obiectul
 * ascutit din prim-plan) poate ramane mare chiar cand `subjectInFocus`
 * (comparatia REGIUNII subiectului fata de fundal, vezi scoreFocusAndBokeh in
 * faceAnalysis.worker.ts) a detectat corect ca subiectul insusi e neclar.
 * ContextEngine trateaza asta doar ca o GREUTATE invatata (poate fi
 * "acoperita" de alti factori buni), nu ca o regula stricta — exact ca
 * hasNoRecognizableSubject mai sus, un `subjectInFocus === false` confirmat
 * blocheaza auto-selectarea indiferent de scor, forteaza 'review'.
 * `!== true`, NU `!== false`: absent (nemasurabil) ramane neutru, nu
 * penalizat — acelasi principiu ca restul campurilor optionale din AnalysisRecord.
 */
function subjectConfirmedOutOfFocus(analysis: Pick<AnalysisRecord, 'subjectInFocus'>): boolean {
  return analysis.subjectInFocus === false;
}

/**
 * Singurul lucru din cadru e un obiect fabricat.
 *
 * Bug raportat cu captura, a doua oara: intr-o biblioteca cu un copil, cadrele
 * aprobate automat cu bifa verde erau un panou de pluta plin de bonuri (98), o
 * mana tinand cutia unui spray (82) si de doua ori coltul unei camere cu
 * televizorul (93, 95) — in timp ce o poza cu fetita primea 36. Nimic din
 * asta nu e o greseala de MASURARE: o coala plata, bine luminata, CHIAR e
 * clara si CHIAR e bine expusa. Scorul raspunde la "cat de bine e facut
 * cadrul", si raspunde corect.
 *
 * Greseala e ca raspunsul ala singur avea voie sa dea bifa. `hasNoRecognizableSubject`
 * pazea deja poarta, dar prin `pickFolderSceneTag`, care e o lista de nume
 * BUNE DE FOLDER, nu un test de subiect fotografic: "cutie", "televizor",
 * "hartie" trec, fiindca ar fi nume de folder rezonabile.
 *
 * Aici se pune intrebarea corecta: daca nu e nimeni in cadru SI etichetele
 * descriu in majoritate un lucru fabricat, poza nu se aproba singura. NU se
 * respinge — merge in 'review', adica exact unde utilizatorul cerea sa fie
 * pusa intrebarea. Un bon fotografiat poate fi lucrul cel mai important din
 * luna aia; doar nu poate fi asta HOTARAT de un scor de claritate.
 *
 * Peisajele, animalele, mancarea, arhitectura nu sunt atinse: niciuna nu are
 * etichete de lucru fabricat in majoritate.
 */
function onlyManufacturedSubject(analysis: Pick<AnalysisRecord, 'faceCount' | 'sceneTags' | 'textCoverage'>): boolean {
  if (analysis.faceCount !== 0) return false;
  if (looksManufactured(analysis.sceneTags)) return true;
  // Un ambalaj cu scris, fără oameni (cutia de pastile, ciocolata — raportat cu video: „poza cu
  // pastile nu avea de ce să fie aprobată”): nu se păstrează singur, rămâne de văzut.
  return hasManufacturedTag(analysis.sceneTags) && (analysis.textCoverage ?? 0) >= 0.02;
}


/**
 * Pragurile sub care o poza chiar are ceva in neregula. Aceleasi valori pe care
 * le foloseste deja aiExplanationGenerator ca sa SPUNA ce e in neregula — un
 * singur adevar: daca explicatia nu gaseste niciun defect de numit, decizia
 * automata n-are voie sa se poarte ca si cum ar fi gasit unul.
 */
/**
 * EXPORTATE ca interfata sa poata colora barele de metrici EXACT la pragul la
 * care motorul chiar numara un defect (vezi ui/MetricBar.tsx).
 *
 * De ce conteaza ca sunt aceleasi valori, si nu unele alese separat pentru
 * culoare: o bara rosie la 50 si un motor care considera defect abia sub 45 ar
 * fi doua opinii diferite in acelasi ecran, iar utilizatorul n-ar avea cum sa
 * afle care e cea care conteaza. Asa, culoarea nu e o parere despre poza — e
 * exact afirmatia "asta a contat la scor".
 */
// Claritatea, expunerea si zonele arse se judeca intr-un singur loc, pentru
// toata aplicatia — vezi core/qualityJudge.ts (intunericul nu e neclaritate,
// fundalul topit nu e neclaritate, noaptea nu e subexpunere).
export { DEFECT_SHARPNESS } from './qualityJudge';
/** Sub atatea fete cu ochii deschisi, poza de grup chiar are o problema. */
export const DEFECT_EYES_OPEN_RATIO = 0.8;

/**
 * Are poza un defect REAL, care se poate numi?
 *
 * Bug real raportat de utilizator, cu capturi de pe telefon: 13 poze respinse
 * din 19, toate ale aceluiasi copil, toate clare si bine expuse, cu scoruri de
 * 0, 1, 4 si 6. Cauza de fond era normalizarea (vezi MIN_FEATURE_VARIANCE in
 * ContextEngine), dar mai era ceva, la fel de important: "respins" se decidea
 * EXCLUSIV dupa scor, iar scorul spune cat de sus sta poza fata de restul
 * bibliotecii, nu daca are ceva in neregula. Pe un lot omogen, cineva trebuie
 * sa fie ultimul — si acel ultim ajungea la cos fara sa aiba nimic.
 *
 * De aici incolo, respingerea automata cere DOUA lucruri deodata: scor mic SI
 * un defect care se poate numi. Fara defect, poza merge la 'review' — adica
 * exact acolo unde omul se uita oricum, si o poate respinge cu o apasare.
 * Nu forteaza pastrarea nimanui si nu umfla niciun scor.
 */
export function hasNamedDefect(
  a: Pick<AnalysisRecord, 'faceCount' | 'sharpness' | 'exposure' | 'highlightClipping' | 'shadowClipping'
    | 'allEyesOpen' | 'groupEyesOpenRatio' | 'subjectInFocus'>
    & Partial<Pick<AnalysisRecord, 'peakSharpness' | 'motionRatio' | 'brightLevel'>>
): boolean {
  // Claritatea se judeca altfel cand exista un om in cadru decat pe un peisaj,
  // raportata la lumina si cu fundalul topit socotit clar — vezi core/qualityJudge.ts.
  if (blurDefect(a)) return true;
  if (exposureDefect(a)) return true;
  if (clippingDefect(a)) return true;
  if (a.subjectInFocus === false) return true;
  if (a.faceCount > 0) {
    const eyesOpen = a.groupEyesOpenRatio ?? (a.allEyesOpen ? 1 : 0);
    if (eyesOpen < DEFECT_EYES_OPEN_RATIO) return true;
  }
  return false;
}

/**
 * Reutilizat de store.ts (rescorePhotos) ca sa clasifice exact la fel poze deja
 * existente, re-scorate cu un model ContextEngine actualizat.
 *
 * `thresholds` implicit = valorile fixe, deci orice apelant care nu stie de
 * adaptare se comporta exact ca inainte. Vezi core/scoreThresholds.ts pentru
 * cand si cat de mult se pot misca.
 */
const PET_TAG = /^(cat|kitten|dog|puppy|pet|animal|bird|horse|rabbit|hamster)$/i;

/** Sub atât, CLIP vede și el poza „mișcată” (măsurat pe COCO: prinde 84–96% din cele mișcate). */
export const CLIP_SHARP_CONFIRM = 0.4;
/** Sub atât, CLIP vede și el poza „întunecată”. */
export const CLIP_DARK_CONFIRM = 0.5;

/**
 * Al doilea judecător înainte de o respingere singură: când singurul cusur e „mișcată” sau
 * „întunecată”, CLIP (care rulează oricum pe fiecare poză) trebuie să-l vadă și el. Măsurat pe
 * 400 de poze COCO stricate controlat (scripts/quality-eval/clipiqa.py): pozele bune marcate greșit
 * scad de la 8% la 4%, portretele pe fundal topit de la 14% la 9%; pozele negre rămân prinse 100%.
 * Ce scapă ajunge „de decis”, nu păstrat. Fără vector CLIP (poze vechi), judecata rămâne ca înainte.
 */
export function defectConfirmed(a: Parameters<typeof hasNamedDefect>[0] & { clipEmbedding?: number[] }): boolean {
  if (!hasNamedDefect(a)) return false;
  const e = a.clipEmbedding;
  if (!e || e.length !== 512) return true;
  const blur = blurDefect(a), dark = exposureDefect(a) === 'dark';
  if (!blur && !dark) return true;
  const parts = qualityOf(e).parts;
  return (blur && (parts.sharp ?? 0) < CLIP_SHARP_CONFIRM) || (dark && (parts.exposure ?? 0) < CLIP_DARK_CONFIRM);
}

export function decidePhotoStatus(
  score: number,
  analysis: Pick<AnalysisRecord, 'faceCount' | 'knownFaceCount' | 'sceneTags' | 'textCoverage' | 'subjectInFocus'
    | 'sharpness' | 'exposure' | 'highlightClipping' | 'shadowClipping' | 'allEyesOpen' | 'groupEyesOpenRatio'>
    & Partial<Pick<AnalysisRecord, 'peakSharpness' | 'motionRatio' | 'brightLevel' | 'clipEmbedding'>>,
  thresholds: Thresholds = FIXED_THRESHOLDS
): PhotoRecord['status'] {
  const moment = isMoment(analysis as Parameters<typeof isMoment>[0]);
  // Plasa de siguranță (core/trustGuard.ts): o poză cu oameni sau animale nu e scoasă niciodată
  // singură doar după scor sau după un cusur; cel mult „de decis”. Dublurile lor le scoate regula
  // seriilor, și atunci doar dacă cea păstrată îi are pe aceiași oameni.
  // Fără oameni și fără animale: o captură cu un joc, o imagine promoțională, un desen fotografiat
  // nu sunt amintiri (raportat: 250 de poze „de ales”, printre ele capturi „TOTAL CÂȘTIG”) →
  // „Nu păstrez”. Un peisaj sau o mâncare cu scor mic, dar fără cusur, rămâne „de decis”.
  // Oameni fără față detectată (glugă, fular, din spate): CLIP îi vede; fără CLIP încă, un cusur
  // singur nu ajunge ca să scoată poza (o vezi „de decis”). Capturile și pozele fără subiect pleacă oricum.
  // Și etichetele de scenă („child”, „person”): pe treapta fără CLIP încă, ele sunt singurul semn
  // că e cineva în poză (din spate, departe). Găsit la verificare: un copil din spate, etichetat
  // „child” dar fără vector CLIP, putea pleca la „Nu păstrez” ca o poză fără subiect.
  const e = analysis.clipEmbedding;
  const peopleSeen = peopleInFrame(analysis);
  if (analysis.faceCount === 0 && !peopleSeen && !(analysis.sceneTags ?? []).some(t => PET_TAG.test(t))) {
    const junk = hasNoRecognizableSubject(analysis) || onlyManufacturedSubject(analysis);
    if (score <= thresholds.reject && (junk || (!!e && defectConfirmed(analysis))) && !moment) return 'rejected';
    if (score < thresholds.select && junk) return 'rejected';
    // Fără nimeni în poză și cu nota în jumătatea de jos (strada cu mașini, o clădire, un colț
    // oarecare): „Nu păstrez”, nu „de decis” — raportat: „poze nesemnificative păstrate”, „nu a
    // avut curaj să respingă nimic”. Nu se șterge nimic; peisajele frumoase au nota mai mare.
    if (score < (thresholds.select + thresholds.reject) / 2 && !moment) return 'rejected';
  }
  // Momentele (tortul, joaca, râsul): păstrate cu o marjă mai largă, cât poza nu e chiar ratată.
  if (
    moment
    && thresholds.select <= FIXED_THRESHOLDS.select
    && score >= thresholds.select - MOMENT_MARGIN
    && analysis.allEyesOpen !== false
    && !subjectConfirmedOutOfFocus(analysis)
    && !hasNoRecognizableSubject(analysis)
  ) return 'selected';
  // O copie a ta păstrează o poză reușită cu oameni chiar dacă nu e „de expoziție”: fețe clare,
  // ochii deschiși, fără defect numit și un scor decent. Duplicatele le taie regula seriilor
  // (rămâne cel mai bun cadru). Raportat: 40 de poze bune cu copilul respinse, 7 păstrate.
  if (
    analysis.faceCount > 0
    // „Strict” (prag de păstrare peste cel implicit) înseamnă mai puține poze: fără excepție.
    && thresholds.select <= FIXED_THRESHOLDS.select
    && score >= thresholds.select - GOOD_PEOPLE_MARGIN
    && analysis.allEyesOpen !== false
    && !hasNamedDefect(analysis)
    && !subjectConfirmedOutOfFocus(analysis)
    && !hasNoRecognizableSubject(analysis)
    && !onlyManufacturedSubject(analysis)
  ) return 'selected';
  if (
    score >= thresholds.select
    && !hasNoRecognizableSubject(analysis)
    && !onlyManufacturedSubject(analysis)
    && !subjectConfirmedOutOfFocus(analysis)
  ) return 'selected';
  return 'review';
}

/**
 * Scorurile AI ale intregii biblioteci, sortate crescator — citite direct din
 * indexul Dexie pe `aiScore`, deci fara sa incarce inregistrarile de analiza in
 * memorie si fara sa sorteze nimic in JS.
 */
/**
 * Animalele cu nume, ținute minte între importuri. Înainte se citea TOATĂ baza
 * de analize (cu amprentele, zeci de MB) la fiecare import — la citirea
 * galeriei pe pachete, asta se repeta la fiecare 24–48 de poze și încetinea
 * tot mai tare pe măsură ce biblioteca creștea (raportat: ~9 poze pe minut).
 * Se recitește doar după ce omul numește un animal (invalidateNamedPets).
 */
let namedPetsCache: { name: string; embedding: number[] }[] | null = null;
export function invalidateNamedPets(): void { namedPetsCache = null; }
async function readNamedPets(): Promise<{ name: string; embedding: number[] }[]> {
  if (namedPetsCache) return namedPetsCache;
  try {
    const list: { name: string; embedding: number[] }[] = [];
    await db.analyses.each(a => { if (a.petName && a.petEmbedding?.length) list.push({ name: a.petName, embedding: a.petEmbedding }); });
    namedPetsCache = list;
  } catch { return []; }
  return namedPetsCache;
}

export async function readLibraryScores(): Promise<number[]> {
  return (await db.analyses.orderBy('aiScore').keys()) as number[];
}
/** EXIF sta mereu aproape de inceputul fisierului (segment APP1, imediat dupa
    SOI) — citim doar un prefix, nu tot fisierul, ca sa nu incarcam inutil in
    memorie poze mari doar pentru cativa octeti de metadate. */
const EXIF_SNIFF_BYTES = 131072;

/**
 * Fisierele originale raman disponibile doar in memorie, pentru sesiunea
 * curenta de import — nu sunt persistate in IndexedDB (ar dubla spatiul
 * ocupat de 1000+ poze originale, unele RAW de zeci de MB). Un File e un
 * handle lazy catre disc, nu bytes incarcati in RAM, deci pastrarea
 * referintei e ieftina; abia exportOriginalFiles() ii citeste continutul.
 * La reload de pagina se pierde — pozele reincarcate din DB nu mai pot fi
 * exportate in format original decat prin reimport.
 */
export const originalFiles = new Map<string, File>();

/**
 * Cand importul a folosit File System Access API (filePicker.ts), pastram si
 * handle-ul alaturi de File — spre deosebire de `originalFiles`, acesta
 * SUPRAVIETUIESTE unui reload (persistat in db.fileHandles la selectie, vezi
 * syncOriginal in state/store.ts), fara sa dubleze bytes-ii originalului in
 * IndexedDB. Absent pentru importuri prin <input type="file"> (fallback).
 */
export const originalHandles = new Map<string, FileSystemFileHandleLike>();

const DECODE_TIMEOUT_MS = 30000;

async function decode(file: File, mediaUri?: string): Promise<ImageBitmap> {
  let bitmap: ImageBitmap;
  // `late => late.close()`: un timeout nu anuleaza decodarea de dedesubt, doar
  // inceteaza s-o astepte — fara acest carlig, bitmap-ul care soseste tarziu
  // (pana la ~16 MB la 2048px) nu mai era inchis de nimeni, niciodata. Vezi
  // comentariul lung de la withTimeout in core/workerPool.ts.
  const closeLate = (late: ImageBitmap) => late.close();
  try {
    bitmap = await withTimeout(
      createImageBitmap(file, { resizeWidth: PREVIEW_MAX_SIDE, resizeQuality: 'high' } as ImageBitmapOptions),
      DECODE_TIMEOUT_MS,
      'Decodarea a durat prea mult.',
      closeLate
    );
  } catch {
    try {
      bitmap = await withTimeout(createImageBitmap(file), DECODE_TIMEOUT_MS, 'Decodarea a durat prea mult.', closeLate);
    } catch (err) {
      // Ultima incercare, si singura care mai poate reusi: HEIC/HEIF.
      //
      // Chromium din WebView nu decodeaza HEIC in <canvas>, iar HEIC e formatul
      // implicit pe iPhone si pe multe telefoane Android moderne — inclusiv cand
      // telefonul salveaza HEIC dar eticheteaza fisierul .jpg cu MIME
      // "image/jpeg" (vezi sniffRealFormat mai jos), caz in care nici filtrul de
      // format nu-l putea opri. Rezultatul, pana acum: poza lipsa din import si
      // un motiv tehnic pe care nu-l poate folosi nimeni.
      //
      // Telefonul stie insa formatul: BitmapFactory decodeaza HEIF de la Android
      // 9 in sus, pe codecul hardware. Cerem NUMAI dupa ce decodarea normala a
      // esuat deja si numai daca fisierul chiar e HEIC — deci pe importurile
      // obisnuite drumul asta nu se atinge niciodata.
      if ((await sniffRealFormat(file)) !== 'HEIC/HEIF' || !(await isHeicDecodingSupported())) throw err;
      const jpeg = await decodeHeicToJpegBlob(file, mediaUri);
      bitmap = await withTimeout(createImageBitmap(jpeg), DECODE_TIMEOUT_MS, 'Decodarea a durat prea mult.', closeLate);
    }
  }
  return capToPreviewSize(bitmap);
}

/**
 * createImageBitmap cu un singur `resizeWidth` limiteaza doar LATIMEA, nu latura cea mai
 * lunga (contrar comentariului din header al fisierului) — la poze portret (foarte comune:
 * poze de telefon, cadre 9:16) inaltimea rezultata poate depasi cu mult PREVIEW_MAX_SIDE.
 * Fallback-ul de mai sus (decodare fara nicio limita, cand resize-ul esueaza) poate produce
 * un bitmap la rezolutie nativa complet nemarginita (risc real de OOM in WebView Android pe
 * poze de 48-108MP). Bug real gasit de auditul QA — recadram aici pe AMBELE axe, o singura
 * data, indiferent de calea care a produs bitmap-ul, ca sa garantam invariantul "preview <=
 * 2048px pe latura cea mai lunga" asumat in tot restul aplicatiei (buget de stocare,
 * scorarea claritatii).
 */
/** 480 px, doar pentru embeddingul de identitate din fundal. Nu e treapta 1. */
async function decodeIdentityBitmap(file: File): Promise<ImageBitmap> {
  const bitmap = await createImageBitmap(file, { resizeWidth: 480, resizeQuality: 'low' } as ImageBitmapOptions);
  const longest = Math.max(bitmap.width, bitmap.height);
  if (longest <= 480) return bitmap;
  const scale = 480 / longest;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return createImageBitmap(canvas);
}

async function capToPreviewSize(bitmap: ImageBitmap): Promise<ImageBitmap> {
  const longest = Math.max(bitmap.width, bitmap.height);
  if (longest <= PREVIEW_MAX_SIDE) return bitmap;
  const scale = PREVIEW_MAX_SIDE / longest;
  // Micșorarea o face browserul, în afara firului principal (auditul: desenul pe
  // canvas de aici bloca ecranul la import). Canvasul rămâne doar ca rezervă.
  try {
    const resized = await createImageBitmap(bitmap, {
      resizeWidth: Math.max(1, Math.round(bitmap.width * scale)),
      resizeHeight: Math.max(1, Math.round(bitmap.height * scale)),
      resizeQuality: 'medium'
    } as ImageBitmapOptions);
    bitmap.close();
    return resized;
  } catch { /* browser fără redimensionare: canvasul de mai jos */ }
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bitmap.width * scale));
  c.height = Math.max(1, Math.round(bitmap.height * scale));
  c.getContext('2d')!.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  return createImageBitmap(c);
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', quality)
  );
}

/**
 * Latura pozei trimise pre-scanarii. Mult sub PREVIEW_MAX_SIDE — scop DOAR sa
 * decidem ordinea de procesare, nu sa mai extragem vreun semnal fin.
 *
 * A fost 320, si la 320 pasul asta nu-si facea treaba. Documentatia ML Kit cere
 * imagini de cel putin 480x360 pentru detectia de fete, si spune ca o fata are
 * nevoie de vreo 100x100 px ca sa fie gasita de incredere. La 320 px latura
 * lunga, INTREAGA imagine era sub minimul documentat, iar 100 px insemna o fata
 * cat o treime din cadru — adica se gaseau doar prim-planurile. Un grup, un
 * copil la cativa metri, orice portret de mediu: ratate. Deci pasul costa timp
 * pe fiecare poza din lot si intorcea "nu e nimeni" tocmai pentru pozele pe
 * care utilizatorul ceruse sa le vada primele.
 *
 * La 640, aceiasi 100 px inseamna o fata cat ~16% din cadru: intra portretele
 * si grupurile obisnuite. Pixelii in plus se platesc din ce s-a taiat in
 * acelasi timp — pre-scanarea foloseste acum detectorul RAPID, fara clasificare
 * si fara contururi (vezi `fast` in core/nativeFaceDetection.ts), fiindca din
 * tot ce intorcea citea oricum un singur lucru: daca lista de fete e goala sau
 * nu. Zambetul si ochii deschisi se calculau pe fiecare fata din lot si se
 * aruncau.
 *
 * Un fals negativ ramane inofensiv prin constructie: poza doar nu e
 * prioritizata, si e oricum re-analizata complet, la rezolutie mare, mai
 * tarziu.
 */
const FACE_PRESCAN_SIZE = 640;
/**
 * Cate poze de la inceputul lotului trec prin pre-scanare — vezi
 * prioritizeFacesFirst pentru de ce nu tot lotul.
 *
 * 150 -> 50. Plafonul de 150 a fost pus ca sa opreasca cele ~2 minute de
 * pre-scanare completa pe un lot de 437 de poze, si a fost ales fara nicio
 * masuratoare a folosului. Folosul insa se epuizeaza mult mai devreme decat
 * costul: rostul ordonarii e sa ai poze cu OAMENI de triat imediat ce se
 * termina primele analize, iar coada de triaj nu apuca sa consume nici pe
 * departe 50 de poze in timpul ala. Restul de 100 de pre-scanari erau munca
 * facuta pentru o ordine pe care nimeni n-o vede.
 *
 * Nu schimba NICIUN scor si niciun verdict: pre-scanarea decide exclusiv
 * ordinea in care pozele intra la coada. O poza cu fete aflata pe locul 120
 * ramane, ca inainte de plafon, acolo unde a pus-o utilizatorul.
 */
const FACE_PRESCAN_MAX = 50;
const FACE_PRESCAN_TIMEOUT_MS = 8000;
/** Independent de analysisPool.size — pasul e usor (un decode mic + un apel ML Kit), poate rula cu mai mult paralelism decat analiza completa. */
const FACE_PRESCAN_CONCURRENCY = 4;
/** Sub acest numar de poze, reordonarea n-are niciun beneficiu vizibil (biblioteca mica = oricum gata rapid) — doar cost adaugat degeaba. */
const FACE_PRESCAN_MIN_BATCH = 4;

/**
 * Cerinta directa a utilizatorului: la un import mare, pozele cu OAMENI (cel
 * mai adesea subiectul important intr-o sedinta foto) sa fie gata de triat
 * primele, restul continuand analiza completa in fundal — asa poti incepe
 * culling-ul imediat, nu abia dupa ce se termina tot lotul.
 *
 * DOAR pe Android (native, ML Kit) — pe web/PWA, Human.js NU separa ieftin
 * detectia de fete de restul analizei (compozitie/claritate/etc. vin din
 * ACELASI apel human.detect()), deci o pre-scanare acolo ar insemna sa rulam
 * analiza de doua ori pe fiecare poza, incetinind importul global, exact
 * opusul scopului — web/PWA ramane neschimbat, ordinea ramane cea din urma
 * (cum a ales-o utilizatorul in selector).
 *
 * Decodare MICA (vezi FACE_PRESCAN_SIZE, calitate redusa) + un singur apel ML
 * Kit per poza, in modul RAPID —
 * mult mai ieftin decat decodarea completa (2048px) + restul pipeline-ului
 * din processOne, care oricum va re-detecta fetele la rezolutie completa
 * (necesar pentru cutii precise de compozitie/focus) — cateva zeci de ms in
 * plus per poza, acceptabil pentru beneficiul de a vedea pozele cu oameni
 * primele. Partitie STABILA (nu un sort complet): fetele intai, in ordinea
 * originala intre ele, apoi restul, tot in ordinea originala — nu amestecam
 * inutil ordinea din care utilizatorul a ales fisierele.
 *
 * Orice esec per-poza (decodare, plugin indisponibil temporar) o lasa pur si
 * simplu in grupul neprioritizat — o pre-scanare esuata NU trebuie sa
 * blocheze sau sa strice importul real, care oricum reincearca detectia la
 * rezolutie completa mai tarziu.
 */
/** Calea de pre-scanare fara URI de galerie (selector de fisiere): decodare mica in JS, apoi acelasi detector nativ. */
async function prescanViaCanvas(file: File) {
  const bitmap = await createImageBitmap(file, { resizeWidth: FACE_PRESCAN_SIZE, resizeQuality: 'low' } as ImageBitmapOptions);
  const c = document.createElement('canvas');
  c.width = bitmap.width;
  c.height = bitmap.height;
  c.getContext('2d')!.drawImage(bitmap, 0, 0);
  bitmap.close();
  return detectFacesNative({ blob: await canvasToJpeg(c, 0.7) }, { fast: true });
}

/** Exportata doar pentru testabilitate directa (prioritizeFacesFirst.test.ts) — la fel ca toHashInput/decidePhotoStatus mai sus. */
export async function prioritizeFacesFirst<T extends { file: File; mediaUri?: string }>(
  images: T[],
  onScanned?: (done: number, total: number) => void
): Promise<T[]> {
  if (!isNativeFaceDetectionAvailable() || images.length < FACE_PRESCAN_MIN_BATCH) return images;

  // Pre-scanam doar INCEPUTUL lotului. Costul e liniar (un apel de detectie per
  // poza), dar folosul nu e: rostul ordonarii e sa ai poze cu oameni de triat
  // IMEDIAT, iar asta se decide in primele cateva zeci, nu in a 400-a. Pe un
  // lot de 437 de poze, pre-scanarea completa lua ~2 minute inainte ca analiza
  // sa inceapa macar — raportat de utilizator, si pe deasupra sub eticheta
  // gresita "Se incarca modelele AI". Restul lotului isi pastreaza ordinea.
  const scanCount = Math.min(images.length, FACE_PRESCAN_MAX);
  const hasFace = new Array<boolean>(images.length).fill(false);
  let scanned = 0;
  let index = 0;
  await Promise.all(
    Array.from({ length: FACE_PRESCAN_CONCURRENCY }, async () => {
      while (true) {
        const i = index++;
        if (i >= scanCount) break;
        const { file, mediaUri } = images[i];
        // RAW-urile nu se decodeaza cu createImageBitmap (necesita decodeRawFile,
        // mult mai costisitor) — le lasam neprioritizate, nu merita costul complet
        // al unui decoder RAW doar ca sa decidem ordinea.
        //
        // Bug real gasit de auditul QA: `continue` sarea si peste onScanned(),
        // nu doar peste detectie — deci pentru un lot care contine si RAW-uri,
        // ultimul progres raportat era mereu SUB total (ex. "3/6" pentru 6
        // fisiere din care 3 CR2/NEF/ARW), iar bara fazei "pregatire" ramanea
        // inghetata la ~50% pana cand faza urmatoare o inlocuia. Fisierul CHIAR
        // a trecut prin pre-scanare (decizia fiind "il lasam neprioritizat"),
        // deci trebuie sa se numere ca atare.
        if (RAW_EXTENSIONS.test(file.name)) { onScanned?.(++scanned, scanCount); continue; }
        try {
          // Cu URI de galerie, pre-scanarea nu mai decodeaza nimic in JS: partea
          // nativa citeste direct din MediaStore, subesantionat la dimensiunea
          // ceruta. Inainte, doar ca sa decida ORDINEA, fiecare poza trecea
          // printr-o decodare JPEG completa in JS (rezultat mic, dar decodarea
          // in sine e integrala), plus o recodare si un base64.
          const result = await withTimeout(
            mediaUri
              ? detectFacesNative({ uri: mediaUri, maxSide: FACE_PRESCAN_SIZE }, { fast: true })
              : prescanViaCanvas(file),
            FACE_PRESCAN_TIMEOUT_MS,
            'Pre-scanare fete: decodare prea lenta.'
          );
          hasFace[i] = result.faces.length > 0;
        } catch {
          // esec per-poza (decodare/plugin) -> ramane in grupul neprioritizat, nu blocam pre-scanarea pentru atat
        }
        onScanned?.(++scanned, scanCount);
      }
    })
  );

  const withFace: T[] = [];
  const withoutFace: T[] = [];
  images.forEach((img, i) => (hasFace[i] ? withFace : withoutFace).push(img));
  return [...withFace, ...withoutFace];
}

function makeDerivatives(bitmap: ImageBitmap): {
  preview: Promise<Blob>; thumb: Promise<Blob>; lqip: string; dHash: string; w: number; h: number;
  sharpness: number; exposure: number; fineSharpness: number;
} {
  // Preview la rezolutia decodata (max 2048) — pe acesta se evalueaza claritatea
  const pc = document.createElement('canvas');
  pc.width = bitmap.width; pc.height = bitmap.height;
  pc.getContext('2d')!.drawImage(bitmap, 0, 0);
  const preview = canvasToJpeg(pc, 0.88);

  // Miniatura pentru grila
  const scale = Math.min(1, THUMB_SIZE / Math.max(bitmap.width, bitmap.height));
  const tc = document.createElement('canvas');
  tc.width = Math.max(1, Math.round(bitmap.width * scale));
  tc.height = Math.max(1, Math.round(bitmap.height * scale));
  tc.getContext('2d')!.drawImage(bitmap, 0, 0, tc.width, tc.height);
  const thumb = canvasToJpeg(tc, 0.82);

  // LQIP: cateva zeci de pixeli, suficient pentru un blur placeholder — generat
  // sincron (toDataURL, nu toBlob) ca sa fie disponibil imediat, fara alt await.
  const lqScale = Math.min(1, LQIP_SIZE / Math.max(bitmap.width, bitmap.height));
  const lc = document.createElement('canvas');
  lc.width = Math.max(1, Math.round(bitmap.width * lqScale));
  lc.height = Math.max(1, Math.round(bitmap.height * lqScale));
  lc.getContext('2d')!.drawImage(bitmap, 0, 0, lc.width, lc.height);
  const lqip = lc.toDataURL('image/jpeg', 0.5);

  // dHash 9x8 pentru serii/duplicate — aceeași formulă ca pe telefon (StageOnePlugin).
  const hc = document.createElement('canvas');
  hc.width = 9; hc.height = 8;
  const hctx = hc.getContext('2d', { willReadFrequently: true })!;
  hctx.drawImage(bitmap, 0, 0, 9, 8);
  const d = hctx.getImageData(0, 0, 9, 8).data;
  const hash = dHashFromRgba(d, 9);
  const { sharpness, exposure } = thumbMetrics(d, 9);
  const fineCanvas = document.createElement('canvas');
  fineCanvas.width = FINE_SIDE;
  fineCanvas.height = FINE_SIDE;
  const fineCtx = fineCanvas.getContext('2d', { willReadFrequently: true })!;
  fineCtx.drawImage(bitmap, 0, 0, FINE_SIDE, FINE_SIDE);
  const fine = fineCtx.getImageData(0, 0, FINE_SIDE, FINE_SIDE).data;
  const fineSharpness = thumbMetrics(fine, FINE_SIDE).sharpness;

  return { preview, thumb, lqip, dHash: hash, w: bitmap.width, h: bitmap.height, sharpness, exposure, fineSharpness };
}

interface StageOneReady {
  id: string;
  dHash: string;
  w: number;
  h: number;
  lqip: string;
  previewBlob: Blob;
  thumbBlob: Blob;
  sharpness: number;
  exposure: number;
  fineSharpness?: number;
  paperScore?: number;
  bitmap?: ImageBitmap;
  rawMeta?: RawExifMeta;
}

/** Ca mai jos, dar micșorarea la 48 px o face browserul în afara firului principal. */
async function paperScoreOffMain(bitmap: ImageBitmap): Promise<number> {
  try {
    const tiny = await createImageBitmap(bitmap, { resizeWidth: 48, resizeHeight: 48, resizeQuality: 'low' } as ImageBitmapOptions);
    const s = paperScoreFromBitmap(tiny);
    tiny.close();
    return s;
  } catch {
    return paperScoreFromBitmap(bitmap);
  }
}

function paperScoreFromBitmap(bitmap: ImageBitmap): number {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 48;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 0;
    ctx.drawImage(bitmap, 0, 0, 48, 48);
    return paperScoreFromRgba(ctx.getImageData(0, 0, 48, 48).data, 48);
  } catch {
    return 0;
  }
}

const STREAM_BATCH = 8;

const PERSIST_BATCH = 8;

interface PersistJob {
  photo: PhotoRecord;
  thumb: Blob;
  preview: Blob;
  analysis: AnalysisRecord;
  handle?: FileSystemFileHandleLike;
  file: File;
  resolve: () => void;
  reject: (err: unknown) => void;
}

let persistJobs: PersistJob[] = [];
let persistChain: Promise<void> = Promise.resolve();

async function writePersistJobs(jobs: PersistJob[]): Promise<void> {
  if (!jobs.length) return;
  try {
    await timed('persist', () => db.transaction('rw', [db.photos, db.thumbnails, db.previews, db.analyses, db.fileHandles, db.originals], async () => {
      await Promise.all(jobs.flatMap(job => [
        db.photos.put(job.photo),
        db.thumbnails.put({ photoId: job.photo.id, blob: job.thumb }),
        db.previews.put({ photoId: job.photo.id, blob: job.preview }),
        db.analyses.put(job.analysis),
        // Pozele din galeria telefonului nu se mai copiază în IndexedDB: originalul e deja
        // în MediaStore (exportul îl citește de acolo). Copia de 3–8 MB pe poză umplea
        // memoria și baza de date în timpul citirii (auditul de performanță).
        ...(job.photo.status === 'selected' && !job.photo.mediaUri
          ? [job.handle
              ? db.fileHandles.put({ photoId: job.photo.id, handle: job.handle })
              : db.originals.put({ photoId: job.photo.id, blob: job.file, fileName: job.file.name, type: job.file.type })]
          : [])
      ]));
    }));
    for (const job of jobs) {
      if (!job.photo.mediaUri) originalFiles.set(job.photo.id, job.file);
      if (job.handle) originalHandles.set(job.photo.id, job.handle);
      job.resolve();
    }
  } catch (err) {
    for (const job of jobs) job.reject(err);
  }
}

function flushPersist(): Promise<void> {
  const jobs = persistJobs;
  persistJobs = [];
  if (!jobs.length) return persistChain;
  persistChain = persistChain.then(() => writePersistJobs(jobs));
  return persistChain;
}

function enqueuePersist(job: Omit<PersistJob, 'resolve' | 'reject'>): Promise<void> {
  return new Promise((resolve, reject) => {
    persistJobs.push({ ...job, resolve, reject });
    if (persistJobs.length >= PERSIST_BATCH) void flushPersist();
  });
}

async function lqipFromThumb(blob: Blob): Promise<string> {
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, LQIP_SIZE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', 0.5);
  } catch {
    return '';
  }
}

/** Etapa 1: amprentă și previzualizare. Nu pornește modelele. */
async function stageOnePrepare(file: File, mediaUri?: string, precomputed?: StageOneNativeResult): Promise<StageOneReady> {
  const id = crypto.randomUUID();
  const key = stageOneKey({ uri: mediaUri, name: file.name, size: file.size, mtime: file.lastModified });
  const cached = await loadStageOne(key);
  if (cached && cached.size === file.size && cached.mtime === file.lastModified && cached.preview && cached.thumb) {
    return {
      id,
      dHash: cached.dHash,
      w: cached.width,
      h: cached.height,
      lqip: cached.lqip,
      previewBlob: cached.preview,
      thumbBlob: cached.thumb,
      sharpness: cached.sharpness,
      exposure: cached.exposure,
      paperScore: cached.paperScore
    };
  }

  if (precomputed || (mediaUri && isStageOneAvailable() && !isRawFile(file))) {
    const fp = precomputed ?? await fingerprintUri(mediaUri!);
    const previewBlob = base64ToBlob(fp.previewBase64);
    const thumbBlob = base64ToBlob(fp.thumbBase64);
    const ready: StageOneReady = {
      id,
      dHash: fp.dHash,
      w: fp.width,
      h: fp.height,
      lqip: fp.lqipBase64 ? `data:image/jpeg;base64,${fp.lqipBase64}` : await lqipFromThumb(thumbBlob),
      previewBlob,
      thumbBlob,
      sharpness: fp.sharpness,
      fineSharpness: fp.fineSharpness,
      exposure: fp.exposure,
      paperScore: fp.paperScore
    };
    await saveStageOne({
      key, dHash: ready.dHash, width: ready.w, height: ready.h,
      sharpness: ready.sharpness, exposure: ready.exposure,
      paperScore: ready.paperScore,
      size: file.size, mtime: file.lastModified, lqip: ready.lqip,
      preview: previewBlob, thumb: thumbBlob, updatedAt: Date.now()
    });
    return ready;
  }

  const isRaw = isRawFile(file);
  const { bitmap, rawMeta } = await timed('decode', async () => isRaw
    ? decodeRawFile(file).then(r => ({ bitmap: r.bitmap, rawMeta: r.meta }))
    : { bitmap: await decode(file, mediaUri), rawMeta: undefined as RawExifMeta | undefined });

  let previewBlob: Blob;
  let thumbBlob: Blob;
  let lqip: string;
  let dHash: string;
  let w: number;
  let h: number;
  let sharpness: number;
  let exposure: number;
  let fineSharpness: number | undefined;
  let kept: ImageBitmap | undefined = bitmap;
  const offThread = typeof Worker !== 'undefined' && import.meta.env.MODE !== 'test';
  if (offThread) {
    try {
      const off = await derivativesOffMain(bitmap);
      previewBlob = off.preview;
      thumbBlob = off.thumb;
      lqip = off.lqip;
      dHash = off.dHash;
      w = off.w;
      h = off.h;
      sharpness = off.sharpness;
      exposure = off.exposure;
      fineSharpness = off.fineSharpness;
      kept = off.bitmap;
    } catch {
      const sync = timedSync('derivatives', () => makeDerivatives(bitmap));
      [previewBlob, thumbBlob] = await Promise.all([sync.preview, sync.thumb]);
      ({ lqip, dHash, w, h, sharpness, exposure, fineSharpness } = sync);
    }
  } else {
    const sync = timedSync('derivatives', () => makeDerivatives(bitmap));
    [previewBlob, thumbBlob] = await Promise.all([sync.preview, sync.thumb]);
    ({ lqip, dHash, w, h, sharpness, exposure, fineSharpness } = sync);
  }

  const paperScore = await paperScoreOffMain(kept ?? bitmap);
  const ready: StageOneReady = { id, dHash, w, h, lqip, previewBlob, thumbBlob, sharpness, exposure, fineSharpness, paperScore, bitmap: kept, rawMeta };
  await saveStageOne({
    key, dHash, width: w, height: h, sharpness, exposure, paperScore,
    size: file.size, mtime: file.lastModified, lqip,
    preview: previewBlob, thumb: thumbBlob, updatedAt: Date.now()
  });
  return ready;
}

/**
 * Nu ne bazam pe navigator.storage.estimate() pentru a opri importul preventiv:
 * raportarea e nesigura in practica — Brave, de exemplu, ofusca deliberat
 * usage/quota din motive de anti-fingerprinting, ceea ce a produs opriri false
 * ("stocare aproape plina") chiar si cu 2 poze mici pe un telefon cu spatiu liber.
 * Reactionam DOAR la un esec real de scriere (QuotaExceededError), singurul
 * semnal 100% de incredere — reflecta o eroare reala, nu o estimare.
 */
function isQuotaError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'QuotaExceededError';
}

/**
 * Verifica formatul REAL al fisierului din primii octeti (magic bytes), nu din
 * extensie/MIME — unele telefoane (multe Samsung/Xiaomi) salveaza pozele in
 * HEIC/HEIF dar le expun aplicatiilor cu extensia .jpg si MIME "image/jpeg"
 * (compatibilitate "falsa"), ceea ce trece de filtrul de format dar pica la
 * decodare cu "InvalidStateError: source image could not be decoded" —
 * Chromium pe Android nu decodeaza HEIC in <canvas>. Folosit doar cand
 * decodarea a esuat deja, ca sa dam un motiv exact, nu o presupunere.
 */
async function sniffRealFormat(file: File): Promise<string | null> {
  try {
    const buf = await file.slice(0, 16).arrayBuffer();
    const b = new Uint8Array(buf);
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return null; // JPEG real — nu e asta problema
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return null; // PNG real
    if (b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return null; // WEBP real
    if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) { // 'ftyp' -> container ISO BMFF
      const brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
      if (/^(heic|heix|heim|heis|hevc|hevx|mif1|msf1)$/.test(brand)) return 'HEIC/HEIF';
      if (/^(avif|avis)$/.test(brand)) return 'AVIF';
      return 'necunoscut (' + brand + ')';
    }
    return 'necunoscut';
  } catch {
    return null;
  }
}

/** Construieste intrarea folosita de gruparea dupa dHash (hashCompare.worker.ts) din campurile deja calculate de analiza AI. */
export function toHashInput(id: string, dHash: string, a: AnalysisRecord, capturedAt?: number, capturedAtExact?: boolean): HashInput {
  return {
    id,
    hash: dHash,
    ...(capturedAt !== undefined ? { capturedAt } : {}),
    ...(capturedAtExact !== undefined ? { capturedAtExact } : {}),
    score: a.aiScore,
    sharpness: a.sharpness,
    exposure: a.exposure,
    compositionScore: a.compositionScore,
    faceCount: a.faceCount,
    bestSmile: a.bestSmile,
    groupSmileRatio: a.groupSmileRatio,
    allEyesOpen: a.allEyesOpen,
    groupEyesOpenRatio: a.groupEyesOpenRatio,
    mainEyesOpenRatio: a.mainEyesOpenRatio,
    groupAwkwardRatio: a.groupAwkwardRatio,
    subjectInFocus: a.subjectInFocus,
    highlightClipping: a.highlightClipping,
    avgEyeContact: a.avgEyeContact,
    peakSharpness: a.peakSharpness,
    motionRatio: a.motionRatio,
    brightLevel: a.brightLevel,
    flawed: hasNamedDefect(a),
    persons: Array.from(new Set(a.faces.map(f => f.personName).filter((n): n is string => !!n))),
    faceEmbeddings: a.faces.map(f => f.embedding).filter((e): e is number[] => !!e && e.length > 0),
    imageEmbedding: a.imageEmbedding,
    clipEmbedding: a.clipEmbedding,
    colorHarmonyScore: a.colorHarmonyScore,
    dominantColors: a.dominantColors
  };
}

/** Un „bitmap” fără pixeli: doar dimensiunile, pentru analiza care citește singură poza din galerie. */
function sizeOnly(width: number, height: number): ImageBitmap {
  return { width: Math.max(1, width || 1), height: Math.max(1, height || 1), close: () => {} } as unknown as ImageBitmap;
}

async function processOne(file: File, genre?: string, project?: string, handle?: FileSystemFileHandleLike, mediaUri?: string, thresholds: Thresholds = FIXED_THRESHOLDS, mediaLocation?: MediaLocation, ready?: StageOneReady, heavy = true): Promise<{ item: ImportedPhoto; persisted: Promise<void>; needsCheck: boolean }> {
  await analysisPool.waitWhileUiHeld();
  await analysisPool.waitForQuiet?.();
  const prepared = ready ?? await stageOnePrepare(file, mediaUri);
  const id = prepared.id;
  const isRaw = isRawFile(file);
  const { previewBlob, thumbBlob, lqip, dHash, w, h, sharpness, exposure, rawMeta } = prepared;

  // Treapta 2 păstrează analiza COMPLETĂ: claritate, expunere, clipping,
  // orizont, regula treimilor, fețe. Coada de salvare (rescueQueue) citește
  // exact aceste câmpuri. O poză fără vecini nu le primește — nu se inventează.
  const analysisStart = performance.now();
  let analysis: AnalysisRecord;
  if (heavy) {
    let bitmap = prepared.bitmap;
    // Pe telefon (adresă din galerie, analiză nativă), pixelii din pagină nu sunt folosiți:
    // decodarea întregului fișier original, pentru fiecare poză, ținea ecranul ~1 s
    // (raportul de blocaje de pe telefon, 12 nov.). Se trimit doar dimensiunile.
    if (!bitmap && mediaUri && !isRaw && analysisPool.analyzesFromUri()) bitmap = sizeOnly(w, h);
    if (!bitmap) bitmap = await jankSpan('decodare', () => decode(file, mediaUri));
    // Hârtie sigură din prima trecere: fără OCR acum (textul vine după citire, pentru căutare).
    const paper = (prepared.paperScore ?? 0) >= PAPER_DOCUMENT_MIN;
    analysis = await jankSpan('analiza-nativa', () => analysisPool.analyze(id, bitmap!, isRaw ? undefined : mediaUri, { skipOcr: paper }));
  } else {
    try { prepared.bitmap?.close(); } catch { /* deja închis */ }
    analysis = lightAnalysis(id, { sharpness, exposure });
  }
  record('analysis', performance.now() - analysisStart);

  // EXIF (ISO/diafragma/timp expunere/focala/data capturii) — optional, poze fara EXIF
  // (PNG/WebP sau JPEG cu metadate sterse) nu primesc aceste campuri deloc
  let capturedAt: number | undefined;
  if (rawMeta) {
    if (rawMeta.iso !== undefined) analysis.iso = rawMeta.iso;
    if (rawMeta.fNumber !== undefined) analysis.fNumber = rawMeta.fNumber;
    if (rawMeta.exposureTime !== undefined) analysis.exposureTime = rawMeta.exposureTime;
    if (rawMeta.focalLength !== undefined) analysis.focalLength = rawMeta.focalLength;
    if (rawMeta.make !== undefined) analysis.cameraMake = rawMeta.make;
    if (rawMeta.model !== undefined) analysis.cameraModel = rawMeta.model;
    if (rawMeta.lensModel !== undefined) analysis.lensModel = rawMeta.lensModel;
    if (rawMeta.software !== undefined) analysis.exifSoftware = rawMeta.software;
    if (rawMeta.artist !== undefined) analysis.exifArtist = rawMeta.artist;
    if (rawMeta.focalLength35mm !== undefined) analysis.focalLength35mm = rawMeta.focalLength35mm;
    if (rawMeta.gpsLatitude !== undefined) analysis.gpsLatitude = rawMeta.gpsLatitude;
    if (rawMeta.gpsLongitude !== undefined) analysis.gpsLongitude = rawMeta.gpsLongitude;
    capturedAt = rawMeta.capturedAt;
  } else {
    try {
      const exifBuf = await timed('exif', () => file.slice(0, EXIF_SNIFF_BYTES).arrayBuffer());
      const exif = parseExif(exifBuf);
      if (exif.iso !== undefined) analysis.iso = exif.iso;
      if (exif.fNumber !== undefined) analysis.fNumber = exif.fNumber;
      if (exif.exposureTime !== undefined) analysis.exposureTime = exif.exposureTime;
      if (exif.focalLength !== undefined) analysis.focalLength = exif.focalLength;
      if (exif.make !== undefined) analysis.cameraMake = exif.make;
      if (exif.model !== undefined) analysis.cameraModel = exif.model;
      if (exif.lensModel !== undefined) analysis.lensModel = exif.lensModel;
      if (exif.software !== undefined) analysis.exifSoftware = exif.software;
      if (exif.artist !== undefined) analysis.exifArtist = exif.artist;
      if (exif.copyright !== undefined) analysis.exifCopyright = exif.copyright;
      if (exif.exposureBias !== undefined) analysis.exposureBias = exif.exposureBias;
      if (exif.meteringMode !== undefined) analysis.meteringMode = exif.meteringMode;
      if (exif.flashFired !== undefined) analysis.flashFired = exif.flashFired;
      if (exif.whiteBalance !== undefined) analysis.whiteBalance = exif.whiteBalance;
      if (exif.focalLength35mm !== undefined) analysis.focalLength35mm = exif.focalLength35mm;
      if (exif.gpsAccuracyM !== undefined) analysis.gpsAccuracyM = exif.gpsAccuracyM;
      if (exif.gpsLatitude !== undefined) analysis.gpsLatitude = exif.gpsLatitude;
      if (exif.gpsLongitude !== undefined) analysis.gpsLongitude = exif.gpsLongitude;
      capturedAt = exif.capturedAt;

      // IPTC-IIM (segment Photoshop APP13, distinct de EXIF) — acelasi prefix deja citit mai sus,
      // fara o a doua citire de pe disc (semnatura Photoshop e mereu aproape de inceputul fisierului)
      const iptc = parseIptc(exifBuf);
      if (iptc.byline !== undefined) analysis.iptcByline = iptc.byline;
      if (iptc.caption !== undefined) analysis.iptcCaption = iptc.caption;
      if (iptc.headline !== undefined) analysis.iptcHeadline = iptc.headline;
      if (iptc.credit !== undefined) analysis.iptcCredit = iptc.credit;
      if (iptc.source !== undefined) analysis.iptcSource = iptc.source;
      if (iptc.copyright !== undefined) analysis.iptcCopyright = iptc.copyright;
      if (iptc.city !== undefined) analysis.iptcCity = iptc.city;
      if (iptc.country !== undefined) analysis.iptcCountry = iptc.country;
      if (iptc.keywords !== undefined) analysis.iptcKeywords = iptc.keywords;
    } catch (err) {
      console.error('Citire EXIF esuata pentru ' + file.name + ':', err);
    }
  }

  // Coordonatele citite NATIV, cand EXIF-ul din bytes-ii primiti n-are niciuna.
  //
  // Bug real raportat de utilizator: "faza cu calatorii (azi Locatii), nu apare niciodata
  // nimic, cred ca nu citeste locatia pozelor" — exact asa era. Incepand cu
  // Android 10, MediaStore REDACTEAZA (sterge) tag-urile GPS din fisierul pe
  // care il primeste o aplicatie, chiar daca poza chiar are locatie si chiar
  // daca aplicatia are voie sa citeasca poza. Parserul EXIF de mai sus e
  // corect; pur si simplu nu avea ce gasi, deci nicio poza n-avea coordonate,
  // deci state/locations.ts nu avea ce grupa pe locuri, niciodata.
  //
  // Singura cale oficiala e permisiunea ACCESS_MEDIA_LOCATION plus o citire
  // facuta prin MediaStore.setRequireOriginal() — deci nativ, nu din WebView:
  // vezi MediaLibraryPlugin.kt:photoLocations si nativeMediaLibrary.ts.
  //
  // `hasRealGps`, nu `=== undefined`: cand Android redacteaza locatia, de multe
  // ori LASA tag-urile GPS in EXIF, cu valoarea zero. Deci campul chiar exista,
  // are valoarea 0, si o verificare pe "lipseste?" n-ar completa niciodata
  // nimic — exact capcana in care intrase prima varianta a acestei reparatii.
  if (!hasRealGps(analysis.gpsLatitude, analysis.gpsLongitude)) {
    delete analysis.gpsLatitude;
    delete analysis.gpsLongitude;
    if (mediaLocation) {
      analysis.gpsLatitude = mediaLocation.latitude;
      analysis.gpsLongitude = mediaLocation.longitude;
    }
  }

  const prediction = await contextEngine.predict(analysis, genre);
  analysis.aiScore = prediction.score;
  analysis.aiFactors = prediction.topFactors;
  analysis.aiUncertainty = prediction.uncertainty;
  analysis.aiPersonalDelta = prediction.personalDelta;

  // Documentele și capturile se pun deoparte pe ambele trepte; restul urmează
  // scorul afișat (poza singură) sau regula completă (seria), niciodată invers.
  const isolate = heavy
    ? (() => {
        const aside = asideOf({
          fileName: file.name,
          width: w,
          height: h,
          faceCount: analysis.faceCount,
          paperScore: prepared.paperScore,
          textCoverage: analysis.textCoverage
        });
        return aside ? { status: 'review' as const, aside } : undefined;
      })()
    : decideIsolate({
        fileName: file.name,
        sharpness,
        exposure,
        paperScore: prepared.paperScore,
        width: w,
        height: h
      });
  let status = isolate?.aside
    ? isolate.status
    : heavy
      ? decidePhotoStatus(prediction.score, analysis, thresholds)
      : Number.isFinite(sharpness) && Number.isFinite(exposure)
        // Un scor mic fără un cusur numit (neclară, arsă, ochi închiși) nu e motiv de „Nu păstrez”:
        // rămâne nehotărâtă (raportat: copilul în geacă roz, „nu iese în evidență”, respins).
        ? (s => (s === 'rejected' && !hasNamedDefect(analysis) ? 'review' : s))(statusFromScore(prediction.score, thresholds))
        : 'review';
  if (!heavy && !isolate?.aside && contradictsLightDecision(status, prepared.fineSharpness)) status = 'review';
  // Treapta ușoară nu vede oameni, animale și nici CLIP: „neclară” sau „întunecată” de pe
  // miniatură nu e destul ca să scoată o poză. Raportat la QA: un portret singur, întunecat,
  // ajungea la „Nu păstrez” fără să se fi căutat vreo față. Rămâne „de decis” și trece prin
  // analiza completă (importFiles: needsCheck), care hotărăște cu plasa de siguranță întreagă.
  const needsCheck = !heavy && !isolate?.aside && status === 'rejected';
  if (needsCheck) status = 'review';

  const photo: PhotoRecord = {
    id,
    fileName: file.name,
    // preferam data reala a capturii (ceasul aparatului, din EXIF/RAW) — file.lastModified
    // reflecta adesea momentul COPIERII pe disc (card nou, transfer intre calculatoare,
    // sincronizare cloud), care poate diferi mult de momentul declansarii, mai ales cu
    // mai multe aparate/carduri la acelasi eveniment
    // Fără EXIF (capturi de ecran, poze primite): data din numele fișierului înaintea datei
    // fișierului, când aceea e chiar momentul alegerii (twoStagePlan.stageOneTime). Găsit la QA:
    // „Screenshot_20261125-100000.png” apărea la ziua importului, nu la 25 noiembrie.
    capturedAt: capturedAt ?? stageOneTime(file, Date.now()) ?? file.lastModified,
    // ...si SPUNEM din care dintre cele doua vine. Fara asta, gruparea in
    // rafale trata data unei descarcari ca pe momentul declansarii — vezi
    // PhotoRecord.capturedAtExact.
    capturedAtExact: capturedAt !== undefined,
    importedAt: Date.now(),
    width: w,
    height: h,
    dHash,
    lqip,
    status,
    // Statusul de la import vine din decidePhotoStatus, deci e al MOTORULUI:
    // severitatea are voie sa-l rescrie mai tarziu, cat timp omul nu s-a atins
    // de poza. Vezi core/aiDecision.ts pentru ce a costat lipsa lui.
    aiDecided: true,
    sizeBytes: file.size,
    // sir gol, NU absent — vezi db.ts v6 pentru motiv (indexul groupId exclude
    // orice inregistrare cu campul absent; '' acopera indexul de la inceput,
    // ramanand falsy identic cu "absent" pentru tot codul existent)
    groupId: '',
    ...(genre?.trim() ? { genre: genre.trim() } : {}),
    ...(project?.trim() ? { project: project.trim() } : {}),
    ...(mediaUri ? { mediaUri } : {}),
    ...(isolate?.aside ? { aside: isolate.aside } : {})
  };

  // Scrierile unui lot stau într-o singură tranzacție (enqueuePersist), nu
  // câte una pe poză. originalFiles se umple abia după ce rândul chiar există.
  // NU așteptăm aici: bucla de treaptă 2 e cea care trebuie să ajungă la
  // flushPersist. Dacă fiecare fir așteaptă scrierea, iar scrierea restului
  // (< 8 poze) așteaptă să se termine firele, importul nu se mai întoarce.
  const persisted = enqueuePersist({ photo, thumb: thumbBlob, preview: previewBlob, analysis, handle, file });

  return { item: { photo, analysis, prediction }, persisted, needsCheck };
}

/**
 * Token de anulare simplu (mutabil, verificat in bucla de import) — un
 * AbortController ar fi mai idiomatic, dar bucla e un pool manual de
 * "workeri" (Promise.all peste N task-uri concurente), nu un singur fetch:
 * flag-ul mutabil, verificat la fiecare iteratie, e cel mai simplu mod de a
 * opri toate task-urile concurente in acelasi punct.
 */
export interface ImportCancelToken { cancelled: boolean; }
export function createCancelToken(): ImportCancelToken { return { cancelled: false }; }

export async function importFiles(
  files: File[],
  onProgressRaw: (p: ImportProgress) => void,
  onPhoto: (item: ImportedPhoto) => void,
  cancelToken?: ImportCancelToken,
  /** Genul fotografic activ (ex. "Nunta", "Portret") — vezi ContextEngine.deriveContextKey. */
  genre?: string,
  /** Numele proiectului/sesiunii active (ProjectNameField) — vezi PhotoRecord.project. */
  project?: string,
  /** Handle-uri File System Access API, aliniate index-cu-index cu `files` (vezi filePicker.ts pickImportFiles). Absent = import prin <input type="file">. */
  handles?: (FileSystemFileHandleLike | undefined)[],
  /** URI-uri content:// Android, aliniate index-cu-index cu `files` (vezi nativeMediaLibrary.ts pickNativePhotos). Absent = import prin <input type="file"> sau pe web/PWA — vezi PhotoRecord.mediaUri. */
  mediaUris?: (string | undefined)[],
  /** Coordonatele citite nativ, pe URI (vezi nativeMediaLibrary.ts readNativePhotoLocations si comentariul din processOne despre redactarea GPS de catre MediaStore). */
  mediaLocations?: Map<string, MediaLocation>
): Promise<Map<string, string>> {
  // Progresul trece printr-un invelis care retine ULTIMA stare trimisa.
  // Scanarea rapida de duplicate (mai jos) se termina intr-un moment
  // imprevizibil — trebuie sa ADAUGE cifra la starea curenta, nu sa inventeze
  // o faza: altfel ecranul ar sari inapoi la "incarcare" in mijlocul analizei.
  let lastProgress: ImportProgress = { done: 0, total: files.length, fileName: '', phase: 'incarcare' };
  const onProgress = (p: ImportProgress) => { lastProgress = p; onProgressRaw(p); };

  // faza separata (nu "analiza 0/N"): la primul import, descarca modelele AI
  // (cateva zeci de MB) — poate dura, si utilizatorul trebuie sa stie de ce.
  onProgress({ done: 0, total: files.length, fileName: '', phase: 'incarcare' });

  // pastram fisierul si handle-ul corespunzator impreuna INAINTE de a filtra
  // dupa format — altfel indexul din `handles` s-ar decala fata de `files`
  // de indata ce un fisier neacceptat (ex. HEIC) e exclus din mijlocul listei.
  const pairs = files.map((file, i) => ({ file, handle: handles?.[i], mediaUri: mediaUris?.[i] }));
  // HEIC intra in import DOAR daca telefonul chiar stie sa-l decodeze (Android 9+,
  // prin HeicDecoderPlugin.kt). Intrebarea se pune o singura data pe import, nu
  // per fisier — raspunsul e memorat oricum in nativeHeicDecoder.ts.
  //
  // Pana acum era exclus aici, neconditionat, cu tot cu extensia lui adevarata.
  // Adica formatul implicit de pe iPhone si de pe multe telefoane Android
  // moderne nu ajungea niciodata la decodare. Pe un telefon care NU-l poate
  // decoda ramane exclus, si atunci mesajul de mai jos e cel corect: mai bine
  // spui din start ca nu se poate, decat sa incerci si sa esuezi pe fiecare.
  const heicOk = await isHeicDecodingSupported();
  let images = pairs.filter(({ file: f }) =>
    /image\/(jpeg|png|webp|avif)/.test(f.type) || /\.(jpe?g|png|webp|avif)$/i.test(f.name) || RAW_EXTENSIONS.test(f.name)
    || (heicOk && (/image\/hei[cf]/.test(f.type) || /\.hei[cf]$/i.test(f.name)))
  );
  // Cate au fost lasate deoparte dintr-o selectie MIXTA. Pana acum, un clip
  // video sau un HEIC ales din greseala disparea in tacere: utilizatorul alegea
  // 20 de fisiere, se importau 18, si nimic nu spunea de ce. Cazul "niciunul
  // suportat" avea deja mesaj (mai jos), cazul partial nu.
  const skippedCount = pairs.length - images.length;
  // Daca niciun fisier ales nu are un format suportat (ex. HEIC/HEIF de pe iPhone,
  // sau un director gol), bucla de mai jos nu are ce procesa si totul se termina
  // instant, fara nicio poza si fara nicio eroare — utilizatorul vede doar ca
  // "nu s-a intamplat nimic". Semnalam explicit acest caz.
  if (images.length === 0) {
    const warning: ImportWarning | undefined = files.length > 0
      ? { key: 'import.warn.noSupportedFormat', params: { count: files.length } }
      : undefined;
    onProgress({
      done: 0, total: 0, fileName: '', phase: 'finalizat', warning,
      outcome: { total: 0, imported: 0, failed: 0, skipped: pairs.length }
    });
    return new Map();
  }

  // Ce e DEJA in biblioteca nu se mai importa o data.
  //
  // Bug reprodus la audit: import de 20 de poze, anulare la a 9-a, aceleasi 20
  // alese din nou -> 29 de poze, fara niciun avertisment. Scanarea rapida de
  // mai jos compara lotul doar cu el insusi. Aici se citeste biblioteca.
  //
  // Se streamuieste cu `each`, nu cu `toArray`: din fiecare inregistrare ne
  // trebuie trei campuri, iar o biblioteca de zece mii de poze materializata
  // intreaga (cu lqip cu tot) ar fi zeci de megaocteti tinuti degeaba exact in
  // momentul in care urmeaza sa se incarce si modelele AI.
  const libraryIndex = buildLibraryIndex([]);
  try {
    await db.photos.each(rec => {
      if (rec.mediaUri) libraryIndex.uris.add(rec.mediaUri);
      if (rec.sizeBytes !== undefined && rec.fileName) {
        libraryIndex.namesAndSizes.add(rec.fileName.toLowerCase() + ' ' + rec.sizeBytes);
      }
    });
  } catch (err) {
    // Baza inaccesibila: se importa tot, ca inainte. Mai bine un duplicat decat
    // un import care nu porneste.
    console.warn('Nu s-a putut citi biblioteca pentru verificarea duplicatelor:', err);
  }
  const partition = partitionAlreadyImported(
    images.map(({ file, handle, mediaUri }) => ({ name: file.name, size: file.size, mediaUri, file, handle })),
    libraryIndex
  );
  const alreadyInLibrary = partition.alreadyImported;
  images = partition.fresh.map(({ file, handle, mediaUri }) => ({ file, handle, mediaUri }));

  // Tot lotul era deja importat: nu se porneste nici macar incarcarea
  // modelelor. Pana acum, cazul asta insemna un import intreg, cu bara de
  // progres si cu poze duplicate la capat.
  if (images.length === 0) {
    onProgress({
      done: 0, total: 0, fileName: '', phase: 'finalizat',
      warning: { key: 'import.warn.allAlreadyInLibrary', params: { count: alreadyInLibrary } },
      outcome: { total: 0, imported: 0, failed: 0, skipped: skippedCount + alreadyInLibrary }
    });
    return new Map();
  }

  // Scanarea rapida de copii identice. Sta AICI, inaintea lui analysisPool.init(),
  // si nu se asteapta: incarcarea modelelor AI e cea mai lunga pauza din tot
  // importul, si pana acum era complet goala. Scanarea nu decodeaza nicio
  // imagine (vezi quickDuplicateScan) — pe o galerie fara duplicate nici macar
  // nu citeste de pe disc — deci nu ia nimic din bugetul analizei.
  void quickDuplicateScan(images.map(({ file }) => file)).then(quickScan => {
    if (quickScan.duplicates > 0) onProgress({ ...lastProgress, quickScan });
  }).catch(() => {
    // o cifra in plus care lipseste nu e un motiv sa se opreasca importul
  });

  // Anularea, verificata INAINTE de bucla, nu doar in ea.
  //
  // Incarcarea modelelor AI e cea mai lunga pauza din tot importul (~105 s la
  // prima pornire, masurat). Pana acum, singurul loc in care se citea
  // `cancelToken.cancelled` era bucla de analiza — adica omul care se
  // razgandea in minutul ala apasa "Anulează" si nu se intampla nimic vizibil
  // pana cand modelele terminau oricum de incarcat. Fiecare `await` lung de mai
  // jos are acum in fata lui o iesire.
  const cancelledEarly = (): boolean => cancelToken?.cancelled === true;
  const finishCancelled = (): Map<string, string> => {
    onProgress({
      done: 0, total: images.length, fileName: '', phase: 'finalizat',
      warning: { key: 'import.warn.cancelled', params: { done: 0, total: images.length } },
      outcome: { total: 0, imported: 0, failed: 0, skipped: skippedCount }
    });
    return new Map();
  };

  if (cancelledEarly()) return finishCancelled();
  const prepStarted = performance.now();
  await contextEngine.init();
  if (cancelledEarly()) return finishCancelled();
  // Pragurile se calculeaza O SINGURA DATA, inainte de lot, si raman fixe pe
  // toata durata lui: altfel primele poze ar fi clasificate dupa alte reguli
  // decat ultimele, iar rezultatul aceluiasi import ar depinde de ordinea
  // fisierelor. Vezi core/scoreThresholds.ts.
  // ...si peste ele, severitatea aleasa de utilizator (implicit 'balanced', care
  // nu schimba nimic) — vezi applyStrictness si state/cullingStrictness.ts.
  const thresholds = applyStrictness(deriveThresholds(await readLibraryScores()), readCullingStrictness());
  const prepMs = performance.now() - prepStarted;
  if (thresholds.adapted) onProgress({ done: 0, total: files.length, fileName: '', phase: 'incarcare', thresholds });
  if (cancelledEarly()) return finishCancelled();

  // Modelele grele pornesc abia la prima rafală. Pozele singure se hotărăsc
  // din miniatură și apar înainte de încărcarea lor.
  let modelsPromise: Promise<void> | null = null;
  const ensureModels = () => {
    if (!modelsPromise) {
      modelsPromise = (async () => {
        await analysisPool.init();
        const persons = await db.persons.toArray();
        await analysisPool.setKnownPersons(persons);
      })();
    }
    return modelsPromise;
  };

  let done = 0;
  let failed = 0;
  let stage1Ms = 0;
  let stage2Ms = 0;
  let dbMs = 0;

  /**
   * De ce s-a oprit lotul, ca ETICHETA, nu ca mesaj gata compus.
   *
   * Bug raportat: notificarea de anulare spunea 6 cand pe ecran erau 9.
   * Mesajul se construia in momentul in care PRIMUL fir observa anularea,
   * fotografiind `done` atunci — dar celelalte trei fire isi terminau poza
   * din mana si mai incrementau `done` inainte sa iasa si ele. Numarul din
   * notificare era deci mereu mai mic decat ultimul numar afisat. Acum se
   * compune dupa bucla, din `done`-ul final: acelasi numar pe ecran si in
   * notificare.
   */
  let stopKind: 'cancelled' | 'storageFull' | undefined;
  const hashes: HashInput[] = [];
  // Motivele reale (distincte) ale esecurilor — altfel "fisier corupt sau
  // format neasteptat" e un mesaj generic care nu spune nimic despre CE
  // anume a esuat (memorie, decodare, worker etc.), imposibil de diagnosticat
  // de la distanta fara acces la consola browserului utilizatorului.
  const failureReasons = new Map<string, number>();
  const staged: Array<StageOneReady | undefined> = new Array(images.length);
  /** Rezolvate după ce rândul e pe disc. Așteptate după flush, nu în firul de analiză. */
  const persistedWrites: Promise<void>[] = [];

  const noteFailure = async (file: File, err: unknown) => {
    if (isQuotaError(err)) { stopKind = 'storageFull'; return; }
    console.error('Analiza a esuat pentru ' + file.name + ':', err);
    failed++;
    let reason = err instanceof Error ? (err.name + ': ' + err.message) : String(err);
    const realFormat = await sniffRealFormat(file);
    if (realFormat) reason += ` [fisier real: ${realFormat}, etichetat "${file.type || file.name}"]`;
    failureReasons.set(reason, (failureReasons.get(reason) ?? 0) + 1);
  };

  let libraryHashes: string[] = [];
  try {
    libraryHashes = ((await db.photos.orderBy('dHash').keys()) as string[]).filter(h => typeof h === 'string' && h.length > 0);
  } catch {
    libraryHashes = [];
  }

  const seen: Array<{ id: string; hash: string; index: number; heavy: boolean; at?: number }> = [];
  const importStartedAt = Date.now();
  const postJobs: Promise<void>[] = [];
  let postActive = 0;
  const postSlots: Array<() => void> = [];
  const wantPeople = TEST_IDENTITY_EMBEDDINGS;
  const wantPets = isNativeImageEmbedderAvailable();
  let knownPersons: { id: string; name: string; embeddings: number[][] }[] = [];
  let namedPets: { name: string; embedding: number[] }[] = [];
  if (wantPeople) {
    try { knownPersons = (await db.persons.toArray()).map(p => ({ id: p.id, name: p.name, embeddings: p.embeddings })); } catch { knownPersons = []; }
  }
  if (wantPets) namedPets = await readNamedPets();

  const remember = (item: ImportedPhoto) => {
    const at = hashes.findIndex(h => h.id === item.photo.id);
    // Documentele și capturile nu intră în serii: un bon nu e „cel mai bun cadru”.
    if (item.photo.aside) {
      if (at >= 0) hashes.splice(at, 1);
      onPhoto(item);
      return;
    }
    const hash = toHashInput(item.photo.id, item.photo.dHash, item.analysis, item.photo.capturedAt, item.photo.capturedAtExact);
    if (at >= 0) hashes[at] = hash;
    else hashes.push(hash);
    onPhoto(item);
  };

  const committed = new Map<number, { item: ImportedPhoto; persisted: Promise<void> }>();
  const upgrading = new Set<number>();
  const upgrades: Promise<void>[] = [];
  const upgradeIndex = async (myIndex: number) => {
    const row = committed.get(myIndex);
    const image = images[myIndex];
    const ready = staged[myIndex];
    if (!row || !image || !ready || cancelToken?.cancelled) return;
    await row.persisted.catch(() => undefined);
    if (cancelToken?.cancelled) return;
    try {
      await ensureModels();
      // Ca în processOne: pe telefon, analiza nativă citește singură poza din galerie, deci fișierul
      // nu se mai decodează în pagină (măsurat ~1 s de ecran ținut pe poză). Analiza completă trece
      // pe aici pentru fiecare cadru din serie și pentru fiecare poză „ratată” pe miniatură, iar
      // decodarea se făcea degeaba de fiecare dată.
      const raw = isRawFile(image.file);
      const bitmap = image.mediaUri && !raw && analysisPool.analyzesFromUri()
        ? sizeOnly(ready.w, ready.h)
        : await decode(image.file, image.mediaUri);
      const fresh = await analysisPool.analyze(row.item.photo.id, bitmap, raw ? undefined : image.mediaUri);
      const analysis = { ...row.item.analysis, ...fresh, photoId: row.item.photo.id };
      const prediction = await contextEngine.predict(analysis, genre);
      analysis.aiScore = prediction.score;
      analysis.aiFactors = prediction.topFactors;
      analysis.aiUncertainty = prediction.uncertainty;
      analysis.aiPersonalDelta = prediction.personalDelta;
      // Rândul din bază, nu copia din memorie: între timp omul poate să fi hotărât
      // (aiDecided: false) sau gruparea să fi pus seria. Raportat la QA: o rafală cu un singur
      // cadru păstrat ajungea, după analiza completă din fundal, cu două păstrate, iar
      // galeria pierdea seria (copia din memorie avea groupId gol).
      const current = await db.photos.get(row.item.photo.id);
      if (!current) return;
      row.item.analysis = analysis;
      row.item.prediction = prediction;
      await db.analyses.put(analysis);
      // Documentele și capturile rămân „de decis”, la Deoparte: decidePhotoStatus nu știe de ele.
      // Găsit la QA: un bon dintr-o „serie” de hârtii albe ieșea, după analiza completă,
      // „Nu păstrez” (și deci la ștergere). Analiza completă poate și descoperi un document.
      const aside = current.aside ?? asideOf({
        fileName: current.fileName, width: current.width, height: current.height,
        faceCount: analysis.faceCount, paperScore: ready.paperScore, textCoverage: analysis.textCoverage
      });
      const next = current.aiDecided === false ? current.status
        : aside ? 'review'
        : decidePhotoStatus(prediction.score, analysis, thresholds);
      if (next !== current.status || aside !== current.aside) await db.photos.update(current.id, { status: next, ...(aside ? { aside } : {}) });
      row.item.photo = { ...current, status: next, ...(aside ? { aside } : {}) };
      // remember, nu doar onPhoto: și gruparea trebuie să vadă analiza completă (fețe, persoane, amprente).
      remember(row.item);
    } catch {
      // decizia rapidă rămâne; modelele grele nu blochează importul
    }
  };
  let batchTasks = new Map<number, Promise<void>>();
  const queueUpgrade = (index: number) => {
    if (upgrading.has(index)) return;
    upgrading.add(index);
    const wait = batchTasks.get(index) ?? Promise.resolve();
    upgrades.push(wait.then(() => upgradeIndex(index)));
  };

  const schedulePost = (item: ImportedPhoto, file: File, mediaUri?: string) => {
    const eyes = !!mediaUri && isNativeFaceMeshAvailable() && !item.photo.aside && item.photo.status !== 'rejected' && item.analysis.faces.length === 0;
    const people = wantPeople && !item.photo.aside;
    const pets = wantPets && !!mediaUri && !item.photo.aside && !item.analysis.petEmbedding?.length;
    if (!eyes && !people && !pets) return;
    const job = (async () => {
      // Două în paralel: treapta 2 era ~1 min 30 s din 1 min 48 s, aproape toată
      // pe coada asta, una câte una.
      while (postActive >= POST_CONCURRENCY) await new Promise<void>(resolve => postSlots.push(resolve));
      postActive++;
      try {
        const before = item.photo.status;
        const result = await enrichAfterFirstResult(
          { analysis: item.analysis, file, mediaUri, aside: item.photo.aside },
          {
            testIdentity: people,
            blinkThreshold: MESH_BLINK_THRESHOLD,
            mesh: eyes ? (uri) => analyzeFaceMeshNative({ uri, maxSide: 480 }) : undefined,
            decodeSmall: people ? decodeIdentityBitmap : undefined,
            cropFace: people ? cropFaceBitmap : undefined,
            embedFace: people ? (crop) => analysisPool.computeFaceRecognitionEmbedding(crop) : undefined,
            knownPersons,
            label: pets && isNativeImageLabelingAvailable()
              ? async (uri) => (await labelImageNative({ uri, maxSide: 480 })).labels.map(l => l.label)
              : undefined,
            detectObjects: pets && isNativeObjectDetectionAvailable()
              ? async (uri) => (await detectObjectsNative({ uri, maxSide: 480 })).objects
              : undefined,
            embedCrop: pets
              ? async (uri, crop) => (await embedImageNative({ uri, maxSide: 480, crop })).embedding
              : undefined,
            namedPets
          }
        );
        // Rândul din bază: omul poate să fi hotărât între timp, iar gruparea să fi pus seria.
        const current = await db.photos.get(item.photo.id);
        if (!current) return;
        if (result.eyesClosed && !current.aside) {
          item.analysis.allEyesOpen = false;
          if (!item.analysis.faceCount && result.measuredFaces) item.analysis.faceCount = result.measuredFaces;
          // Ochii închiși nu scot singuri o poză cu oameni (poate e râsul, tortul, joaca), și nici
          // „neclară” de pe miniatură: o poză cu oameni nu e respinsă niciodată singură (plasa de
          // siguranță, core/trustGuard.ts). Nu mai e „păstrată” fără întrebare: rămâne de decis.
          // Într-o serie hotărăște regula seriei; ce a hotărât omul nu se atinge.
          if (current.aiDecided !== false && !current.groupId && current.status === 'selected') {
            await db.photos.update(current.id, { status: 'review' });
            current.status = 'review';
          }
        }
        item.photo = current;
        if (result.namedPet) namedPets.push(result.namedPet);
        if (result.changed || item.photo.status !== before) {
          await db.analyses.put(item.analysis);
          remember(item);
        }
      } catch {
        // identitatea e după primul rezultat: un eșec lasă verdictul deja emis
      } finally {
        postActive--;
        postSlots.shift()?.();
      }
    })();
    postJobs.push(job);
  };

  for (let start = 0; start < images.length && !stopKind; start += STREAM_BATCH) {
    if (cancelToken?.cancelled) { stopKind = 'cancelled'; break; }
    const end = Math.min(images.length, start + STREAM_BATCH);
    const fingerStarted = performance.now();
    const precomputed = new Map<number, StageOneNativeResult>();
    if (isStageOneAvailable()) {
      const indexes: number[] = [];
      const uris: string[] = [];
      for (let i = start; i < end; i++) {
        const uri = images[i].mediaUri;
        if (uri && !isRawFile(images[i].file)) {
          indexes.push(i);
          uris.push(uri);
        }
      }
      if (uris.length) {
        try {
          // Prima etapă stă și ea cât omul folosește ecranul (video 12 nov.: contorul urca
          // în timpul derulării, fără încărcător — doar analiza de după aștepta).
          await analysisPool.waitForQuiet?.();
          const items = await fingerprintBatch(uris);
          items.forEach((item, n) => { if (item?.dHash) precomputed.set(indexes[n], item); });
        } catch {
          // amprenta pe poză, mai jos
        }
      }
    }
    stage1Ms += performance.now() - fingerStarted;

    const decideStarted = performance.now();
    // Lotul se pregătește și se analizează pe mai multe benzi deodată, nu poză
    // cu poză: analiza nativă primește 2–4 poze în paralel (workerPool.ts), iar
    // bucla le dădea câte una. Raportat: 138 de poze în ~3 min 30 s.
    // Doar alegerea „serie sau poză singură” rămâne în ordine, fiindcă se uită
    // la pozele de dinainte; e o comparație de amprente, nu costă nimic.
    const lane = createLanes(IMPORT_LANES);
    const prepared = await Promise.all(
      Array.from({ length: end - start }, (_, k) => lane(async () => {
        const i = start + k;
        if (stopKind || cancelToken?.cancelled) return null;
        try {
          await analysisPool.waitWhileUiHeld();
          return await stageOnePrepare(images[i].file, images[i].mediaUri, precomputed.get(i));
        } catch (err) {
          await noteFailure(images[i].file, err);
          return null;
        }
      }))
    );
    batchTasks = new Map<number, Promise<void>>();
    const finishOne = (fileName: string) => {
      done++;
      onProgress({ done, total: images.length, fileName, phase: 'analiza' });
    };
    for (let myIndex = start; myIndex < end; myIndex++) {
      if (stopKind) break;
      if (cancelToken?.cancelled) { stopKind = 'cancelled'; break; }
      const { file, handle, mediaUri } = images[myIndex];
      const ready = prepared[myIndex - start];
      if (!ready) { finishOne(file.name); continue; }
      staged[myIndex] = ready;
      const at = stageOneTime(file, importStartedAt);
      // Aceleași legături ca gruparea de la final (hashCompare.worker.ts):
      // aproape identice oricând, sau ceva mai diferite dacă sunt la câteva
      // zeci de secunde una de alta.
      const mates = ready.dHash
        ? seen.filter(s => s.hash && isSeriesCandidate(hamming64(ready.dHash, s.hash), at !== undefined && s.at !== undefined ? Math.abs(at - s.at) : undefined))
        : [];
      const inLibrary = !!ready.dHash && libraryHashes.some(prev => prev && hamming64(ready.dHash, prev) <= SERIES_CANDIDATE_HAMMING);
      const heavy = !ready.dHash || mates.length > 0 || inLibrary;
      for (const mate of mates) {
        if (mate.heavy) continue;
        // Marcat înainte de rulare: altă poză din lot nu-l mai programează a doua oară.
        mate.heavy = true;
        queueUpgrade(mate.index);
      }
      seen.push({ id: ready.id, hash: ready.dHash, index: myIndex, heavy, at });
      batchTasks.set(myIndex, lane(async () => {
        try {
          if (cancelToken?.cancelled) { stopKind = 'cancelled'; return; }
          if (stopKind) return;
          const { item, persisted, needsCheck } = await processOne(
            file, genre, project, handle, mediaUri, thresholds,
            mediaUri ? mediaLocations?.get(mediaUri) : undefined,
            ready,
            false
          );
          committed.set(myIndex, { item, persisted });
          if (heavy || needsCheck) queueUpgrade(myIndex);
          persistedWrites.push(persisted.then(() => {
            remember(item);
            schedulePost(item, file, mediaUri);
          }, err => noteFailure(file, err)));
        } catch (err) {
          await noteFailure(file, err);
        } finally {
          finishOne(file.name);
        }
      }));
    }
    await Promise.all(batchTasks.values());
    stage2Ms += performance.now() - decideStarted;
  }
  if (images.length) {
    record('stage1', stage1Ms);
    record('stage2', stage2Ms);
  }
  // Întâi scrierea: upgrade-ul așteaptă rândul din bază, deci nu îl așteptăm înainte de flush.
  const dbStarted = performance.now();
  await flushPersist();
  await Promise.all(persistedWrites);
  dbMs += performance.now() - dbStarted;

  // Amprentele SHA-256 ale suspectilor de dimensiune din lot, salvate pe
  // poze: dovada „acelasi fisier" pentru copiile identice, folosita de
  // exactDuplicates la curatenie. Sta AICI, dupa persistedWrites, ca
  // randurile sa existe sigur cand update-ul ajunge la ele. Tot pe
  // margine: nu citeste decat fisierele care impart o dimensiune cu altul
  // din lot si nu opreste nimic daca esueaza (core/importHashBackfill.ts).
  void hashBatchSuspects(
    [...committed.entries()].map(([index, { item }]) => ({ id: item.photo.id, file: images[index].file }))
  ).then(async hashes => {
    for (const [id, sha256] of hashes) await db.photos.update(id, { sha256 });
  }).catch(() => {
    // fara amprenta, copiile raman pe regula dHash + dimensiune, ca pana acum
  });
  // Analiza completă a seriilor (și a pozelor singure pe care treapta ușoară le-ar fi scos)
  // se așteaptă ÎNAINTE de grupare: verdictul seriei și plasa de siguranță citesc fețele,
  // persoanele și amprentele ei. Înainte, în aplicație gruparea rula pe analiza ușoară (fără
  // nicio față) și doi oameni diferiți în aceeași scenă ieșeau „dubluri” — unul la „Nu păstrez”;
  // doar testele așteptau. Deciziile rapide sunt deja pe ecran cât se așteaptă.
  onProgress({ done, total: images.length, fileName: '', phase: 'grupare' });
  await Promise.all(upgrades);
  // Ochii și animalele (după primul rezultat) continuă în fundal; în teste le așteptăm.
  const background = Promise.all(postJobs);
  if (import.meta.env.MODE === 'test') await background;
  else void background.catch(() => {});

  const stopReason: ImportWarning | undefined = stopKind
    ? {
        key: stopKind === 'cancelled' ? 'import.warn.cancelled' : 'import.warn.storageFull',
        params: { done, total: images.length }
      }
    : undefined;

  // Grupare serii/duplicate (dHash), PERSISTATA in DB: cea mai buna ramane propusa,
  // restul trec la "review" ca variante de comparat. Comparatia O(n^2) ruleaza
  // intr-un Worker dedicat (hashCompare.worker.ts), procesata in chunk-uri —
  // pentru 1000+ poze, milioane de comparatii sincrone pe firul principal
  // blocau vizibil UI-ul in acest punct al importului.
  onProgress({ done, total: images.length, fileName: '', phase: 'grupare' });
  // Gruparea e masurata ca UN SINGUR bloc, nu per poza: costul ei e O(n^2) in
  // marimea bibliotecii, deci "cat a durat pe tot lotul" e singura cifra care
  // spune ceva. Vezi core/stageTiming.ts.
  const groupingStart = performance.now();
  const groups = new Map<string, string>();

  // Procesare incrementala (plan 2.3.3): comparam si cu poze NEGRUPATE dintr-un
  // import ANTERIOR (acelasi eveniment, importat in doua sesiuni separate) — fara
  // asta, un duplicat/serie intre doua importuri distincte nu era niciodata
  // detectat, doar cele din ACEEASI trecere de import. Pozele deja grupate (dintr-o
  // serie deja rezolvata) raman intentionat NEATINSE: nu le re-includem, ca sa nu
  // "relitigam" o decizie deja luata la un import complet nelegat.
  const currentBatchIds = new Set(hashes.map(h => h.id));
  // index-backed (vezi db.ts v6): groupId e mereu '' pentru poze negrupate,
  // niciodata absent, deci where().equals('') foloseste indexul in loc sa
  // scaneze toata tabela — cost independent de marimea bibliotecii.
  // Doar vecinii în timp (±2 zile față de lot) și duplicatele exacte, oricând ar fi: înainte
  // se încărcau analizele (cu toate vectorii) pentru TOATĂ biblioteca negrupată la fiecare lot,
  // apoi se clonau în worker — O(n²) pe citire și blocaje de 1–2 s (auditul de performanță).
  const times = hashes.map(h => h.capturedAt).filter((t): t is number => typeof t === 'number');
  const near = 2 * 86_400_000;
  const lo = times.length ? Math.min(...times) - near : -Infinity;
  const hi = times.length ? Math.max(...times) + near : Infinity;
  const batchHashes = new Set(hashes.map(h => h.hash));
  const existingUngrouped = (await db.photos.where('groupId').equals('').toArray())
    .filter(p => !currentBatchIds.has(p.id) && !p.aside
      && (batchHashes.has(p.dHash) || p.capturedAt === undefined || (p.capturedAt >= lo && p.capturedAt <= hi)));
  let existingHashes: HashInput[] = [];
  if (existingUngrouped.length) {
    const analyses = await db.analyses.bulkGet(existingUngrouped.map(p => p.id));
    existingHashes = existingUngrouped
      .map((p, i) => { const a = analyses[i]; return a ? toHashInput(p.id, p.dHash, a, p.capturedAt) : null; })
      .filter((h): h is HashInput => h !== null);
  }

  // Alegerea celui mai bun cadru din serie tine cont si de ce a invatat motorul
  // din deciziile utilizatorului, proportional cu cat de antrenat e — vezi
  // groupScore in core/groupSelection.ts.
  const { groups: groupResults, motive } = await groupPhotosByHash(
    [...hashes, ...existingHashes], undefined, await contextEngine.learnedWeight()
  );
  // De ce n-au ajuns unele poze in aceeasi serie — vezi core/groupingDiagnostics.ts.
  // Se scrie dupa fiecare import, fiindca intrebarea e mereu despre importul
  // care tocmai s-a terminat.
  if (motive) writeGroupingMotive(motive);
  // Bug real gasit de auditul QA (bug/low-medium): bucla de mai jos facea, per
  // membru de grup, un db.photos.get() (pentru membrii non-best) urmat de un
  // db.photos.update() — pentru un import de 1000 de poze cu multe burst-uri
  // (exact cazul sport/nunta/eveniment tintit de aplicatie), sute-pana-la-o mie
  // de round-trip-uri IndexedDB SECVENTIALE, chiar dupa faza deja costisitoare
  // de analiza AI. Inlocuit cu un singur bulkGet + un singur bulkPut.
  const allMemberIds = groupResults.flatMap(g => g.memberIds);
  const memberRecords = await db.photos.bulkGet(allMemberIds);
  const recordById = new Map<string, PhotoRecord>();
  allMemberIds.forEach((id, i) => { const rec = memberRecords[i]; if (rec) recordById.set(id, rec); });

  const updates: PhotoRecord[] = [];
  // Bug real gasit de auditul QA (storage): un membru demovat aici de la
  // 'selected' la 'review' isi pastra la infinit copia FULL a fisierului
  // original in db.originals/db.fileHandles — syncOriginal() (store.ts) e
  // singurul loc care sterge acele randuri, dar acest bulkPut o ocoleste
  // complet. Pe un burst de N poze unde mai multe trec initial pragul de
  // auto-selectare (fiecare scrie deja originalul in processOne), gruparea de
  // mai jos demoveaza N-1 dintre ele fara sa le mai stearga vreodata copia —
  // exact cazul burst/eveniment tintit de aplicatie, unde efectul se
  // multiplica cu marimea burst-ului.
  const demotedIds: string[] = [];
  const scoreById = new Map<string, number>();
  const flawedById = new Map<string, boolean>();
  const guardById = new Map<string, { hash?: string; faceCount?: number; persons?: string[]; clipEmbedding?: number[] }>();
  for (const h of [...hashes, ...existingHashes]) { scoreById.set(h.id, h.score ?? 0); flawedById.set(h.id, !!h.flawed); guardById.set(h.id, { hash: h.hash, faceCount: h.faceCount, persons: h.persons, clipEmbedding: h.clipEmbedding }); }
  for (const g of groupResults) {
    // Din fiecare serie rămâne doar poza cu scorul cel mai mare. Vezi core/seriesVerdict.ts.
    const outcome = seriesVerdict(
      g.memberIds.flatMap(id => {
        const rec = recordById.get(id);
        return rec ? [{ id, score: scoreById.get(id) ?? 0, status: rec.status, aiDecided: rec.aiDecided, flawed: flawedById.get(id), ...guardById.get(id) }] : [];
      }),
      thresholds,
      g.bestId
    );
    for (const memberId of g.memberIds) {
      groups.set(memberId, g.groupId);
      const rec = recordById.get(memberId);
      if (!rec) continue;
      const next: PhotoRecord = { ...rec, groupId: g.groupId };
      const status = outcome?.changes.get(memberId);
      if (status) {
        if (rec.status === 'selected' && status !== 'selected') demotedIds.push(memberId);
        next.status = status;
      }
      updates.push(next);
    }
  }
  const dbWrite = performance.now();
  if (updates.length) await db.photos.bulkPut(updates);
  dbMs += performance.now() - dbWrite;
  record('grouping', performance.now() - groupingStart);
  if (demotedIds.length) {
    await Promise.all(demotedIds.map(id => Promise.all([db.originals.delete(id), db.fileHandles.delete(id)])));
  }

  // Fara acest avertisment, un import in care TOATE pozele esueaza la decodare
  // (fisier corupt, format neasteptat, poza cu 0 fete detectabile pe un device
  // fara accelerare etc.) se termina complet in tacere: bara de progres ajunge
  // la 100%, dispare, si utilizatorul ramane cu ecranul gol, fara nicio pista.
  // Includem motivul real (nume + mesaj eroare) — fara el, "format neasteptat"
  // e un mesaj generic care nu ajuta la diagnosticare de la distanta.
  const topReasons = [...failureReasons.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([reason, n]) => `${reason} (x${n})`)
    .join(' · ');
  const allFailed = failed === images.length;
  const failureWarning: ImportWarning | undefined = failed > 0
    ? {
        key: (allFailed ? 'import.warn.allFailed' : 'import.warn.someFailed') + (topReasons ? '.reason' : ''),
        params: { count: allFailed ? images.length : failed, total: images.length, reasons: topReasons }
      }
    : undefined;
  const skippedWarning: ImportWarning | undefined = skippedCount > 0
    ? { key: skippedCount === 1 ? 'import.warn.skipped.one' : 'import.warn.skipped.other', params: { count: skippedCount } }
    : undefined;
  const alreadyWarning: ImportWarning | undefined = alreadyInLibrary > 0
    ? {
        key: alreadyInLibrary === 1 ? 'import.warn.alreadyInLibrary.one' : 'import.warn.alreadyInLibrary.other',
        params: { count: alreadyInLibrary, imported: images.length }
      }
    : undefined;
  onProgress({
    done, total: images.length, fileName: '', phase: 'finalizat',
    warning: stopReason ?? failureWarning ?? alreadyWarning ?? skippedWarning,
    outcome: {
      // `done`, nu `images.length`: la un import anulat la 52/437, denominatorul
      // corect e ce s-a incercat, nu ce s-ar fi incercat. Altfel un import oprit
      // devreme ar raporta mereu o rata de esec aproape zero.
      total: done,
      imported: done - failed,
      failed,
      skipped: skippedCount + alreadyInLibrary,
      reasons: topReasons || undefined
    },
    scanPhases: { stage1Ms, stage2Ms, prepMs, dbMs }
  });
  return groups;
}
