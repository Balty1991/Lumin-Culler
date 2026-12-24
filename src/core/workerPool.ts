/**
 * core/workerPool.ts
 * Pool de Web Workers pentru analiza ML. Firul principal doar decodează
 * imaginile și transferă ImageBitmap-uri (zero-copy); inferența rulează
 * exclusiv aici, pe N-1 nuclee.
 *
 * Pe Android nativ (Capacitor), acest pool NU mai porneste deloc workeri
 * Human.js pentru analiza normala — foloseste in schimb core/nativeAnalysis.ts
 * (5 plugin-uri Kotlin/ML Kit/MediaPipe deja dovedite pe device real). Vezi
 * `nativeMode` mai jos. Singura exceptie: computeEnrollmentEmbedding()
 * ("Persoane cunoscute") tot are nevoie de Human.js (recunoasterea nu exista
 * inca pe native) — porneste UN worker real, lazy, doar la prima folosire.
 */
import { processKeptAwake, setNativeAnalysisFocus } from './backgroundAnalysis';
import * as Comlink from 'comlink';
import { clearInFlight, markInFlight } from './crashGuard';
import { setJankContext } from './jankLog';
import { Capacitor } from '@capacitor/core';
import type { FaceAnalysisAPI, LeanFaceMode } from '../workers/faceAnalysis.worker';
import type { AnalysisRecord, KnownPerson } from './db';
import { readEconomicMode } from './performanceSettings';
import { record } from './stageTiming';
import { ANDROID_IDENTITY_EMBEDDINGS } from './faceEngine';
import { selectActivePersons } from './activePersons';
import { writeLastModelLoadMs } from './modelLoadTiming';
import { analyzeNative, setModelsSerial, bodyCroppedNative } from './nativeAnalysis';
import { watchThermalStatus, thermalConcurrencyCap } from './thermalStatus';
import { setUiHeldProbe } from './userIdle';

interface Slot {
  worker: Worker;
  api: Comlink.Remote<FaceAnalysisAPI>;
  busy: boolean;
  /**
   * Cu ce configuratie a fost pornit worker-ul asta.
   *
   * Se tine minte ca sa poata fi REPORNIT la fel. Fara ea, `respawnSlot` cerea
   * mereu configuratia completa: un singur timeout la inrolare inlocuia
   * worker-ul slab cu unul care incearca sa incarce mesh, iris, emotie si
   * CenterNet — modele pe care pachetul Android nici nu le mai contine (vezi
   * src/androidModels.test.ts). Adica o inrolare care intarzie o data ramanea
   * stricata pentru tot restul sesiunii.
   */
  leanMode?: LeanFaceMode;
}

// 60s -> 90s -> 150s: primul worker parcurge acum o cascada WebGPU(6s)->WebGL(20s)->CPU
// (fara timeout propriu — ultimul refugiu, vezi faceAnalysis.worker.ts) inainte
// sa se stabileasca definitiv pe un backend; pe hardware slab, warmup-ul complet
// pe CPU pur (fara acceleratie GPU) pentru intregul set de modele (fata+iris+
// emotie+centernet) poate depasi singur bugetul disponibil, ceea ce ar respinge
// acest timeout EXACT cand cascada de mai jos e pe cale sa reuseasca (doar mai
// incet) — o eroare "Incarcarea a durat prea mult" tocmai atunci cand device-ul
// aproape terminase legitim. Bug real raportat de utilizator (Xiaomi 15T,
// WebGL blocklist-uit pe acel device — vezi comentariul din
// faceAnalysis.worker.ts despre Xiaomi Browser): esecul cadea exact la 90s,
// adica exact bugetul vechi, in timp ce refugiul CPU inca lucra legitim.
const MODEL_INIT_TIMEOUT_MS = 150000;
/**
 * O poza problematica (rezolutie extrema, pixeli corupti care duc inferenta
 * TF.js intr-un caz patologic etc.) poate bloca WORKER-ul la infinit — nu
 * doar main thread-ul. Fara acest timeout, un singur fisier "prost" inghetat
 * tot importul pentru totdeauna, exact simptomul raportat: bara de progres
 * ramane blocata la "N/total" fara sa mai avanseze vreodata. Folosit si pentru
 * lantul de 5 apeluri native secventiale (core/nativeAnalysis.ts) — modelele
 * native sunt in general mult mai rapide decat Human.js, deci acelasi buget
 * ramane confortabil.
 */
const ANALYZE_TIMEOUT_MS = 40000;

/**
 * human.load() foloseste fetch() fara timeout implicit — pe o retea mobila
 * instabila, o conexiune care doar "atarna" (nu esueaza niciodata explicit)
 * bloca tot importul la infinit, cu bara de progres inghetata la "0/N" si
 * nicio eroare vizibila. Cu timeout, o retea proasta devine un esec CONCRET,
 * pe care runImport (state/store.ts) il poate afisa si din care utilizatorul
 * se poate recupera (reincearca), in loc sa ramana blocat.
 */
/**
 * @param onAbandoned Chemat cand promisiunea originala se aseaza DUPA ce
 *   timeout-ul a castigat deja cursa — adica exact cand rezultatul ei nu mai
 *   ajunge la niciun apelant.
 *
 *   Bug real gasit de auditul QA (scurgere de memorie): un timeout nu ANULEAZA
 *   promisiunea de dedesubt, doar inceteaza sa o astepte. Pentru majoritatea
 *   apelurilor de aici (Comlink, pickere) valoarea intarziata e inofensiva —
 *   dar `createImageBitmap` intoarce un ImageBitmap, o resursa care trebuie
 *   inchisa EXPLICIT (close()) si care, la 2048px, tine ~16 MB de memorie
 *   GPU/CPU. Fara acest carlig, fiecare decodare care depaseste bugetul de 30s
 *   (decodari lente pe WebView mobil sub presiune — exact conditiile in care
 *   timeout-ul chiar se declanseaza) lasa in urma un bitmap pe care nimeni nu-l
 *   mai inchide vreodata. Pe un import mare, esecurile se aduna, si fiecare
 *   scurgere face urmatoarea decodare si mai lenta — deci si mai probabil sa
 *   depaseasca timeout-ul: exact spirala de OOM pe care timeout-ul incerca s-o
 *   previna.
 */
/**
 * Cat de des isi numara plafonul timpul scurs, si cat are voie sa recupereze
 * dintr-un singur tic.
 *
 * DE CE NU MAI E UN SINGUR setTimeout. Raportat de utilizator, de doua ori: "6
 * din 72 poze nu au putut fi procesate", pe o versiune care AVEA deja plafonul
 * pentru OCR — deci nu OCR-ul le omora. In acelasi import, analiza se oprea de
 * fiecare data cand omul trecea in alta aplicatie si repornea cand se intorcea.
 *
 * Cele doua sunt acelasi lucru. Un `setTimeout(40s)` masoara timpul CEASULUI,
 * nu timpul LUCRAT. Cat telefonul tine aplicatia inghetata, pozele aflate in
 * lucru nu executa nicio instructiune — dar plafonul lor curge mai departe.
 * Omul statea doua minute in altceva, se intorcea, si gasea pozele din mana
 * moarte cu "Analiza acestei fotografii a durat prea mult". Nu durase: fusese
 * oprita. Cu cat statea mai mult in alta aplicatie, cu atat pierdea mai multe —
 * si exact asta s-a vazut, 3 din 86 intai, apoi 6 din 72.
 *
 * Un tic care soseste mult mai tarziu decat era programat e dovada ca procesul
 * a stat oprit. Atunci se numara doar cat era programat, nu cat arata ceasul.
 * Plafonul redevine ce trebuia sa fie de la inceput: "operatia asta a lucrat
 * prea mult", nu "a trecut prea mult timp prin lume".
 *
 * Recuperarea e marginita, nu zero: daca sistemul doar RARESTE ticurile in loc
 * sa le opreasca (throttling de pagina ascunsa), trei pasi pe tic tin plafonul
 * functional, doar mai ingaduitor. O poza chiar blocata tot moare, doar mai
 * tarziu — ordinea buna a greselilor.
 */
const PAS_PLAFON_MS = 1000;
const SALT_MAXIM_PASI = 3;

export function withTimeout<T>(promise: Promise<T>, ms: number, message: string, onAbandoned?: (value: T) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    let timedOut = false;
    // Plafoanele scurte (teste, pasi mici) isi pastreaza precizia: pasul nu
    // poate fi mai mare decat plafonul insusi.
    const pas = Math.max(1, Math.min(ms, PAS_PLAFON_MS));
    let lucrat = 0;
    let ultimul = Date.now();
    const ceas = setInterval(() => {
      const acum = Date.now();
      // Cel putin un pas — ticul chiar a sosit, deci atata s-a scurs. Cel mult
      // trei — restul e timp in care nu s-a executat nimic.
      // Cu serviciul din fundal pornit procesul nu e înghețat: ticul întârziat e doar rărit,
      // deci se numără tot timpul scurs (altfel un plafon de 40 s ajungea la ~14 min).
      lucrat += Math.min(Math.max(acum - ultimul, pas), processKeptAwake() ? Infinity : pas * SALT_MAXIM_PASI);
      ultimul = acum;
      if (lucrat < ms) return;
      clearInterval(ceas);
      timedOut = true;
      reject(new Error(message));
    }, pas);
    promise.then(
      v => {
        clearInterval(ceas);
        if (timedOut) { try { onAbandoned?.(v); } catch { /* curatenie best-effort, nu are ce raporta */ } return; }
        resolve(v);
      },
      e => { clearInterval(ceas); if (!timedOut) reject(e); }
    );
  });
}

/**
 * Cate slot-uri (workeri Human.js/TFJS in paralel) sa porneasca — un compromis
 * intre viteza (mai multi workeri = import mai rapid) si presiunea de RAM
 * (fiecare worker isi incarca propria instanta completa de modele). Pe un
 * Honor 8X cu 4GB RAM, 4 workeri simultan a dus la un crash real raportat de
 * utilizator; pe telefoane cu mult RAM (8GB+), plafonul fix de 4 lasa viteza
 * pe masa fara niciun motiv. `navigator.deviceMemory` (doar Chromium; undefined
 * pe Firefox/Safari) da o estimare aproximativa, rotunjita la puteri ale lui 2.
 * Folosita doar pe web/PWA — pe Android nativ, init() nu mai ajunge aici deloc.
 */
export function computeWorkerCount(cores: number, deviceMemoryGB: number | undefined): number {
  const coreBudget = Math.max(1, cores - 1);
  if (deviceMemoryGB === undefined) return Math.min(4, coreBudget);
  if (deviceMemoryGB <= 4) return 1; // acelasi prag ca prabusirea reala pe 4GB RAM
  if (deviceMemoryGB <= 6) return Math.min(4, coreBudget);
  return Math.min(6, coreBudget); // 8GB+: putem impinge peste plafonul vechi de 4
}

function deviceMemoryGB(): number | undefined {
  return (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
}

/**
 * Cate poze in paralel sa trimitem prin lantul de apeluri native secventiale
 * (core/nativeAnalysis.ts). Fiecare apel individual ruleaza deja secvential in
 * interior (nu Promise.all — bug real de OOM gasit la testare pe device cand
 * toate modulele rulau simultan), deci aceasta limita e despre CATE poze diferite
 * pot avea propriul lor lant in zbor deodata, nu despre modele in paralel per poza.
 *
 * Era fixat la 2, valoare aleasa cand fiecare apel ducea imaginea la rezolutie
 * plina (2048px, ~1,4 MB de base64 per apel) — acolo, mai multe poze in paralel
 * chiar insemnau zeci de MB in zbor. De cand modelele primesc copia mica
 * (NATIVE_ANALYZE_MAX_SIDE in nativeAnalysis.ts), o poza in zbor costa cateva
 * sute de KB, deci limita conservatoare lasa pur si simplu nuclee nefolosite pe
 * un telefon cu 8. Jumatate din nuclee, plafonat la 4, cu minimul vechi de 2 pe
 * hardware slab.
 */
function nativeAnalysisConcurrency(): number {
  const cores = navigator.hardwareConcurrency || 4;
  // Telefoanele cu memorie multă (6 GB+) duc 3/4 din nuclee, până la 6 poze în
  // zbor: primul import, cel care durează, se scurtează. Plafonul termic
  // (thermalConcurrencyCap) îl coboară singur dacă telefonul se încălzește.
  const mem = deviceMemoryGB();
  if (mem !== undefined && mem >= 6) return Math.max(2, Math.min(6, Math.floor(cores * 0.75)));
  // Telefoanele slabe (4 GB sau mai puțin): două poze în zbor. Fiecare poză ține un bitmap
  // de 1280 px plus modelele ei; patru deodată umpleau memoria, iar colectarea ei încetinea
  // tot (prima analiză, pe telefoane modeste).
  if (mem !== undefined && mem <= 4) return 2;
  return Math.max(2, Math.min(4, Math.floor(cores / 2)));
}

/** Cât timp după ultima atingere analiza merge cu o singură poză. */
const INTERACTION_QUIET_MS = 900;
/**
 * Citirea din fundal cu aplicația pe ecran pornește o poză nouă abia după atâta liniște.
 * O poză odată pornită nu se mai poate opri (~1–2 s de modele native), iar cu 900 ms
 * următoarea atingere cădea mereu în mijlocul ei: raportul din 12 nov. (build b358579)
 * arăta tot opriri de ~2 s cu doar ~90 ms de cod de-al nostru. Cu ecranul stins sau în
 * altă aplicație citirea merge plin, ca până acum.
 */
const GENTLE_QUIET_MS = 8000;

export class AnalysisPool {
  private slots: Slot[] = [];
  private waiters: ((slot: Slot) => void)[] = [];
  private ready = false;
  private modelBase = '';
  private knownPersons: KnownPerson[] = [];
  /** Backend TFJS efectiv folosit de worker-ul de referinta (primul initializat), sau 'native' pe Android. */
  detectedBackend = 'unknown';

  /** true doar pe Android nativ — analiza normala ocoleste complet workerii Human.js. */
  private nativeMode = false;
  private nativeConcurrencyLimit = nativeAnalysisConcurrency();
  private nativeInFlight = 0;
  private nativeWaiters: (() => void)[] = [];
  /**
   * Plafonul impus de TEMPERATURA, cand sistemul spune ca telefonul e cald.
   *
   * `null` = temperatura n-are nimic de spus (rece, sub Android 10, sau pe
   * web). Se tine separat de `nativeConcurrencyLimit` fiindca cele doua vin din
   * surse diferite si se pot schimba independent: modul economic e alegerea
   * omului, asta e starea telefonului. Se aplica cel mai mic dintre ele — vezi
   * effectiveNativeLimit.
   */
  private thermalCap: number | null = null;
  /**
   * Anuntat cand plafonul termic EFECTIV se schimba — vezi startThermalWatch.
   * Exista pentru un motiv de interfata, nu de motor: cat timp telefonul e
   * cald, importul incetineste vizibil si estimarea se lungeste, fara ca nimic
   * de pe ecran sa spuna de ce. Fara semnalul asta, singura explicatie pe care
   * o are omul e "aplicatia s-a stricat".
   */
  onThermalChange: ((info: { cap: number; normal: number } | null) => void) | null = null;
  /** Oprirea ascultatorului termic, cand exista unul. */
  private stopThermalWatch: (() => void) | null = null;
  /**
   * CAT a durat importul cu plafonul strans de temperatura.
   *
   * Exista pentru o intrebare care s-a pus de patru ori la rand pe acelasi lot
   * de 200 de poze: importul a durat 6m22s, apoi 7m5s, cu modelele masurate la
   * fel sau chiar mai rapide, si cu bateria la 27% in loc de 43%. Fara cifra
   * asta, singurul raspuns posibil e "probabil s-a incalzit" — adica exact
   * genul de banuiala care a iesit prost de trei ori pe viteza.
   *
   * `thermalSince` e momentul in care plafonul a inceput sa STRANGA ceva (nu
   * doar sa existe), `thermalMs` timpul inchis deja. Intervalul deschis se
   * adauga la citire, ca un import inca in curs sa nu raporteze zero.
   */
  private thermalSince: number | null = null;
  private thermalMs = 0;

  /**
   * Worker Human.js lazy, folosit DOAR de computeEnrollmentEmbedding() pe
   * native (recunoasterea nu are inca echivalent nativ) — separat de
   * `slots`/`detectedBackend` intentionat: nu vrem ca o inrolare rara de
   * "persoana cunoscuta" sa suprascrie `detectedBackend` ('native') citit de
   * store.ts pentru raportarea normala a importului.
   */
  private enrollmentSlot: Slot | undefined;
  private enrollmentSlotPromise: Promise<Slot> | undefined;

  /**
   * Al doilea worker Human.js lazy, separat de enrollmentSlot — foloseste
   * config-ul 'recognitionOnly' (mesh/iris/emotie/CenterNet dezactivate, vezi
   * faceAnalysis.worker.ts) si ruleaza pe FIECARE poza analizata nativ (nu doar
   * la inrolare, rara), deci trebuie sa ramana cel mai ieftin mod posibil.
   * UN singur worker (nu un pool) — recunoasterea per-fata ruleaza strict
   * serializata, indiferent de NATIVE_ANALYSIS_CONCURRENCY: cauza reala a
   * crash-urilor native anterioare (vezi comentariile din init()) a fost
   * presiunea de GPU/RAM a MAI MULTOR incarcari/inferente Human.js in paralel,
   * exact ce acest design evita structural.
   */
  private recognitionSlot: Slot | undefined;
  private recognitionSlotPromise: Promise<Slot> | undefined;

  /** Cati "lucratori" are pool-ul acum. Pe native, plafonul EFECTIV — cel termic inclus: importFiles isi calculeaza concurenta din el. */
  get size(): number { return this.nativeMode ? this.effectiveNativeLimit() : this.slots.length; }

  /** false = fara accelerare WebGL/WASM — analiza ruleaza dar fara detectie reala de fete. 'native' e mereu accelerat (NNAPI/GPU delegate pe device). */
  get isAccelerated(): boolean {
    return ['webgl', 'humangl', 'webgpu', 'wasm', 'native'].includes(this.detectedBackend);
  }

  /** true dupa primul init() reusit — util ca sa stim daca resizeForEconomicMode() are ce redimensiona acum sau doar la urmatorul import. */
  get isReady(): boolean { return this.ready; }

  private async spawnSlot(forcedBackend?: string, leanMode?: LeanFaceMode): Promise<{ slot: Slot; backend: string }> {
    const worker = new Worker(
      new URL('../workers/faceAnalysis.worker.ts', import.meta.url),
      { type: 'module' }
    );
    const api = Comlink.wrap<FaceAnalysisAPI>(worker);
    const backend = await withTimeout(
      api.init(this.modelBase, readEconomicMode(), forcedBackend, leanMode),
      MODEL_INIT_TIMEOUT_MS,
      'Incarcarea modelelor AI a durat prea mult — verifica conexiunea la internet.'
    );
    if (this.knownPersons.length) await api.setKnownPersons(this.knownPersons);
    return { slot: { worker, api, busy: false, leanMode }, backend };
  }

  async init(): Promise<void> {
    if (this.ready) return;
    // Apelurile concurente asteapta aceeasi initializare, nu pornesc inca una:
    // `ready` devine true abia la final, deci doua apeluri pornite inainte de
    // asta ar fi incarcat modelele de doua ori, in paralel — pe un telefon,
    // exact clasa de varf de memorie care omoara WebView-ul.
    if (this.initInFlight) return this.initInFlight;
    this.initInFlight = this.doInit().finally(() => { this.initInFlight = null; });
    return this.initInFlight;
  }

  private initInFlight: Promise<void> | null = null;

  private async doInit(): Promise<void> {
    // masurat aici (nu doar primul slot) — AiBootScreen ramane vizibil pana la
    // finalul intregii metode (toti workerii), vezi modelLoadTiming.ts
    const startedAt = performance.now();

    if (Capacitor.isNativePlatform()) {
      // Niciun worker Human.js pornit aici — elimina structural pe Android
      // exact clasa de crash reparata anterior in sesiune (randare WebView
      // prabusita/OOM la "Se incarca modelele AI"), nu doar o atenueaza:
      // acel cod pur si simplu nu se mai executa la pornirea normala a
      // aplicatiei. Vezi core/nativeAnalysis.ts pentru pipeline-ul real.
      this.nativeMode = true;
      this.nativeConcurrencyLimit = readEconomicMode() ? 1 : nativeAnalysisConcurrency();
      this.detectedBackend = 'native';
      this.ready = true;
      this.startThermalWatch();
      writeLastModelLoadMs(performance.now() - startedAt);
      return;
    }

    this.slots = []; // in caz ca o incercare anterioara a esuat/timeout partial, nu dublam sloturile
    const cores = navigator.hardwareConcurrency || 4;
    // mod economic: un singur worker, in loc de pana la N in paralel — mai putina
    // presiune de RAM (fiecare worker isi incarca propria instanta Human.js/TFJS)
    // pe hardware slab, cu costul unui import mai lent. Altfel, numarul se
    // adapteaza dupa RAM-ul device-ului (vezi computeWorkerCount).
    const size = readEconomicMode() ? 1 : computeWorkerCount(cores, deviceMemoryGB());
    this.modelBase = new URL(`${import.meta.env.BASE_URL}models/`, location.href).href;

    // Doar PRIMUL worker face detectia completa de backend (WebGPU -> WebGL ->
    // CPU, cu toate timeout-urile din faceAnalysis.worker.ts) — restul, daca
    // sunt mai multi, primesc direct backend-ul deja gasit si il incearca pe
    // acela singur. Fara asta, pana la 4 workeri incercau simultan aceeasi
    // cascada completa, independent unul de altul: pe telefoane cu hardware
    // mai slab, presiunea de CPU/memorie a 4 incercari paralele de WebGL/WebGPU
    // + warmup complet de modele a fost suficienta cat sa intarzie semnificativ
    // inclusiv propriile timere de siguranta ale fiecarui worker — blocaje
    // reale raportate de utilizatori (minute intregi pe "Se incarca modelele
    // AI"), desi fiecare timeout individual e finit.
    const { slot: firstSlot, backend: firstBackend } = await this.spawnSlot();
    this.slots.push(firstSlot);
    this.detectedBackend = firstBackend;
    this.ready = true;

    if (size > 1) {
      const rest = await Promise.all(
        Array.from({ length: size - 1 }, () => this.spawnSlot(firstBackend))
      );
      this.slots.push(...rest.map(r => r.slot));
    }
    writeLastModelLoadMs(performance.now() - startedAt);
  }

  /**
   * Punctul UNIC prin care ajung persoanele la motorul de recunoastere — de-aia
   * se filtreaza aici, nu la fiecare apelant (sunt vreo zece, in store.ts,
   * importPipeline.ts si backupService.ts, si ar fi fost o chestiune de timp
   * pana cand unul ar fi fost uitat).
   *
   * Fara abonament, doar profilurile active ajung mai departe; restul raman in
   * baza de date, intacte, si se reactiveaza singure la reabonare. Vezi
   * core/activePersons.ts pentru de ce nu se sterg.
   */
  async setKnownPersons(persons: KnownPerson[]): Promise<void> {
    persons = selectActivePersons(persons);
    this.knownPersons = persons;
    await Promise.all(this.slots.map(s => s.api.setKnownPersons(persons)));
    if (this.enrollmentSlot) await this.enrollmentSlot.api.setKnownPersons(persons);
    if (this.recognitionSlot) await this.recognitionSlot.api.setKnownPersons(persons);
  }

  /**
   * Aplica noul mod economic la pool-ul DEJA pornit, fara reincarcarea paginii —
   * inainte, comutatorul din meniu doar scria setarea si cerea reload, fiindca
   * numarul de workeri SI configuratia Human.js (iris/emotie) sunt fixate la
   * spawn (spawnSlot() citeste readEconomicMode() direct). Nu putem doar sa
   * adaugam/scoatem workeri (numarul s-ar schimba, dar cei existenti ar ramane
   * cu iris/emotie din modul VECHI) — inlocuim intreaga flota cu una noua,
   * corect configurata, si abia apoi terminam workerii vechi (chiar daca sunt
   * "busy": analiza lor in curs va esua pe timeout, ca orice worker blocat —
   * importFiles trateaza deja acest caz ca un esec normal per-poza, nu ca o
   * eroare fatala de import).
   *
   * Pe native: reinterpretam acelasi comutator ca plafon de concurenta pentru
   * apelurile native (1 vs NATIVE_ANALYSIS_CONCURRENCY), nu pentru workeri
   * Human.js — setarea existenta din meniu ramane utila cross-platform fara
   * UI nou. `nativeInFlight`/`nativeWaiters` fac limita sigura de schimbat
   * oricand (chiar cu analize in zbor): disponibilitatea se recalculeaza
   * mereu ca `nativeInFlight < nativeConcurrencyLimit`, nu printr-un contor
   * care ar putea deveni negativ/incorect la o scadere in timpul unui import.
   */
  async resizeForEconomicMode(economic: boolean): Promise<void> {
    if (!this.ready) return; // inca nepornit — init() va citi setarea curenta la primul import
    if (this.nativeMode) {
      this.nativeConcurrencyLimit = economic ? 1 : nativeAnalysisConcurrency();
      while (this.nativeInFlight < this.effectiveNativeLimit() && this.nativeWaiters.length > 0) {
        const next = this.nativeWaiters.shift();
        if (!next) break;
        this.nativeInFlight++;
        next();
      }
      return;
    }

    const cores = navigator.hardwareConcurrency || 4;
    const targetSize = economic ? 1 : computeWorkerCount(cores, deviceMemoryGB());
    const oldSlots = this.slots;

    // La fel ca in init(): backend-ul e deja cunoscut din flota curenta, asa ca
    // niciunul dintre workerii noi nu mai are nevoie sa repete cascada completa
    // de detectie — evita exact aceeasi presiune de CPU/memorie descrisa acolo.
    const spawned = await Promise.all(
      Array.from({ length: targetSize }, () => this.spawnSlot(this.detectedBackend))
    );
    this.slots = spawned.map(s => s.slot);
    this.detectedBackend = spawned[0]?.backend ?? this.detectedBackend;
    if (this.knownPersons.length) await Promise.all(this.slots.map(s => s.api.setKnownPersons(this.knownPersons)));

    for (const s of oldSlots) { try { s.worker.terminate(); } catch { /* deja mort, nu conteaza */ } }
  }

  private acquire(): Promise<Slot> {
    const free = this.slots.find(s => !s.busy);
    if (free) { free.busy = true; return Promise.resolve(free); }
    return new Promise(resolve => this.waiters.push(slot => { slot.busy = true; resolve(slot); }));
  }

  private release(slot: Slot): void {
    slot.busy = false;
    const next = this.waiters.shift();
    if (next) next(slot);
  }

  /**
   * Inlocuieste worker-ul unui slot blocat cu unul nou, curat — altfel un
   * singur fisier problematic ar pierde definitiv acel slot din pool (worker-ul
   * vechi ramane "busy" pentru totdeauna in mintea noastra, fara sa mai
   * raspunda niciodata), reducand treptat concurenta pana la zero pe o
   * biblioteca mare cu mai multe poze problematice.
   */
  private async respawnSlot(slot: Slot): Promise<void> {
    try { slot.worker.terminate(); } catch { /* deja mort, nu conteaza */ }
    try {
      // Aceeasi configuratie ca la prima pornire — vezi Slot.leanMode.
      const { slot: fresh } = await this.spawnSlot(this.detectedBackend, slot.leanMode);
      slot.worker = fresh.worker;
      slot.api = fresh.api;
    } catch (err) {
      console.error('Nu am putut reporni worker-ul dupa timeout:', err);
    }
  }

  /**
   * Cate poze au voie sa fie in zbor ACUM: cel mai mic dintre plafonul ales
   * (implicit sau mod economic) si cel impus de temperatura.
   *
   * Cele doua nu se suprascriu, se compun: modul economic e alegerea omului si
   * ramane in vigoare cand telefonul se raceste, iar plafonul termic dispare de
   * la sine cand SoC-ul coboara sub "moderata", fara sa atinga setarea.
   */
  private effectiveNativeLimit(): number {
    const thermal = this.thermalCap === null
      ? this.nativeConcurrencyLimit
      : Math.min(this.nativeConcurrencyLimit, this.thermalCap);
    // Cât omul folosește aplicația, analiza lasă loc ecranului: cel mult jumătate din
    // plafon (minim 2). În fundal (ecranul stins, altă aplicație) merge cu tot plafonul.
    // Raportat: „în timp ce importă poze nu poți face mai nimic, merge greu”.
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      // Cât omul atinge sau derulează ecranul, o singură poză în lucru: degetul
      // are prioritate (raportat: „încă rulează sacadat când se încarcă poze”).
      // Un ecran greu deschis (editorul): citirea din fundal stă de tot până se închide
      // (raportat: „în timp ce încarcă poze, editarea merge foarte sacadat”).
      if (this.gentle && this.uiHolds > 0) return 0;
      // Citirea din fundal (gentle) stă de tot cât derulezi: dalele clare ale galeriei au
      // nevoie de procesor (raportat cu înregistrare: poze neclare la derulare, în timpul citirii).
      const quiet = Date.now() - this.lastTouch;
      // Citirea din fundal (și cea pe viteză maximă, la încărcat) stă cât omul folosește
      // ecranul: viteza se alegea o dată pe pachet, iar un pachet pornit „plin” rămânea plin
      // și când omul începea să deruleze (video 12 nov.: contorul urca în timpul derulării).
      if ((this.gentle || this.background) && quiet < GENTLE_QUIET_MS) return 0;
      if (quiet < INTERACTION_QUIET_MS) return 1;
      // Cu aplicația pe ecran, citirea din fundal: o singură poză odată. Cu două, modelele
      // a 2 poze ocupau toate nucleele și ecranul îngheța ~1 s (raportul din 12 nov.,
      // blocajele chiar în timpul FaceMesh/ImageAnalysis/OCR). Cu ecranul stins merge plin.
      if (this.gentle) return Math.min(thermal, 1);
      // Pe ecran, chiar „pe viteză maximă” (prima privire, „Lucrez la galeria ta”): cel mult 3.
      // Cu 6 în lucru, ecranul nu s-a mai redesenat 52 s și chiar 128 s (raportul din 12 nov.,
      // „zbor 6”), iar pe total nu mergea mai repede: procesorul era oricum plin.
      // Ridicat de la 2 la 3 (dec. 2026, măsurarea primei priviri): după ce calea
      // critică a fost subțiată (A1/A2/B2/B3), plafonul de 2 rămânea blocajul pe
      // rafale. REVERSIBIL INDIVIDUAL: dacă pe telefon apar înghețuri, se revine
      // la 2 doar aici — verificarea e proba pe telefon, nu CI/emulatorul.
      if (this.focus) return Math.min(thermal, 3);
    }
    // Citirea galeriei (și cu ecranul stins): cel mult 2 poze în lucru. Cu 6, memoria se umplea,
    // Android închidea aplicația („Închidere neașteptată la: ImageLabeling”, raportul din 13 nov.,
    // „zbor 6”) și citirea o lua de la capăt; la revenire, ecranul stătea blocat 20–38 s.
    if (this.background || this.gentle || this.focus) return Math.min(thermal, 2);
    return thermal;
  }

  // Raportul de blocaje: câte poze în lucru, de când nu s-a atins ecranul, modul citirii.
  private jankCtx = typeof window !== 'undefined'
    ? (setJankContext(() => `zbor ${this.nativeInFlight} · atins acum ${Math.min(99, Math.round((Date.now() - this.lastTouch) / 1000))}s${this.gentle ? ' · bland' : ''}${this.background ? ' · fundal' : ''}`), true)
    : false;
  /** Ultima atingere / derulare / tastă — vezi effectiveNativeLimit. */
  private lastTouch = 0;
  /** Cât a trecut de la ultima atingere sau derulare (ms). */
  msSinceTouch(): number { return Date.now() - this.lastTouch; }
  /** Citirea stă cât omul folosește aplicația (atins în ultimele 8 s sau un editor deschis): se spune pe ecran. */
  isYielding(): boolean {
    return !this.focus && (this.gentle || this.background) && typeof document !== 'undefined' && document.visibilityState === 'visible'
      && (this.uiHolds > 0 || Date.now() - this.lastTouch < GENTLE_QUIET_MS);
  }
  private touchTimer: ReturnType<typeof setTimeout> | null = null;
  private touchWatch = typeof window !== 'undefined'
    ? (() => {
        const mark = () => {
          this.lastTouch = Date.now();
          // După liniște, locurile se redau celor care așteaptă (altfel ar aștepta
          // până se termină o analiză în zbor).
          if (this.touchTimer) clearTimeout(this.touchTimer);
          this.touchTimer = setTimeout(() => {
            this.touchTimer = null;
            while (this.nativeInFlight < this.effectiveNativeLimit() && this.nativeWaiters.length > 0) {
              const next = this.nativeWaiters.shift();
              if (!next) break;
              this.nativeInFlight++;
              next();
            }
          }, (this.gentle || this.background ? GENTLE_QUIET_MS : INTERACTION_QUIET_MS) + 20);
        };
        for (const ev of ['pointerdown', 'pointermove', 'wheel', 'touchmove', 'keydown', 'scroll']) {
          window.addEventListener(ev, mark, { passive: true, capture: true });
        }
        return true;
      })()
    : false;

  /** Pornit de citirea galeriei în fundal (galleryReader): importurile cerute de om merg cu tot plafonul. */
  private gentle = false;
  setGentle(on: boolean): void { this.gentle = on; }
  /** Citirea galeriei din fundal e pornită (oricare ar fi viteza ei). */
  private background = false;
  setBackground(on: boolean): void { this.background = on; }
  /** Citirea galeriei pe viteză maximă cu ecranul aprins (prima privire, „Lucrez la galeria ta”). */
  private focus = false;
  setFocus(on: boolean): void {
    if (this.focus !== on) setNativeAnalysisFocus(on);
    this.focus = on;
  }
  /** Modelele unei poze, pe rând: cât citirea din fundal rulează cu aplicația pe ecran. */
  private serialWatch = setModelsSerial(() => this.gentle && typeof document !== 'undefined' && document.visibilityState === 'visible');

  /** Ecranele grele (editorul) opresc analiza din fundal cât sunt deschise; vezi effectiveNativeLimit. */
  private uiHolds = 0;
  uiHeld(): boolean { return this.uiHolds > 0; }
  /**
   * Așteaptă cât un ecran greu e deschis peste citirea din fundal. Pentru pașii care
   * NU trec prin permisul nativ (pregătirea pozei, miniaturi, CLIP, fețe): altfel
   * doar analiza se oprea, iar restul lotului de 24–64 de poze curgea mai departe
   * peste editor. Importul cerut de om (fără `gentle`) nu așteaptă.
   */
  async waitWhileUiHeld(): Promise<void> {
    while (this.gentle && this.uiHolds > 0 && typeof document !== 'undefined' && document.visibilityState === 'visible') {
      await new Promise(r => setTimeout(r, 300));
    }
  }
  /**
   * Citirea din fundal, cu aplicația pe ecran: așteaptă un editor deschis și 8 s fără atingeri.
   * Pentru etapele care nu trec prin permisul nativ (prima etapă: fișiere, miniaturi, amprente).
   */
  async waitForQuiet(): Promise<void> {
    while ((this.gentle || this.background) && typeof document !== 'undefined' && document.visibilityState === 'visible'
      && (this.uiHolds > 0 || Date.now() - this.lastTouch < GENTLE_QUIET_MS)) {
      await new Promise(r => setTimeout(r, 300));
    }
  }
  holdForUi(): () => void {
    this.uiHolds++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.uiHolds = Math.max(0, this.uiHolds - 1);
      while (this.nativeInFlight < this.effectiveNativeLimit() && this.nativeWaiters.length > 0) {
        const next = this.nativeWaiters.shift();
        if (!next) break;
        this.nativeInFlight++;
        next();
      }
    };
  }

  /** La ieșirea în fundal, analizele care așteaptă pornesc cu plafonul întreg. */
  private visibilityWatch = typeof document !== 'undefined'
    ? document.addEventListener('visibilitychange', () => {
        while (this.nativeInFlight < this.effectiveNativeLimit() && this.nativeWaiters.length > 0) {
          const next = this.nativeWaiters.shift();
          if (!next) break;
          this.nativeInFlight++;
          next();
        }
      })
    : undefined;

  /**
   * Asculta treapta termica si coboara plafonul cat timp telefonul e cald.
   *
   * Se porneste o singura data, la primul init() nativ. Ascultatorul e ieftin
   * (nu se intreaba nimic per poza — vezi core/thermalStatus.ts), iar cand
   * telefonul se raceste, coada blocata se elibereaza pe loc.
   */
  private startThermalWatch(): void {
    if (this.stopThermalWatch) return;
    void watchThermalStatus(status => {
      const cap = thermalConcurrencyCap(status);
      if (cap === this.thermalCap) return;
      this.thermalCap = cap;
      // Doar cand plafonul termic chiar STRANGE ceva: pe un telefon deja pus pe
      // un singur lucrator (mod economic), o treapta termica nu schimba nimic,
      // deci n-are ce anunta — un mesaj care spune "am incetinit" cand nu s-a
      // incetinit nimic e mai rau decat tacerea.
      const strange = cap !== null && cap < this.nativeConcurrencyLimit;
      // Pontajul se schimba pe TRANZITIE, nu pe fiecare raport: treptele termice
      // vin repetat cu aceeasi valoare, iar `cap === this.thermalCap` de mai sus
      // le-a filtrat deja pe cele care nu schimba nimic.
      if (strange && this.thermalSince === null) this.thermalSince = Date.now();
      else if (!strange && this.thermalSince !== null) {
        this.thermalMs += Date.now() - this.thermalSince;
        this.thermalSince = null;
      }
      this.onThermalChange?.(strange ? { cap, normal: this.nativeConcurrencyLimit } : null);
      // Racire: locurile eliberate se dau imediat celor care asteapta, altfel
      // coada ar ramane blocata pana la urmatoarea analiza terminata.
      while (this.nativeInFlight < this.effectiveNativeLimit() && this.nativeWaiters.length > 0) {
        const next = this.nativeWaiters.shift();
        if (!next) break;
        this.nativeInFlight++;
        next();
      }
    }).then(stop => { this.stopThermalWatch = stop; });
  }

  /** Porneste pontajul termic de la zero — chemat la inceputul unui import. */
  resetThermalTally(): void {
    this.thermalMs = 0;
    // Daca telefonul e DEJA cald cand incepe importul, ceasul porneste acum, nu
    // de la ultima tranzitie: altfel primul import de dupa unul lung ar mosteni
    // un interval care nu-i apartine.
    this.thermalSince = this.thermalCap !== null && this.thermalCap < this.nativeConcurrencyLimit
      ? Date.now()
      : null;
  }

  /**
   * Cat s-a lucrat cu plafonul strans, si care era plafonul. `cap` e null cand
   * temperatura nu strange nimic ACUM (poate a strans mai devreme — de-aia
   * `throttledMs` se citeste separat).
   */
  readThermalTally(): { throttledMs: number; cap: number | null; normal: number } {
    const deschis = this.thermalSince === null ? 0 : Date.now() - this.thermalSince;
    const strange = this.thermalCap !== null && this.thermalCap < this.nativeConcurrencyLimit;
    return {
      throttledMs: this.thermalMs + deschis,
      cap: strange ? this.thermalCap : null,
      normal: this.nativeConcurrencyLimit
    };
  }

  private acquireNativePermit(): Promise<void> {
    if (this.nativeInFlight < this.effectiveNativeLimit()) { this.nativeInFlight++; return Promise.resolve(); }
    return new Promise(resolve => this.nativeWaiters.push(resolve));
  }

  /**
   * Bug real gasit de auditul QA: varianta veche preda permisul urmatorului
   * din coada NECONDITIONAT (`const next = shift(); if (next) { inFlight++;
   * next(); }`), fara sa mai verifice plafonul — exact ce comentariul de la
   * resizeForEconomicMode promitea ca NU se poate intampla ("disponibilitatea
   * se recalculeaza mereu ca nativeInFlight < nativeConcurrencyLimit, nu
   * printr-un contor care ar putea deveni... incorect la o scadere in timpul
   * unui import").
   *
   * Scenariu concret, reprodus in test: import in curs pe Android cu plafonul
   * normal (2-4 poze in zbor), utilizatorul comuta "mod economic" din meniu la
   * mijlocul importului -> resizeForEconomicMode(true) coboara plafonul la 1,
   * dar fiecare analiza terminata readmitea imediat o alta din coada, deci
   * numarul REAL de poze in zbor ramanea la vechiul plafon pana la finalul
   * lotului. Adica exact momentul in care setarea conteaza cel mai mult (import
   * mare pe telefon slab, presiune de RAM) era singurul in care nu facea nimic.
   */
  private releaseNativePermit(): void {
    this.nativeInFlight--;
    if (this.nativeInFlight >= this.effectiveNativeLimit()) return; // plafon coborat intre timp (setare sau temperatura) — nu mai admitem pe nimeni
    const next = this.nativeWaiters.shift();
    if (next) { this.nativeInFlight++; next(); }
  }

  /**
   * Analiza nativă citește poza direct din galerie (adresa content://), iar fără
   * recunoaștere de identitate în JS nu are nevoie de pixeli decodați în pagină —
   * doar de dimensiuni. Atunci decodarea din JS se poate sări.
   */
  analyzesFromUri(): boolean { return this.nativeMode && !ANDROID_IDENTITY_EMBEDDINGS; }

  /** Postura lăsată pentru fundal la prima privire, pe același permis (și aceleași pauze) ca analiza. */
  async measureBodyCrop(uri: string): Promise<boolean> {
    await this.acquireNativePermit();
    const start = performance.now();
    markInFlight(uri);
    try {
      return await withTimeout(bodyCroppedNative(uri), ANALYZE_TIMEOUT_MS, 'Postura a durat prea mult.');
    } finally {
      clearInFlight(uri);
      const rest = restAfterPhoto(this.gentle, performance.now() - start);
      if (rest > 0) await new Promise(r => setTimeout(r, rest));
      this.releaseNativePermit();
    }
  }

  /** Analizează o fotografie. Bitmap-ul e transferat (nu copiat) și închis în worker — sau, pe native, închis direct în nativeAnalysis.ts. `mediaUri` (Android, poze din galerie) lasa partea nativa sa citeasca imaginea singura, fara nimic peste punte. */
  async analyze(photoId: string, bitmap: ImageBitmap, mediaUri?: string, opts?: { skipOcr?: boolean; skipPose?: boolean; skipTiles?: boolean }): Promise<AnalysisRecord> {
    if (this.nativeMode) {
      // Asteptarea la rand, masurata separat — vezi 'queue' in core/stageTiming.ts.
      // Statea inauntrul lui 'analysis' fara sa fie a nimanui, si iesea la
      // scadere drept "puntea si lipiciul JS".
      const queueStart = performance.now();
      await this.acquireNativePermit();
      record('queue', performance.now() - queueStart);
      const bodyStart = performance.now();
      markInFlight(mediaUri);
      try {
        return await withTimeout(
          analyzeNative(
            photoId,
            bitmap,
            // Gardul era `this.knownPersons.length`, pe motivul ca fara nicio
            // persoana inrolata recunoasterea n-are ce numi. Adevarat pentru
            // NUME — fals pentru SERII: gruparea compara doua poze intre ele
            // ("e acelasi om?"), nu o poza cu o referinta inrolata, deci n-are
            // nevoie de nicio inrolare. Cu gardul pus, pozele cu oameni ale
            // celor care n-au inrolat pe nimeni ramaneau fara niciun semnal de
            // identitate: masurat pe 200 de poze, ZERO din 143 de perechi
            // candidate au fost judecate dupa fete. Vezi nativeAnalysis.ts.
            // Human.js (faceres) nu mai e pe drumul de scanare: nu avem greutăți
            // de identitate cu licență confirmată. TODO(identitate).
            ANDROID_IDENTITY_EMBEDDINGS ? (crop => this.computeFaceRecognitionEmbedding(crop)) : undefined,
            this.knownPersons,
            // content:// din galerie, cand exista — vezi analyzeNative: cu el,
            // imaginea nu mai trece deloc peste puntea Capacitor.
            mediaUri,
            opts
          ),
          ANALYZE_TIMEOUT_MS,
          'Analiza acestei fotografii a durat prea mult (posibil fisier problematic) — sarita.'
        ).finally(() => record('nativeBody', performance.now() - bodyStart));
      } finally {
        // În pulsuri, cu aplicația pe ecran: după fiecare poză, procesorul stă liber cam cât
        // a lucrat (cel mult 1,5 s). Rapoartele cu Long Animation Frames (12 nov.) arătau
        // cadre de ~900 ms cu doar ~90 ms de cod: ecranul aștepta procesorul ocupat de
        // modele, nu codul aplicației. Cu ecranul stins, fără pauză.
        clearInFlight(mediaUri);
        const rest = restAfterPhoto(this.gentle, performance.now() - bodyStart);
        if (rest > 0) await new Promise(r => setTimeout(r, rest));
        this.releaseNativePermit();
      }
    }

    const slot = await this.acquire();
    try {
      return await withTimeout(
        slot.api.analyze(photoId, Comlink.transfer(bitmap, [bitmap])),
        ANALYZE_TIMEOUT_MS,
        'Analiza acestei fotografii a durat prea mult (posibil fisier problematic) — sarita.'
      );
    } catch (err) {
      if (err instanceof Error && err.message.includes('a durat prea mult')) await this.respawnSlot(slot);
      throw err;
    } finally {
      this.release(slot);
    }
  }

  /** Reface (lazy, o singura data) worker-ul Human.js dedicat inrolarii pe native — vezi comentariul de la `enrollmentSlot`. */
  private ensureEnrollmentSlot(): Promise<Slot> {
    if (this.enrollmentSlot) return Promise.resolve(this.enrollmentSlot);
    if (!this.enrollmentSlotPromise) {
      // 'enrollment', nu configuratia completa: din tot ce calcula worker-ul
      // asta se citeste embedding-ul fetei celei mai mari si cate fete are poza.
      // Mesh/iris/emotie/CenterNet erau cost pur. Fratele lui de mai jos
      // (recunoasterea) pasa deja modul slab; asta nu.
      this.enrollmentSlotPromise = this.spawnSlot(undefined, 'enrollment').then(async ({ slot }) => {
        // Bug real gasit de auditul QA: acest apel Comlink NU avea niciun timeout,
        // spre deosebire de restul apelurilor din acest fisier — daca se bloca din
        // orice motiv (worker ocupat/raspuns pierdut), intreaga inrolare ramanea
        // agatata la infinit, fara nicio eroare vizibila si fara nicio recuperare.
        if (this.knownPersons.length) {
          await withTimeout(slot.api.setKnownPersons(this.knownPersons), MODEL_INIT_TIMEOUT_MS, 'Configurarea persoanelor cunoscute a durat prea mult.');
        }
        this.enrollmentSlot = slot;
        return slot;
      });
      // Bug real gasit de auditul QA: un esec aici (spawn/init SAU setKnownPersons)
      // nu reseta niciodata enrollmentSlotPromise — prima incercare esuata/blocata
      // "otravea" promisiunea memorata pentru tot restul sesiunii, facand orice
      // incercare ULTERIOARA de inrolare sa esueze instantaneu, fara sa mai
      // porneasca vreodata un worker nou, pana la restart complet al aplicatiei.
      this.enrollmentSlotPromise.catch(() => { this.enrollmentSlotPromise = undefined; });
    }
    return this.enrollmentSlotPromise;
  }

  /** Înrolare persoană cunoscută: returnează embedding-ul feței principale + numărul de fețe detectate (vezi worker pentru bug-ul de avertizare). */
  async computeEnrollmentEmbedding(bitmap: ImageBitmap): Promise<{ embedding: number[]; faceCount: number } | null> {
    if (this.nativeMode && !ANDROID_IDENTITY_EMBEDDINGS) {
      try { bitmap.close(); } catch { /* bitmap deja închis */ }
      return null;
    }
    if (this.nativeMode) {
      const slot = await this.ensureEnrollmentSlot();
      try {
        return await withTimeout(
          slot.api.computeEnrollmentEmbedding(Comlink.transfer(bitmap, [bitmap])),
          ANALYZE_TIMEOUT_MS,
          'Procesarea acestei poze de referinta a durat prea mult.'
        );
      } catch (err) {
        if (err instanceof Error && err.message.includes('a durat prea mult')) {
          try { slot.worker.terminate(); } catch { /* deja mort, nu conteaza */ }
          this.enrollmentSlot = undefined;
          this.enrollmentSlotPromise = undefined;
        }
        throw err;
      }
    }

    const slot = await this.acquire();
    try {
      return await withTimeout(
        slot.api.computeEnrollmentEmbedding(Comlink.transfer(bitmap, [bitmap])),
        ANALYZE_TIMEOUT_MS,
        'Procesarea acestei poze de referinta a durat prea mult.'
      );
    } catch (err) {
      if (err instanceof Error && err.message.includes('a durat prea mult')) await this.respawnSlot(slot);
      throw err;
    } finally {
      this.release(slot);
    }
  }

  /** Reface (lazy, o singura data) worker-ul Human.js 'recognitionOnly' — vezi comentariul de la `recognitionSlot`. */
  private ensureRecognitionSlot(): Promise<Slot> {
    if (this.recognitionSlot) return Promise.resolve(this.recognitionSlot);
    if (!this.recognitionSlotPromise) {
      this.recognitionSlotPromise = this.spawnSlot(undefined, 'recognition').then(async ({ slot }) => {
        // Acelasi bug real (fara timeout) ca la ensureEnrollmentSlot — vezi comentariul de acolo.
        if (this.knownPersons.length) {
          await withTimeout(slot.api.setKnownPersons(this.knownPersons), MODEL_INIT_TIMEOUT_MS, 'Configurarea persoanelor cunoscute a durat prea mult.');
        }
        this.recognitionSlot = slot;
        return slot;
      });
      // Acelasi bug real (promisiune "otravita" definitiv la primul esec) ca la
      // ensureEnrollmentSlot — vezi comentariul de acolo.
      this.recognitionSlotPromise.catch(() => { this.recognitionSlotPromise = undefined; });
    }
    return this.recognitionSlotPromise;
  }

  /**
   * Recunoastere per-fata pe native: primeste un decupaj MIC (o singura fata,
   * deja localizata de ML Kit — vezi core/nativeAnalysis.ts) si returneaza
   * embeddingul ei, folosind acelasi worker Human.js lazy pentru toate fetele
   * din TOATE pozele native — vezi comentariul de la `recognitionSlot` pentru
   * motivul serializarii stricte. Esecul (timeout/eroare) e tratat de apelant
   * (nativeAnalysis.ts) ca "nicio potrivire" pentru acea fata, nu ca eroare
   * fatala a analizei intregii poze.
   */
  async computeFaceRecognitionEmbedding(bitmap: ImageBitmap): Promise<{ embedding: number[]; faceCount: number } | null> {
    const slot = await this.ensureRecognitionSlot();
    try {
      return await withTimeout(
        slot.api.computeEnrollmentEmbedding(Comlink.transfer(bitmap, [bitmap])),
        ANALYZE_TIMEOUT_MS,
        'Recunoasterea acestei fete a durat prea mult.'
      );
    } catch (err) {
      if (err instanceof Error && err.message.includes('a durat prea mult')) {
        try { slot.worker.terminate(); } catch { /* deja mort, nu conteaza */ }
        this.recognitionSlot = undefined;
        this.recognitionSlotPromise = undefined;
      }
      throw err;
    }
  }
}

export const analysisPool = new AnalysisPool();
setUiHeldProbe(() => analysisPool.uiHeld());

/** Pauza după o poză, la citirea din fundal cu aplicația pe ecran (vezi analyze). */
export function restAfterPhoto(gentle: boolean, workedMs: number, visible = typeof document !== 'undefined' && document.visibilityState === 'visible'): number {
  if (!gentle || !visible) return 0;
  return Math.min(1500, Math.max(0, Math.round(workedMs)));
}
