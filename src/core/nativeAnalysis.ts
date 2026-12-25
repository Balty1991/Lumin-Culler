/**
 * core/nativeAnalysis.ts
 * Orchestratorul pipeline-ului REAL de analiza pe Android nativ — inlocuieste
 * workers/faceAnalysis.worker.ts (Human.js/TFJS) cu cele 7 plugin-uri native
 * Capacitor dovedite functionale pe device real (vezi butonul de test DEV din
 * MenuDrawer.tsx): FaceDetection, ImageAnalysis, ImageLabeling, FaceMesh,
 * TextRecognition, PoseDetection, ImageEmbedder. Apelat din core/workerPool.ts (AnalysisPool),
 * NU direct din importPipeline.ts — call site-ul `analysisPool.analyze(id,
 * bitmap)` ramane neschimbat pe ambele platforme.
 *
 * ImageClassifier (EfficientNet-Lite0, etichete ImageNet netraduse) si
 * Segmentation (selfie_multiclass) au fost STERSE, nu doar excluse: erau
 * porturi de proba pe care nimic nu le-a consumat vreodata, iar cele doua
 * modele ale lor — 17,7 MB si 15,6 MB — intrau in fiecare instalare pentru
 * doua randuri dintr-un buton de test care nici nu se randeaza in productie.
 * Se pot reface oricand (un plugin Kotlin + o descarcare in workflow), dar
 * atunci vin cu un consumator real, nu inaintea lui.
 *
 * PoseDetection si ImageEmbedder, in schimb, AU fost conectate intre timp —
 * vezi bodyCroppedAtEdge si imageEmbedding mai jos.
 *
 * Recunoasterea faciala nativa NU exista in niciunul din modulele ML
 * Kit/MediaPipe (nu produc embedding de identitate) — dar exista o cale
 * ocolitoare deja folosita in productie pentru inrolare (vezi `recognitionSlot`
 * din core/workerPool.ts): un worker Human.js/TFJS lazy, cu un config redus la
 * strictul necesar (mesh/iris/emotie/CenterNet dezactivate), aplicat DOAR pe
 * decupajul mic al fiecarei fete deja localizate de ML Kit (nu pe poza intreaga
 * si nu pe intreg pipeline-ul greu — exact ce a cauzat crash-urile native
 * anterioare). `recognize`/`knownPersons` mai jos sunt injectate de
 * AnalysisPool.analyze() (nu importate direct — ar crea o dependenta circulara
 * cu workerPool.ts) si sunt opționale: absente pe web (unde acest fisier nu
 * ruleaza deloc) si omise pe native cand nimeni nu e inrolat inca (vezi gardul
 * din workerPool.ts — fara nicio persoana cunoscuta, recunoasterea n-are ce
 * face, deci nu platim deloc costul ei).
 */
import { PEOPLE_TAG } from './contentNotes';
import type { AnalysisRecord, FaceInsight, KnownPerson } from './db';
import { classifyScene } from './sceneClassifier';
import { detectFacesNative, type NativeFaceBoundingBox, type NativeFaceDetectionResult, type NativeFaceResult } from './nativeFaceDetection';
import { analyzeImageNative } from './nativeImageAnalysis';
import { labelImageNative } from './nativeImageLabeling';
import { MEASURE_VERSION } from './lightAnalysis';
import { clipAnalyze, refineTags } from './clip/clipEngine';
import { analyzeFaceMeshNative, facesMayBeMissing, mergeFaceMesh, type NativeFaceMeshResult, type NativeFaceMeshInsight } from './nativeFaceMesh';
import { detectTextNative } from './nativeTextRecognition';
import { embedImageNative } from './nativeImageEmbedder';
import { detectPoseNative, type NativePose } from './nativePoseDetection';
import { pickFolderSceneTag } from './sceneTagLabels';
import { photoTextFromBlocks } from './photoText';
import { hasManufacturedTag } from './smartInbox';
import type { NativeImageSource } from './nativeImageSource';
import { record, timed, timedSync } from './stageTiming';
import { readFaceEngine, MESH_BLINK_THRESHOLD, type FaceEngine } from './faceEngine';
import { eyesOpenFromFlags, faceBlinks, mainFaces } from './blinkVerdict';

/**
 * Acelasi prag ca groupSmileRatio din faceAnalysis.worker.ts (web) — "zambet
 * clar", nu doar o urma de zambet.
 */
const GROUP_SMILE_THRESHOLD = 0.4;

/**
 * ML Kit da o PROBABILITATE de clasificare (0..1, "cat de sigur e ca ochiul e
 * deschis"), un tip de semnal diferit de EAR-ul geometric (Human.js) folosit
 * de BLINK_EAR_THRESHOLD_NORMALIZED in faceAnalysis.worker.ts — cele doua
 * praguri NU sunt menite sa se potriveasca numeric, doar sa produca un
 * rezultat rezonabil pe propria lor scala.
 */
const ML_KIT_EYE_OPEN_THRESHOLD = 0.5;

/**
 * Calitate mare — acelasi blob JPEG e trimis catre pana la 5 modele native
 * diferite (fiecare cu propria lor redimensionare interna), nu doar afisat;
 * artefacte de compresie timpurii s-ar propaga in toate.
 */
const NATIVE_ANALYZE_JPEG_QUALITY = 0.92;

/**
 * Latura maxima a imaginii trimise MODELELOR native, si calitatea ei JPEG.
 *
 * De ce exista: fiecare apel nativ trece imaginea peste puntea Capacitor ca
 * string base64 (vezi core/base64.ts si nativeFaceDetection/ImageLabeling/...),
 * iar o poza trece prin 4-7 astfel de apeluri. La 2048px/q0.92 asta inseamna
 * ~1 MB de JPEG -> ~1,4 MB de base64, serializat si deserializat de fiecare
 * data: cateva MB de marshalling per poza, care nu au nimic de-a face cu
 * inferenta propriu-zisa. La 1280px/q0.85 raman ~2,5-3x mai putini octeti,
 * de fiecare data.
 *
 * De ce e sigur pentru precizie: modelele isi fac oricum propria redimensionare
 * interna, mult sub 1280 (etichetare si embedding ~224px, postura ~256px,
 * detectia de fete ML Kit e documentata sa aiba nevoie de ~100px pe fata —
 * la 1280 o fata cat 10% din cadru inca are ~128px). Cutiile intoarse sunt
 * normalizate la faceResult.imageWidth/Height, deci raman corecte indiferent
 * de scara — vezi cropFaceBitmap, care decupeaza tot din canvas-ul MARE.
 *
 * Ce NU se micsoreaza: decupajele de fata pentru recunoastere (se iau din
 * canvas-ul la rezolutie plina) si OCR-ul, care chiar are nevoie de pixeli ca
 * sa citeasca text mic — acela primeste blob-ul mare, generat doar atunci.
 */
const NATIVE_ANALYZE_MAX_SIDE = 1280;
/** Doar pentru OCR, si doar pe calea cu URI (unde marirea nu costa nimic in plus peste punte). */
// 1600, nu 2560: citirea textului era cel mai scump model (1,8 s de obicei,
// 64 de poze din 138, măsurat pe telefon); textul unui bon sau al unei pagini
// se citește la fel, iar decizia folosește doar cât din cadru e text.
const NATIVE_OCR_MAX_SIDE = 1600;

/**
 * Plafonul OCR-ului, si de ce a trebuit sa existe.
 *
 * Masurat pe telefonul utilizatorului, in Statistici: "Citire text din imagine
 * — de obicei 80,0s, in cel mai rau caz 80,0s, 1 rulari". Optzeci de secunde,
 * la un model masurat inainte la 1,4s de obicei si 2,7s in cel mai rau caz.
 *
 * Nu asta e partea proasta. Partea proasta e ce a costat: in acelasi import,
 * "3 esuate la analiza (3%)", toate cu acelasi motiv — "Analiza acestei
 * fotografii a durat prea mult (posibil fisier problematic) — sarita". OCR-ul
 * astepta in acelasi `Promise.all` cu restul valului, deci o singura citire de
 * text imposibil de lunga trecea POZA INTREAGA peste ANALYZE_TIMEOUT_MS
 * (workerPool.ts, 40s), iar poza pica cu tot ce se calculase deja pentru ea —
 * fete, claritate, etichete, toate gata si toate aruncate.
 *
 * Un semnal OPTIONAL n-are voie sa doboare unul obligatoriu. Textul citit din
 * poza e util (face gasibil "bonul de la service", "parola de wifi"), dar e
 * singurul lucru din tot lantul fara de care o poza se poate tria perfect. Deci
 * el cedeaza primul, si cedeaza singur.
 *
 * Zece secunde: de trei ori peste cel mai rau caz masurat vreodata cand merge
 * normal, si de patru ori sub plafonul pozei. Cine iese din ele nu strica
 * nimic, doar nu contribuie.
 */
const NATIVE_OCR_TIMEOUT_MS = 10000;

/**
 * Plafon care nu ARUNCA, ci raspunde cu `undefined`.
 *
 * Deliberat altul decat `withTimeout` din core/workerPool.ts, si nu din lene:
 * acela respinge, fiindca acolo un timeout chiar inseamna "poza asta nu se
 * poate analiza". Aici inseamna "n-am apucat sa citesc textul", ceea ce nu e o
 * eroare si n-are ce intrerupe. Importat de acolo ar fi si un ciclu —
 * workerPool importa fisierul asta, nu invers.
 *
 * Apelul nativ abandonat isi vede mai departe de treaba si se incheie singur;
 * rezultatul lui nu mai intereseaza pe nimeni. `timed` il inregistreaza insa
 * cand chiar se termina, deci cifra adevarata ramane vizibila in Statistici —
 * exact cifra care a facut defectul asta gasibil.
 */
function cuPlafon<T>(promisiune: Promise<T>, ms: number): Promise<T | undefined> {
  return new Promise(resolve => {
    const ceas = setTimeout(() => resolve(undefined), ms);
    promisiune.then(
      valoare => { clearTimeout(ceas); resolve(valoare); },
      () => { clearTimeout(ceas); resolve(undefined); }
    );
  });
}
const NATIVE_ANALYZE_SMALL_JPEG_QUALITY = 0.85;

function drawToCanvas(bitmap: ImageBitmap): OffscreenCanvas {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Nu s-a putut obtine context 2D pentru desenarea imaginii (analiza nativa).');
  ctx.drawImage(bitmap, 0, 0);
  return canvas;
}

function canvasToBlob(canvas: OffscreenCanvas): Promise<Blob> {
  return canvas.convertToBlob({ type: 'image/jpeg', quality: NATIVE_ANALYZE_JPEG_QUALITY });
}

/** Copia mica trimisa modelelor. Daca poza e deja sub prag, reincadram acelasi canvas (fara redimensionare inutila), doar la calitatea mai mica. */
function canvasToModelBlob(canvas: OffscreenCanvas): Promise<Blob> {
  const longest = Math.max(canvas.width, canvas.height);
  if (longest <= NATIVE_ANALYZE_MAX_SIDE) {
    return canvas.convertToBlob({ type: 'image/jpeg', quality: NATIVE_ANALYZE_SMALL_JPEG_QUALITY });
  }
  const scale = NATIVE_ANALYZE_MAX_SIDE / longest;
  const small = new OffscreenCanvas(Math.round(canvas.width * scale), Math.round(canvas.height * scale));
  const ctx = small.getContext('2d');
  if (!ctx) throw new Error('Nu s-a putut obtine context 2D pentru copia de analiza (analiza nativa).');
  ctx.drawImage(canvas, 0, 0, small.width, small.height);
  return small.convertToBlob({ type: 'image/jpeg', quality: NATIVE_ANALYZE_SMALL_JPEG_QUALITY });
}

/**
 * Marja adaugata in jurul casetei (stramte) intoarse de ML Kit — worker-ul de
 * recunoastere (faceAnalysis.worker.ts, mod 'recognitionOnly') ruleaza propriul
 * detector BlazeFace pe acest decupaj inainte de a extrage embeddingul, si are
 * nevoie de putin context in jurul fetei (nu doar ochi-nas-gura) ca sa o
 * localizeze fiabil.
 */
const FACE_CROP_MARGIN = 0.4;
/** Sub aceasta latime/inaltime (px, in imaginea originala), un decupaj e prea mic pentru un embedding de incredere — acelasi ordin de marime ca pragul de "fata mica" din classifyScene. */
const MIN_FACE_CROP_PX = 60;
/**
 * Plafon de fete recunoscute per poza — o poza de grup mare ar insuma altfel
 * prea multe apeluri SERIALIZATE (vezi recognitionSlot din workerPool.ts) catre
 * un singur worker, impingand usor analiza spre ANALYZE_TIMEOUT_MS. Fetele
 * peste plafon raman pur si simplu neidentificate (degradare sigura, nu eroare).
 */
const MAX_RECOGNIZED_FACES_PER_PHOTO = 6;
/**
 * Plafon mult mai mic cand NIMENI nu e inrolat — atunci embedding-urile nu
 * servesc la numit pe cineva, ci doar la intrebarea gruparii: "e acelasi
 * subiect ca in cadrul de alaturi?".
 *
 * Doua motive, si al doilea nu e despre viteza:
 *
 *  1. cost. Fiecare fata inseamna un apel SERIALIZAT catre worker-ul de
 *     recunoastere. La o poza de grup, sase apeluri pentru un raspuns pe care
 *     il da subiectul principal.
 *  2. zgomot. `bestFaceSimilarity` ia MAXIMUL peste toate perechile de fete.
 *     Cu toate fetele din cadru inauntru, doi trecatori din fundal care
 *     seamana intre ei pot lega doua cadre care n-au nicio legatura — exact
 *     tiparul semnalat deja pe ancore ("cineva din fundal care nu era subiect
 *     si era cu spatele"). Subiectul unei poze e, aproape mereu, fata mare.
 *
 * Cu persoane inrolate ramane plafonul mare: acolo fiecare fata poate fi
 * cineva de numit, iar un invitat din planul doi merita si el numele lui.
 */
const MAX_GROUPING_FACES_PER_PHOTO = 2;

function cropFaceBitmap(
  canvas: OffscreenCanvas | ImageBitmap,
  box: NativeFaceBoundingBox,
  sourceWidth: number,
  sourceHeight: number
): Promise<ImageBitmap> | null {
  const scaleX = canvas.width / sourceWidth;
  const scaleY = canvas.height / sourceHeight;
  const marginX = box.width * FACE_CROP_MARGIN;
  const marginY = box.height * FACE_CROP_MARGIN;
  const left = Math.max(0, (box.left - marginX) * scaleX);
  const top = Math.max(0, (box.top - marginY) * scaleY);
  const right = Math.min(canvas.width, (box.left + box.width + marginX) * scaleX);
  const bottom = Math.min(canvas.height, (box.top + box.height + marginY) * scaleY);
  const width = Math.round(right - left);
  const height = Math.round(bottom - top);
  if (width < MIN_FACE_CROP_PX || height < MIN_FACE_CROP_PX) return null;
  return createImageBitmap(canvas, Math.round(left), Math.round(top), width, height);
}

// Trebuie sa ramana identic cu RECOGNITION_THRESHOLD din faceAnalysis.worker.ts
// (si cu RETROACTIVE_MATCH_THRESHOLD din state/store.ts) — pragul de decizie
// "e aceeasi persoana" trebuie sa fie acelasi peste tot unde se face comparatia,
// indiferent ce worker/platforma a produs embeddingul.
// Ridicat de la 0,55 și cu margine față de următorul om (raportat: copii și adulți amestecați
// în același album): cel mai apropiat reper singur nu ajunge, mai ales la fețe de copii.
// Ridicat la 0,67 (raportat 4 dec.: un băiat din grupă intrase în albumul „Selin”): la copii
// de aceeași vârstă, 0,62 apropia fețe diferite. Mai bine „nu știu” decât un nume greșit.
const NATIVE_RECOGNITION_THRESHOLD = 0.67;
const NATIVE_RECOGNITION_MARGIN = 0.05;

function nativeCosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

function matchKnownPerson(embedding: number[], persons: KnownPerson[]): { id: string | null; name: string | null; similarity: number } {
  let best = { id: null as string | null, name: null as string | null, similarity: 0 };
  let second = 0;
  for (const person of persons) {
    // Pe om: media celor mai apropiate două repere (când are măcar două), nu doar cel mai apropiat.
    const sims = person.embeddings.map(ref => nativeCosineSimilarity(embedding, ref)).sort((a, b) => b - a);
    if (!sims.length) continue;
    const sim = sims.length >= 2 ? (sims[0] + sims[1]) / 2 : sims[0];
    if (sim > best.similarity) { second = best.similarity; best = { id: person.id, name: person.name, similarity: sim }; }
    else if (sim > second) second = sim;
  }
  const sure = best.similarity >= NATIVE_RECOGNITION_THRESHOLD && best.similarity - second >= NATIVE_RECOGNITION_MARGIN;
  return sure ? best : { id: null, name: null, similarity: best.similarity };
}

function toFaceInsight(f: NativeFaceResult, imageWidth: number, imageHeight: number): FaceInsight {
  const leftEyeOpen = f.leftEyeOpenProbability ?? 1;
  const rightEyeOpen = f.rightEyeOpenProbability ?? 1;
  return {
    box: [
      f.boundingBox.left / imageWidth,
      f.boundingBox.top / imageHeight,
      f.boundingBox.width / imageWidth,
      f.boundingBox.height / imageHeight
    ],
    // ML Kit nu ofera un scor generic de incredere a detectiei in aceasta API
    // (doar probabilitati per-atribut) — 1 e un neutru sigur, nu o masuratoare.
    faceScore: 1,
    smile: f.smilingProbability ?? 0,
    eyesOpen: { left: leftEyeOpen, right: rightEyeOpen },
    isBlinking: faceBlinks({ smile: f.smilingProbability ?? 0, eyesOpen: { left: leftEyeOpen, right: rightEyeOpen } }, ML_KIT_EYE_OPEN_THRESHOLD),
    // Valori implicite "necunoscut" — recognizeFaces() (mai jos) le suprascrie
    // DUPA acest pas, per fata. `personId`/`personName` raman null cand nu e
    // nimeni inrolat; `embedding` se calculeaza oricum, pentru grupare.
    personId: null,
    personName: null,
    similarity: 0
    // emotion/eyeContact/mouthOpen/catchlight: absente intentionat —
    // ML Kit (FaceDetection) si MediaPipe (FaceMesh) sunt doi detectori
    // INDEPENDENTI, fara corespondenta garantata intre fetele gasite de
    // fiecare; vezi faceMeshGroupStats() mai jos pentru cum foloseste
    // aplicatia semnalele FaceMesh (agregate pe grup, nu per-fata).
  };
}

/**
 * Fetele unei poze, ADUSE LA ACELASI NUMITOR, oricare ar fi detectorul.
 *
 * Restul pipeline-ului nu trebuie sa stie de pe ce cale au venit: are nevoie de
 * insight-uri, de casete in pixeli pentru decupaje si de dimensiunile pe care
 * s-au masurat casetele. Vezi core/faceEngine.ts pentru cele doua cai.
 */
interface DetectedFaces {
  faces: FaceInsight[];
  /** Casetele in PIXELI, in aceeasi ordine ca `faces` — pentru cropFaceBitmap. */
  boxes: NativeFaceBoundingBox[];
  sourceWidth: number;
  sourceHeight: number;
  /**
   * Statisticile de grup ale FaceMesh, cand ele vin DE LA ACELASI detector.
   * `null` pe calea ML Kit, unde FaceMesh e un al doilea model, chemat separat.
   */
  meshStats: MeshGroupStats | null;
}

type MeshGroupStats = Pick<AnalysisRecord, 'groupGenuineSmileRatio' | 'groupAwkwardRatio' | 'avgEngagement' | 'avgEyeContact'>;

/** Calea ML Kit: casete si probabilitati de la FaceDetection, mesh separat. */
function fromMlKit(result: NativeFaceDetectionResult, fallbackWidth: number, fallbackHeight: number): DetectedFaces {
  const sourceWidth = result.imageWidth || fallbackWidth;
  const sourceHeight = result.imageHeight || fallbackHeight;
  return {
    faces: result.faces.map(f => toFaceInsight(f, sourceWidth, sourceHeight)),
    boxes: result.faces.map(f => f.boundingBox),
    sourceWidth,
    sourceHeight,
    meshStats: null
  };
}

/**
 * Calea FaceLandmarker: un singur model da tot — casete (min/max peste cele 478
 * de puncte), zambet (blendshape-uri) si ochi (EAR normalizat).
 *
 * Aici semnalele fine ajung PER FATA, nu doar ca medie pe grup: pe calea ML Kit
 * cele doua modele gasesc liste de fete care nu se pot potrivi 1:1, de unde si
 * comentariul din toFaceInsight despre emotion/eyeContact/mouthOpen lasate
 * absente. Cu un singur detector, potrivirea e chiar identitatea.
 *
 * Scara si pragul sunt cele ale build-ului WEB, nu unele noi — vezi
 * MESH_BLINK_THRESHOLD in core/faceEngine.ts.
 *
 * Fetele fara caseta (plugin mai vechi) sunt SARITE, nu presupuse la zero: o
 * caseta gresita ar strica incadrarea si decupajul de recunoastere, iar o fata
 * lipsa e o pierdere pe care restul pipeline-ului o trateaza deja.
 */
function fromLandmarker(
  result: { faces: NativeFaceMeshInsight[]; imageWidth?: number; imageHeight?: number },
  fallbackWidth: number,
  fallbackHeight: number
): DetectedFaces {
  const sourceWidth = result.imageWidth || fallbackWidth;
  const sourceHeight = result.imageHeight || fallbackHeight;
  const usable = result.faces.filter(f => f.boundingBox !== undefined);
  const faces: FaceInsight[] = usable.map(f => {
    const box = f.boundingBox!;
    return {
      box: [box.left / sourceWidth, box.top / sourceHeight, box.width / sourceWidth, box.height / sourceHeight],
      // FaceLandmarker nu intoarce un scor de detectie per fata; 1 e acelasi
      // neutru sigur ca pe calea ML Kit, nu o masuratoare.
      faceScore: 1,
      smile: f.smile,
      eyesOpen: f.eyesOpen,
      isBlinking: faceBlinks({ ...f, box: [box.left / sourceWidth, box.top / sourceHeight, box.width / sourceWidth, box.height / sourceHeight] }, MESH_BLINK_THRESHOLD), // f.pitch: privirea în jos nu e clipit
      ...(typeof f.pitch === 'number' ? { pitch: Math.round(f.pitch) } : {}),
      mouthOpen: f.mouthOpen,
      eyeContact: f.eyeContact,
      emotion: {
        happy: f.smile,
        surprise: f.emotionSurprise,
        neutral: Math.max(0, 1 - f.smile - f.emotionSurprise - f.emotionNegative),
        negative: f.emotionNegative
      },
      personId: null,
      personName: null,
      similarity: 0
    };
  });
  return {
    faces,
    boxes: usable.map(f => f.boundingBox!),
    sourceWidth,
    sourceHeight,
    meshStats: faceMeshGroupStats(usable)
  };
}

function average(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * Agrega lista de fete a FaceMesh INDEPENDENT de lista ML Kit (toFaceInsight)
 * — cele doua modele pot gasi un numar/ordine diferite de fete, deci nu
 * incercam sa le potrivim 1:1 pe fata fizica (ar necesita o euristica de
 * suprapunere casete fragila). In schimb calculam direct statisticile de grup
 * pe care AnalysisRecord chiar le consuma (groupGenuineSmileRatio etc.) —
 * FaceMeshMath.kt clasifica deja genuineSmile/awkwardExpression per fata pe
 * partea nativa, deci aici e doar agregare, nu re-implementare de formula.
 */
function faceMeshGroupStats(
  meshFaces: NativeFaceMeshInsight[]
): Pick<AnalysisRecord, 'groupGenuineSmileRatio' | 'groupAwkwardRatio' | 'avgEngagement' | 'avgEyeContact'> {
  if (meshFaces.length === 0) return {};
  return {
    groupGenuineSmileRatio: meshFaces.filter(f => f.genuineSmile).length / meshFaces.length,
    groupAwkwardRatio: meshFaces.filter(f => f.awkwardExpression).length / meshFaces.length,
    avgEngagement: average(meshFaces.map(f => f.engagement)),
    avgEyeContact: average(meshFaces.map(f => f.eyeContact).filter((v): v is number => v !== undefined))
  };
}

/**
 * Indicii MediaPipe Pose Landmarker (33 de puncte) pentru extremitati — maini/
 * incheieturi si picioare/glezne, exact partile care se "pierd" primele cand
 * cadrul taie un subiect prea aproape. Umeri/solduri/genunchi raman in afara —
 * un genunchi taiat de cadru e o alegere de compozitie obisnuita, nu un defect.
 */
const EXTREMITY_LANDMARK_INDICES = [15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32];
/** Cat de aproape de marginea cadrului (fractiune normalizata) conteaza "posibil taiat". */
const EDGE_MARGIN = 0.03;
/** Sub aceasta incredere de vizibilitate, MediaPipe considera ca probabil a EXTRAPOLAT punctul (nu l-a vazut cu-adevarat). */
const LOW_VISIBILITY_THRESHOLD = 0.5;

/**
 * true daca vreo persoana detectata pare sa aiba o mana/picior taiat de
 * marginea cadrului — combina "aproape de margine" CU "incredere scazuta",
 * fiindca multe poze au deliberat o mana/picior aproape de margine dar clar
 * vizibil (incredere mare); doar combinatia sugereaza ca MediaPipe a
 * EXTRAPOLAT punctul dincolo de cadru, semn ca partea reala a fost taiata.
 * NEVERIFICAT pe un set mare de poze reale (la fel ca alte praguri din acest
 * fisier bazate pe comportamentul documentat, nu calibrat empiric, al
 * modelului) — primul loc de recalibrat daca la testare pe device se
 * dovedeste prea sensibil/insensibil.
 */
function hasAwkwardBodyCrop(people: NativePose[]): boolean {
  for (const pose of people) {
    for (const idx of EXTREMITY_LANDMARK_INDICES) {
      const lm = pose.landmarks[idx];
      if (!lm) continue;
      const nearEdge = lm.x < EDGE_MARGIN || lm.x > 1 - EDGE_MARGIN || lm.y < EDGE_MARGIN || lm.y > 1 - EDGE_MARGIN;
      const lowConfidence = (lm.visibility ?? 1) < LOW_VISIBILITY_THRESHOLD;
      if (nearEdge && lowConfidence) return true;
    }
  }
  return false;
}

/** Doar postura, pentru o poză analizată deja fără ea (`posePending`): același model, aceeași mărime, aceeași regulă. */
export async function bodyNative(uri: string): Promise<Pick<AnalysisRecord, 'bodyCroppedAtEdge' | 'bodyWhole'>> {
  const { people } = await detectPoseNative({ uri });
  return { bodyCroppedAtEdge: hasAwkwardBodyCrop(people), bodyWhole: seenWhole(people) };
}

/**
 * Lista ML Kit nu are „om” sau „copil”: la un copil care dansează pe scenă scrie „Dance”, „Dress”, „Event”.
 * Pentru căutarea pe bucăți ajunge și un astfel de semn; nu se spune nicăieri omului.
 */
export const PEOPLE_HINT = /^(smile|hair|skin|flesh|beard|moustache|dance|performance|concert|event|party|wedding|bride|graduation|team|sitting|standing|running|dress|gown|jacket|jeans|jersey|shorts|tights)$/i;

/** Omul de pe mijlocul scenei, văzut de la mâini la glezne, cu puncte văzute, nu extrapolate. */
function seenWhole(people: NativePose[]): boolean {
  return people.length === 1 && [15, 16, 27, 28].every(i => {
    const lm = people[0].landmarks[i];
    return !!lm && (lm.visibility ?? 0) >= 0.6 && lm.x > 0 && lm.x < 1 && lm.y > 0 && lm.y < 1;
  });
}

/**
 * Ruleaza recunoasterea per-fata (vezi header-ul fisierului) si muteaza
 * FIECARE FaceInsight din `faces` in-place cu rezultatul — index-uri identice
 * cu `detected.boxes` (ambele construite din aceeasi lista de fete, in aceeasi
 * ordine, oricare ar fi detectorul). Esecul unei fete individuale
 * (timeout/eroare worker) nu intrerupe restul — acea fata ramane pur si simplu
 * neidentificata.
 */
async function recognizeFaces(
  canvas: OffscreenCanvas | ImageBitmap,
  detected: DetectedFaces,
  faces: FaceInsight[],
  recognize: (crop: ImageBitmap) => Promise<{ embedding: number[]; faceCount: number } | null>,
  knownPersons: KnownPerson[]
): Promise<void> {
  const { sourceWidth, sourceHeight } = detected;
  // CARE fete, si cate. Cu persoane inrolate: primele sase, in ordinea
  // detectorului, fiindca oricare poate fi cineva de numit. Fara nicio
  // inrolare: doar cele mai MARI doua — vezi MAX_GROUPING_FACES_PER_PHOTO.
  // Se pastreaza indicii, nu casetele: `faces[i]` se muteaza dupa pozitie.
  const indici = knownPersons.length
    ? detected.boxes.map((_, i) => i).slice(0, MAX_RECOGNIZED_FACES_PER_PHOTO)
    : detected.boxes
        .map((b, i) => ({ i, arie: b.width * b.height }))
        .sort((a, b) => b.arie - a.arie)
        .slice(0, MAX_GROUPING_FACES_PER_PHOTO)
        .map(x => x.i);
  for (const i of indici) {
    const cropPromise = cropFaceBitmap(canvas, detected.boxes[i], sourceWidth, sourceHeight);
    if (!cropPromise) continue;
    try {
      const crop = await cropPromise;
      let result: { embedding: number[]; faceCount: number } | null;
      try {
        result = await recognize(crop);
      } finally {
        crop.close();
      }
      if (!result?.embedding.length) continue;
      const face = faces[i];
      // Ochii închiși (de obicei și cap întors, ca la un sărut) dau o amprentă nesigură:
      // fața nu primește nume automat, dar amprenta rămâne pentru grupare (raportat cu captură).
      const match = face.isBlinking ? { id: null, name: null, similarity: 0 } : matchKnownPerson(result.embedding, knownPersons);
      face.embedding = result.embedding;
      face.personId = match.id;
      face.personName = match.name;
      face.similarity = Math.round(match.similarity * 100) / 100;
    } catch (err) {
      console.error('Recunoastere faciala nativa esuata pentru o fata (continuam cu restul):', err);
    }
  }
}

export async function analyzeNative(
  photoId: string,
  bitmap: ImageBitmap,
  recognize?: (crop: ImageBitmap) => Promise<{ embedding: number[]; faceCount: number } | null>,
  knownPersons?: KnownPerson[],
  /**
   * content:// al pozei din galerie, cand exista. Cu el, partea nativa citeste
   * imaginea singura si NIMIC nu mai trece peste punte: fara codare JPEG in JS,
   * fara base64, fara MB de JSON — de 4-7 ori per poza. Absent (selector de
   * fisiere, RAW decodat in JS) = calea veche, cu blob, neschimbata.
   */
  mediaUri?: string,
  /**
   * skipOcr: hârtia recunoscută deja din prima trecere (bonuri, documente) nu mai așteaptă
   * citirea textului aici — o face trecerea de după citire (clipBackfill.deepPass). Raportat:
   * ~8 poze/min pe un șir de bonuri, cu OCR de până la 10 s pe poză.
   *
   * skipPose: la prima privire, postura (un model MediaPipe întreg per poză cu
   * oameni, pentru un singur semnal mic — corp tăiat de margine) iese din calea
   * critică; analiza se întoarce cu `posePending`, iar semnalul se completează
   * în fundal, după prima privire (vezi importPipeline). Măsurarea primei
   * priviri, B3.
   *
   * skipTiles: la prima privire, căutarea de fețe pe bucăți 3×3 (9 detecții
   * secvențiale + a doua trecere ImageAnalysis, cel mai mare cost singular per
   * poză de grup) e amânată la fel: rămâne detecția pe cadrul întreg, analiza
   * se întoarce cu `tilesPending`, iar bucățile rulează în fundal și
   * actualizează rezultatul. Numărul de bucăți NU se reduce — 2×2 pierde
   * fețe la cusături. Măsurarea primei priviri, B2(a).
   */
  opts?: { skipOcr?: boolean; skipPose?: boolean; skipTiles?: boolean }
): Promise<AnalysisRecord> {
  /** Cap-coada, ca sa se poata scadea prep/valuri/assemble — vezi core/stageTiming.ts. */
  const bodyStart = performance.now();
  const imageWidth = bitmap.width;
  const imageHeight = bitmap.height;
  /**
   * Canvas-ul la REZOLUTIE PLINA, construit doar cand chiar il cere cineva.
   *
   * Se construia pe fiecare poza, neconditionat, pe firul principal — un
   * OffscreenCanvas cat imaginea intreaga, plus un drawImage complet. Iar pe
   * calea cu URI de galerie (adica pe Android, calea normala) el are exact doi
   * clienti: decupajele de fata pentru recunoastere si blob-ul pentru OCR. Fara
   * nicio persoana inrolata, recunoasterea nu ruleaza deloc, iar OCR-ul citeste
   * direct din URI — deci canvas-ul se construia si se arunca, pe fiecare poza
   * din lot.
   *
   * `faces.length` inca nu se stie aici, deci conditia ramane mai larga decat
   * folosinta reala: pe o poza fara nicio fata se construieste degeaba.
   *
   * Scutirea de dinainte — "fara nimeni inrolat nu ruleaza recunoasterea, deci
   * nu trebuie canvas" — a picat odata cu poarta de la recunoastere: acum
   * embedding-urile faciale se calculeaza si fara inrolari, fiindca gruparea
   * are nevoie de ele ca sa poata spune "acelasi om". Deci canvas-ul revine pe
   * calea cu URI, si e cronometrat ('canvas') tocmai ca sa se vada cat costa.
   */
  // Cu URI de galerie (calea normală pe telefon) nu se mai construiește deloc: decupajele de
  // față se iau direct din bitmap-ul deja decodat. Desenul complet pe canvas, pe firul
  // principal, ținea ecranul pe loc ~1 s la fiecare poză (măsurat pe telefon, raportul
  // de blocaje din 12 nov.: toate blocajele erau în „analiză”, câte ~1 s).
  const needsFullCanvas = !mediaUri;
  const canvas = needsFullCanvas ? timedSync('canvas', () => drawToCanvas(bitmap)) : undefined;
  if (canvas) bitmap.close();
  /** Din ce se decupează fețele: canvas-ul, când există, altfel bitmap-ul (închis după recunoaștere). */
  const cropSource: OffscreenCanvas | ImageBitmap = canvas ?? bitmap;
  let bitmapReleased = !!canvas;
  const releaseBitmap = () => { if (!bitmapReleased) { bitmapReleased = true; bitmap.close(); } };
  /** Canvas-ul, acolo unde codul stie deja ca `needsFullCanvas` a fost adevarat. */
  const requireCanvas = (): OffscreenCanvas => {
    if (!canvas) throw new Error('Canvas-ul la rezolutie plina a fost cerut fara sa fi fost pregatit (analiza nativa).');
    return canvas;
  };
  // Cu URI, nu codam nimic: partea nativa decodeaza o singura data si
  // refoloseste acelasi bitmap pentru toate modelele. Fara URI, blob-ul MIC
  // merge la toate modelele, iar cel mare se genereaza doar daca ajungem la OCR.
  const source: NativeImageSource = mediaUri ? { uri: mediaUri } : { blob: await canvasToModelBlob(requireCanvas()) };

  // ── Etapa 1: tot ce nu depinde de nimic, deodata ────────────────────────
  // Aceste trei modele nu au nevoie unul de rezultatul altuia: ImageAnalysis
  // isi face propria detectie de fete (vezi ImageAnalysisPlugin.kt), iar
  // etichetele de scena nu depind de fete deloc. Erau totusi asteptate strict
  // unul dupa altul, deci timpul per poza era SUMA celor 7 modele, nu maximul
  // lor — cu tot ce inseamna asta pe un lot de 400 de poze.
  //
  // Nu multiplica presiunea pe device necontrolat: numarul de poze in zbor
  // ramane plafonat de nativeAnalysisConcurrency() (workerPool.ts), iar toate
  // apelurile pentru aceeasi poza refolosesc UN singur bitmap decodat — vezi
  // decodeUriCached in BitmapUtils.kt, care de-dublica acum si decodarile
  // pornite simultan, exact cazul creat de paralelizarea de aici.
  //
  // De cand fiecare plugin are firul lui (PluginWork.kt), cele trei chiar
  // ruleaza in paralel; pana atunci se asezau la coada pe firul unic al puntii,
  // oricat de paralel le pornea codul de aici. Plafonul de sus ramane acelasi,
  // NESCHIMBAT si nemasurat inca pe telefon: fiecare model ramane serializat cu
  // el insusi (un fir per plugin), deci numarul de inferente simultane e
  // marginit de numarul de plugin-uri, nu de numarul de poze in zbor.
  // Cronometrat ca timp de PERETE, nu ca suma: cele trei pleaca deodata, iar o
  // suma ar numara acelasi timp de trei ori. Vezi 'nativeModels' in
  // core/stageTiming.ts pentru scaderea care iese din el.
  // CARE detector raspunde la "cine e in cadru" — vezi core/faceEngine.ts.
  // 'landmarker' scoate cu totul apelul ML Kit (masurat la 33% din timpul unei
  // poze) si aduce semnalele fine per fata, nu doar ca medie pe grup.
  const faceEngine: FaceEngine = readFaceEngine();
  // Fețe găsite, dar toate mici: lângă ele rămân des altele nevăzute (o familie la brad: 2 din 4).
  // Se caută și pe patru bucăți, înainte de restul modelelor, ca ele să primească toate fețele.
  // La prima privire se amână, ca și căutarea pe bucăți de mai jos.
  let groupSkipped = false;
  let facesSearched: 2 | 3 | undefined;
  const meshWithGroup = async (): Promise<NativeFaceMeshResult> => {
    const whole = await analyzeFaceMeshNative(source);
    if (!facesMayBeMissing(whole)) return whole;
    if (opts?.skipTiles) { groupSkipped = true; return whole; }
    return analyzeFaceMeshNative(source, { grid: 2 }).then(more => { facesSearched = 2; return mergeFaceMesh(whole, more); }).catch(() => whole);
  };
  const faceProbe = faceEngine === 'landmarker'
    ? timed('mFaceMesh', () => meshWithGroup()).then(r => fromLandmarker(r, imageWidth, imageHeight))
    : timed('mFaceDetect', () => detectFacesNative(source)).then(r => fromMlKit(r, imageWidth, imageHeight));

  record('nativePrep', performance.now() - bodyStart);
  // Cu aplicația pe ecran (citirea din fundal), modelele unei poze rulează PE RÂND, nu
  // deodată: 3–4 modele în paralel, fiecare cu firele lui, sufocau procesorul și ecranul
  // îngheța ~1 s, în rafale (raportul de blocaje, 12 nov.: câte 5–7 blocaje în aceeași
  // secundă, toate peste FaceMesh+Labels+ImageAnalysis+OCR+Pose). Cu ecranul stins, în paralel.
  const serial = modelsSerial();
  const labelsFn = () => timed('mLabels', () => labelImageNative(source));
  const labelsPromise = serial ? null : labelsFn();
  // CLIP NU mai rulează aici: concura cu modelele importului pe procesor și
  // încetinea importul. Trece imediat după import, în fundal (lumin/clipBackfill.ts).
  const clipPromise = Promise.resolve(null as Awaited<ReturnType<typeof clipAnalyze>>);
  let detected = await faceProbe;
  const boxes = detected.faces.map(f => ({ x: f.box[0], y: f.box[1], w: f.box[2], h: f.box[3] }));
  const [firstImageAnalysis, labelResult] = await timed('nativeModels', async () => {
    if (!labelsPromise) {
      const ia = await timed('mImageAnalysis', () => analyzeImageNative(source, boxes));
      return [ia, await labelsFn()] as [typeof ia, Awaited<ReturnType<typeof labelsFn>>];
    }
    return Promise.all([timed('mImageAnalysis', () => analyzeImageNative(source, boxes)), labelsPromise]);
  });

  // Acelasi tipar de deduplicare ca faceAnalysis.worker.ts: [...new Set(...)].
  const mlkitTags = [...new Set(labelResult.labels.map(l => l.label))];
  // Fețe prea mici pentru detector (oameni în picioare, în cadru întreg): etichetele văd oameni,
  // detectorul — făcut pentru fețe apropiate — n-a găsit niciuna. Se caută din nou pe bucăți mărite,
  // la rezoluție mai mare (raportat: doi copii cu Moș Crăciun, „nu li se văd fețele”, scor 45).
  // La prima privire (skipTiles) căutarea pe bucăți e amânată în fundal: condiția ei
  // se reține ca `tilesPending` pe rezultat, nu se pierde.
  const tilesDue = faceEngine === 'landmarker' && !detected.faces.length && !!source.uri && mlkitTags.some(t => PEOPLE_TAG.test(t) || PEOPLE_HINT.test(t));
  const tilesSkipped = groupSkipped || (tilesDue && !!opts?.skipTiles);
  let imageAnalysis = firstImageAnalysis;
  if (tilesDue && !opts?.skipTiles) {
    const far = { uri: source.uri!, maxSide: 1280 };
    const retry = await timed('mFaceMesh', async () => {
      const near = await analyzeFaceMeshNative(far, { grid: 2 });
      const all = mergeFaceMesh(near, await analyzeFaceMeshNative(far, { grid: 3 }));
      facesSearched = 3;
      return all;
    }).then(r => fromLandmarker(r, imageWidth, imageHeight)).catch(() => null);
    if (retry?.faces.length) {
      detected = retry;
      const tiledBoxes = retry.faces.map(f => ({ x: f.box[0], y: f.box[1], w: f.box[2], h: f.box[3] }));
      imageAnalysis = await timed('mImageAnalysis', () => analyzeImageNative(source, tiledBoxes));
    }
  }
  const faces = detected.faces;
  const clip = await clipPromise;
  const sceneTags = clip ? refineTags(mlkitTags, clip.embedding) : mlkitTags;

  // ── Etapa 2: tot ce depinde doar de cate fete s-au gasit, iarasi deodata ──
  // Recunoasterea persoanelor merge in acelasi val: ruleaza pe worker-ul
  // Human.js (serializat separat), deci nu concureaza cu modelele native, dar
  // asteptata la rand ii adauga latenta la fiecare poza fara niciun motiv.
  // E singura care MUTA ceva in `faces` (personId/personName), asa ca o
  // asteptam inainte sa numaram cunoscutii/strainii mai jos.
  // Cronometrata separat: recunoasterea ruleaza serializat pe worker-ul
  // Human.js si era, pana la auditul motoarelor, singura bucata mare din
  // analiza fara niciun cronometru — adica primul suspect pentru cele doua
  // treimi de timp nemasurat. Se masoara de la pornire pana la rezultat, nu
  // doar `await`-ul de la sfarsit: ruleaza in paralel cu etapa 2, deci timpul
  // petrecut in ultimul await ar raporta aproape zero.
  //
  // NU MAI CERE PERSOANE INROLATE, si asta e o schimbare de cost, luata cu
  // masuratoarea de fata.
  //
  // Poarta era `knownPersons?.length` — logica pentru NUMIT pe cineva: fara
  // nicio referinta, n-ai cu ce compara, deci nu rula. Corect pentru nume,
  // gresit pentru SERII: gruparea nu intreaba "cine e?", ci "e acelasi om ca
  // in cadrul de alaturi?" — o comparatie intre doua poze, care n-are nevoie
  // de nicio referinta inrolata.
  //
  // Consecinta, masurata pe un import de 200 de poze: din 143 de perechi
  // ajunse in fereastra de moment, ZERO au fost judecate dupa fete. Semnalul
  // de identitate lipsea cu totul, iar in locul lui raspundea embedding-ul de
  // continut — care spune "ce fel de scena e", nu "e acelasi om" (108 din 138
  // de respingeri au picat cu peste 0.25 sub prag).
  //
  // Embedding-urile raman pe telefon, ca si pana acum, si aduc pe deasupra
  // numirea retroactiva: cand omul inroleaza pe cineva mai tarziu, pozele
  // vechi au deja cu ce fi comparate (vezi RETROACTIVE_MATCH_THRESHOLD in
  // state/store.ts).
  //
  // Costul e REAL si nemasurat inca pe telefon: un canvas la rezolutie plina
  // per poza cu fete, plus un apel de recunoastere per fata pe worker-ul
  // Human.js. De-aia cronometrele de mai jos ('recognition') si de la canvas
  // ('canvas') raman aprinse si ies in Statistici: daca pretul nu merita,
  // se vede in cifre, nu se banuieste.
  const recognitionStart = performance.now();
  const recognition = recognize && faces.length > 0
    ? recognizeFaces(cropSource, detected, faces, recognize, knownPersons ?? [])
        .finally(() => { record('recognition', performance.now() - recognitionStart); releaseBitmap(); })
    : Promise.resolve().then(releaseBitmap);

  // CAND rulam OCR. Doua conditii, si a doua a fost gresita de doua ori.
  //
  // Prima varianta cerea `sceneTags.length === 0` — nicio eticheta deloc. Un
  // document fotografiat primeste insa aproape mereu o eticheta, deci OCR nu
  // rula niciodata pe cazul pentru care fusese construit.
  //
  // A doua varianta (reparatia de la audit) a inlocuit-o cu
  // `!pickFolderSceneTag(sceneTags)`, si comentariul de aici sustinea ca lista
  // NON_FOLDER_SCENE_TAGS contine "Text", "Photography", "Paper". Contine
  // primele doua. NU contine "paper" — verificat. Deci pentru un panou de
  // pluta plin de bonuri, ML Kit intoarce "Paper" ca eticheta de top,
  // pickFolderSceneTag o accepta drept subiect concret, OCR-ul e SARIT, iar
  // hasNoRecognizableSubject nu mai are ce semnal sa citeasca. Bug raportat cu
  // captura: panoul cu bonuri, scor 98, aprobat automat cu bifa verde.
  //
  // Cauza de fond e ca ambele variante intreaba "nu s-a recunoscut nimic?".
  // Un document CHIAR se recunoaste — ca hartie. A doua conditie, de acum,
  // intreaba si invers: daca s-a recunoscut ceva si acel ceva e un lucru
  // fabricat (hartie, bon, ambalaj, aparat), atunci merita citit textul.
  //
  // PORNESTE ODATA CU VALUL 2, nu dupa el.
  //
  // OCR nu depinde de nimic din valul 2: se decide din `faces` si `sceneTags`,
  // amandoua venite din valul 1. Statea totusi dupa, cu `await`, deci pe pozele
  // unde se aprinde isi adauga intreg timpul la coada — masurat 1,4s de obicei
  // (2,7s in cel mai rau caz), pe 49 de poze din 200. Acum se suprapune cu
  // valul 2, care oricum e cel ieftin.
  //
  // Nu se schimba NICIUN semnal: acelasi model, aceeasi rezolutie, acelasi
  // declansator. Doar nu mai asteapta degeaba.
  //
  // OCR cere rezolutie PLINA: e singurul model din lant care chiar depinde de
  // pixeli (text mic pe un buletin/o captura de ecran), si ruleaza rar. Cu URI
  // cerem doar o latura mai mare — tot fara nimic peste punte. Declansatorul
  // nou nu-l face sa ruleze pe peisaje, animale sau mancare: niciunul n-are
  // etichete de lucru fabricat.
  // Se pastreaza si CUVINTELE, nu doar cat la suta din cadru acopera. Erau
  // aruncate: OCR-ul rula, iar din tot ce citea se folosea o singura cifra.
  // Vezi core/photoText.ts — cuvintele alea sunt exact ce face pozele astea
  // gasibile mai tarziu ("bonul de la service", "parola de wifi").
  //
  // ...si cu un plafon al lui, sub cel al pozei. Vezi NATIVE_OCR_TIMEOUT_MS:
  // fara el, o singura citire de text lunga trecea poza intreaga peste
  // ANALYZE_TIMEOUT_MS si o pierdea cu tot ce se calculase deja.
  // Postura era datorată, dar e amânată (skipPose)? Atunci rezultatul se marchează
  // `posePending`, ca trecerea de fundal să știe exact ce are de completat.
  const poseDue = faces.length > 0 && !lowMemoryDevice();
  const poseSkipped = poseDue && !!opts?.skipPose;
  const ocrFn = () => !opts?.skipOcr && faces.length === 0
    && (!pickFolderSceneTag(sceneTags) || hasManufacturedTag(sceneTags))
    ? cuPlafon(
        timed('mOcr', async () => detectTextNative(
          mediaUri
            ? { uri: mediaUri, maxSide: NATIVE_OCR_MAX_SIDE }
            : { blob: await canvasToBlob(requireCanvas()) }
        )),
        NATIVE_OCR_TIMEOUT_MS
      )
    : Promise.resolve(undefined);
  const ocrPromise = serial ? null : ocrFn();

  // Peretele acopera acum si OCR-ul, fiindca ruleaza in acelasi timp cu valul
  // 2 — o suma i-ar numara de doua ori suprapunerea.
  const stage2 = () => [
    // FaceMesh e sarit complet cand nu exista fete — nu are ce agrega, si evita
    // un apel MediaPipe intreg (cel mai greu dintre cele 5) fara niciun beneficiu.
    // Pe calea 'landmarker' statisticile de grup vin din ACELASI rezultat, deci
    // nu se mai cheama nimic aici. Pe calea ML Kit, FaceMesh ramane al doilea
    // model, sarit complet cand nu exista fete — n-are ce agrega, si evita un
    // apel MediaPipe intreg (cel mai greu dintre cele 5) fara niciun beneficiu.
    () => detected.meshStats !== null
      ? Promise.resolve(detected.meshStats)
      : faces.length > 0
        ? timed('mFaceMesh', () => analyzeFaceMeshNative(source)).then(r => faceMeshGroupStats(r.faces))
        : Promise.resolve({}),
    // Embedding general de similaritate — vezi AnalysisRecord.imageEmbedding.
    //
    // AICI S-A INTORS O SCHIMBARE, PE MASURATOARE, NU PE GUST.
    //
    // Conditia fusese largita la "si cand exista fete, dar nu si dovada
    // faciala", fiindca embedding-urile FACIALE se calculeaza doar cu cel
    // putin o persoana INROLATA (vezi `recognize` in workerPool.analyze), deci
    // fara nimeni inrolat o poza cu fete ramanea fara NICIUN semnal de subiect.
    // Diagnosticul acela era corect. Reparatia, nu.
    //
    // Ce a aratat importul de 200 de poze cu numaratoarea de benzi pornita
    // (vezi DovadaBanda in hashCompare.worker.ts): din 143 de perechi ajunse in
    // fereastra de moment, 138 tot au picat, iar 108 dintre ele au picat cu
    // PESTE 0.25 sub prag. Doar 9 erau la mai putin de 0.10. Adica nu pragul e
    // prost calibrat: embedding-ul de CONTINUT (MobileNetV3 pe ImageNet)
    // raspunde la "ce fel de scena e asta", nu la "e acelasi om". Doi frati
    // fotografiati la un minut distanta, cu cadrul mutat, sunt pentru el doua
    // scene diferite — si chiar sunt, ca scene.
    //
    // Pretul masurat pentru cele 5 perechi castigate: importul a trecut de la
    // 4m54s la 6m37s pe aceleasi 200 de poze. ~140ms per poza pentru un semnal
    // care, pe poze cu oameni, raspunde la alta intrebare decat cea pusa.
    //
    // Deci ramane unde a fost si unde chiar functioneaza: pe cadrele FARA
    // oameni (peisaje, obiecte, animale), unde nu exista alta a doua opinie si
    // unde "aceeasi scena" CHIAR e intrebarea corecta. Pentru pozele cu fete,
    // raspunsul e semnalul de identitate, nu unul de continut — si acela e o
    // discutie separata, cu alt cost.
    () => faces.length === 0
      ? timed('mEmbed', () => embedImageNative(source)).then(r => r.embedding)
      : Promise.resolve(undefined),
    // Postura — vezi AnalysisRecord.bodyCroppedAtEdge: doar cand exista fete
    // (postura n-are subiect de verificat pe un peisaj/obiect).
    // Pe telefoanele slabe (4 GB sau mai puțin), fără postură la prima analiză: un model
    // MediaPipe întreg per poză cu oameni, pentru un singur semnal mic (corp tăiat de margine).
    // La prima privire (skipPose) e amânată la fel, pe orice telefon: vezi poseSkipped.
    () => poseDue && !opts?.skipPose
      ? timed('mPose', () => detectPoseNative(source)).then(r => ({ cropped: hasAwkwardBodyCrop(r.people), whole: seenWhole(r.people) }))
      : Promise.resolve(undefined)
  ] as const;
  const [[meshStats, imageEmbedding, body], ocr] = await timed('nativeModels', async () => {
    const [mesh, embed, pose] = stage2();
    if (!ocrPromise) {
      const a = await mesh(); const b = await embed(); const c = await pose();
      return [[a, b, c], await ocrFn()] as const;
    }
    return Promise.all([Promise.all([mesh(), embed(), pose()]), ocrPromise]);
  });

  const textCoverage = ocr?.textCoverage;
  const ocrText = ocr ? photoTextFromBlocks(ocr.blocks) : undefined;

  // Recunoasterea a rulat in paralel cu etapa 2; abia acum avem voie sa numaram
  // cunoscutii/strainii, fiindca ea e cea care completeaza personId pe fete.
  await recognition;

  /** De aici incolo e doar JS de asamblare — vezi 'nativeAssemble' in core/stageTiming.ts. */
  const assembleStart = performance.now();
  const sceneType = classifyScene(faces, imageWidth, imageHeight);

  const inregistrare: AnalysisRecord = {
    photoId,
    faces,
    faceCount: faces.length,
    // Ramane 0/faceCount daca recognize/knownPersons n-au fost date (web nu
    // ajunge niciodata aici; native fara nicio persoana inrolata) — altfel
    // reflecta rezultatul real al recognizeFaces() de mai sus.
    knownFaceCount: faces.filter(f => f.personId).length,
    strangerCount: faces.filter(f => !f.personId).length,
    bestSmile: faces.length ? Math.max(...faces.map(f => f.smile)) : 0,
    // Acelasi calcul ca faceAnalysis.worker.ts:1121 (web) — omis din portarea
    // initiala pe native (bug real depistat de audit), lasand ContextEngine
    // (PRIOR_WEIGHTS.groupSmileRatio) si groupSelection.ts sa foloseasca mereu
    // valoarea neutra 0.5 in loc de fractia reala de fete care zambesc.
    groupSmileRatio: faces.length ? faces.filter(f => f.smile >= GROUP_SMILE_THRESHOLD).length / faces.length : undefined,
    // Fețele mici din fundal nu decid; râsul nu e clipit (core/blinkVerdict.ts).
    allEyesOpen: eyesOpenFromFlags(faces),
    // Și cât din grupul principal are ochii deschiși — pentru alegerea cadrului din rafală.
    ...(() => {
      const main = faces.length > 1 ? mainFaces(faces) : [];
      return main.length ? { mainEyesOpenRatio: main.filter(f => !f.isBlinking).length / main.length } : {};
    })(),
    sceneType,
    aiScore: 0, // completat ulterior de ContextEngine.predict() in importPipeline.ts, la fel ca pe web
    analyzedAt: Date.now(),
    faceEngine,
    ...imageAnalysis,
    ...meshStats,
    ...(sceneTags.length ? { sceneTags } : {}),
    ...(clip ? { aesthetic: clip.aesthetic, clipEmbedding: clip.embedding, clipQuality: clip.quality } : {}),
    ...(textCoverage !== undefined ? { textCoverage } : {}),
    ...(ocrText !== undefined ? { ocrText } : {}),
    ...(imageEmbedding ? { imageEmbedding } : {}),
    ...(body ? { bodyCroppedAtEdge: body.cropped, bodyWhole: body.whole } : {}),
    ...(poseSkipped ? { posePending: true } : {}),
    measured: MEASURE_VERSION,
    ...(facesSearched ? { facesSearched } : {}),
    ...(tilesSkipped ? { tilesPending: true } : {})
  };
  record('nativeAssemble', performance.now() - assembleStart);
  return inregistrare;
}

/**
 * Cine decide dacă modelele unei poze rulează pe rând (vezi `serial` în analiză). Pus de
 * workerPool.ts: pe rând cât citirea din fundal rulează cu aplicația pe ecran.
 */
let serialDecider: () => boolean = () => false;
export function setModelsSerial(fn: () => boolean): void { serialDecider = fn; }
/** Memoria raportată de WebView (navigator.deviceMemory, plafonată la 8): 4 GB sau mai puțin. */
export function lowMemoryDevice(): boolean {
  const mem = (globalThis.navigator as Navigator & { deviceMemory?: number } | undefined)?.deviceMemory;
  return typeof mem === 'number' && mem <= 4;
}
function modelsSerial(): boolean { try { return serialDecider(); } catch { return false; } }
