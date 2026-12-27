/**
 * core/db.ts
 * Persistence layer (IndexedDB via Dexie).
 * All heavy data (thumbnails, previews, embeddings, AI metadata) lives here, NOT in RAM.
 */
import { faceKeepMiddleware } from './faceKeep';
import { notSoMiddleware } from './notSo';
import { photoVectorMiddleware } from './vectorStore';
import Dexie, { type Table } from 'dexie';
import type { EditAdjustments } from './imageAdjust';

// ── Domain types ─────────────────────────────────────────────────────────────

/**
 * Starea unei poze in triaj.
 *
 * `candidate` e o decizie A OMULUI, nu a motorului, si de asta e distincta de
 * `review`: acolo AI-ul spune "nu stiu, uita-te tu", aici omul spune "o tin
 * deoparte". Opreste alegerea falsa dintre "pastrez" si "arunc" — cadrul
 * afectiv sau comercial pe care nu vrei sa-l pierzi, dar nici nu-l dai inca
 * mai departe. Nicio operatie automata nu are voie sa-l atinga.
 *
 * Alias exportat ca sa nu mai fie repetat in fiecare modul care primeste o
 * forma minimala de poza — exact locurile care ramaneau in urma la fiecare
 * stare noua.
 */
export type PhotoStatus = 'pending' | 'selected' | 'candidate' | 'rejected' | 'review';

export interface PhotoRecord {
  id: string;
  /** Afirmațiile AI-ului pe care omul le-a contrazis pe poza asta (core/notSo.ts). */
  notSo?: import('./notSo').NotSo[];
  /**
   * Statusul curent a fost pus de MOTOR, nu de om.
   *
   * Lipsa acestui camp era o gaura de model de date cu o consecinta vizibila,
   * raportata de utilizator cu doua capturi: bara de severitate era
   * IREVERSIBILA. Apesi "Ingaduitor", 17 poze nedecise primesc eticheta —
   * corect. Te razgandesti si apesi "Echilibrat": nu se mai intampla nimic.
   * Fiindca acele 17 poze sunt acum `selected`/`rejected`, iar `isUserDecided`
   * nu putea deosebi o eticheta pusa de motor acum trei secunde de una pusa de
   * om acum trei zile — asa ca severitatea le ocolea pe amandoua, "ca sa nu
   * calce peste decizia ta".
   *
   * Comentariul din core/strictnessPreview.ts descria exact aceasta lipsa
   * ("statusul nu spune DACA a ajuns acolo prin decizia ta sau prin propunerea
   * motorului — nu exista un asemenea camp") si o trata ca pe un dat. Nu era un
   * dat, era un camp care lipsea.
   *
   * `true` = pus de decidePhotoStatus (import, re-scorare, severitate); poate
   * fi rescris oricand de motor. `false` = omul a hotarat, si atunci nicio
   * operatie automata nu-l mai atinge. ABSENT = poze de dinaintea acestui camp,
   * despre care nu se mai poate sti — tratate ca decizii ALE OMULUI, adica exact
   * comportamentul de pana acum. Prudenta merge intr-o singura directie aici:
   * a nu rasturna o alegere reala e mai important decat a putea rasturna o
   * propunere.
   */
  aiDecided?: boolean;
  fileName: string;
  capturedAt?: number;
  /**
   * `capturedAt` vine din EXIF/RAW (ceasul aparatului), nu din data fisierului.
   *
   * Bug real, raportat cu doua capturi: un peisaj montan insorit si un portret
   * la lumina de lumanare erau grupate ca "serie de 2 cadre similare". N-aveau
   * nimic in comun — dar erau amandoua descarcate, deci fara EXIF, deci
   * `capturedAt` cazuse pe `file.lastModified`, adica pe momentul DESCARCARII.
   * Descarcate in acelasi minut, pareau facute in acelasi minut.
   *
   * Regula de rafala din hashCompare.worker.ts accepta un prag de asemanare
   * mult mai LARG cand doua cadre sunt la sub 45 de secunde unul de altul —
   * ceea ce e corect pentru doua apasari de declansator si complet gresit
   * pentru doua descarcari. Comentariul de la `capturedAt ?? file.lastModified`
   * (importPipeline.ts) avertiza deja ca data fisierului "reflecta adesea
   * momentul COPIERII pe disc"; doar ca avertismentul nu ajungea nicaieri,
   * fiindca cele doua proveniente intrau in acelasi camp si deveneau
   * indistinctibile.
   *
   * ABSENT = poze de dinaintea campului. Vezi migrarea v12: se deduce din
   * prezenta metadatelor de aparat (o poza cu `cameraMake`/`iso` a avut EXIF).
   */
  capturedAtExact?: boolean;
  /**
   * Decalajul fusului orar al capturii (minute la est de UTC), din
   * OffsetTimeOriginal — prezent doar cand aparatul l-a scris. Cu el,
   * capturedAt e momentul adevarat (UTC) si ziua pozei se calculeaza in
   * fusul ei (vezi core/todayDigest.dayKeyFor), nu in fusul curent al
   * telefonului: o poza de calatorie nu mai cade pe ziua gresita.
   * ABSENT = poze vechi sau fara tag-ul EXIF; pentru ele, gruparea ramane
   * cea istorica. Camp neindexat, fara bump de schema. Umplut treptat si
   * de core/libraryExifBackfill.ts, din originalele pastrate in baza.
   */
  capturedOffsetMin?: number;
  /**
   * Originalul a fost citit de core/libraryExifBackfill.ts si NU are fus in EXIF:
   * nu se mai reciteste. Fara el, aceleasi poze fara tag erau luate de la capat in
   * fiecare zi si bugetul de timp nu ajungea niciodata la restul bibliotecii.
   */
  exifTzChecked?: boolean;
  importedAt: number;
  width: number;
  height: number;
  dHash: string;
  /** La o copie „mai frumoasă”: poza din care s-a făcut (pentru imaginea clară din original). */
  copyOf?: string;
  groupId?: string;         // seria/duplicatele din care face parte
  status: PhotoStatus;
  /**
   * Dimensiunea fisierului original (bytes, din File.size la import) — plan
   * modernizare, ecranul Acasa: singurul mod REAL de a arata "X GB ocupate"/
   * "eliberezi Y GB" fara sa ghicim. Optional: absent la poze importate
   * inainte de acest camp (biblioteci vechi) — codul care il citeste trebuie
   * sa trateze absenta separat de 0, nu presupune. Nu necesita bump de schema
   * Dexie (camp neindexat, la fel ca `rating`/`genre`/`project` de mai sus).
   */
  sizeBytes?: number;
  /**
   * Amprenta SHA-256 a fisierului intreg (hex), calculata la import doar
   * pentru fisierele care impart dimensiunea cu alt fisier din acelasi lot
   * (core/importHashBackfill.ts). Ea e dovada „acelasi fisier, octet cu
   * octet" pentru copiile identice (core/exactDuplicates.ts) — dHash +
   * dimensiune raman plasa pentru pozele fara amprenta. Optional: absent la
   * pozele importate inainte de acest camp si la cele fara suspecti de
   * dimensiune; absenta inseamna „nu stim", niciodata „nu e copie". La fel
   * ca sizeBytes: camp neindexat, fara bump de schema.
   */
  sha256?: string;
  /**
   * Rating 1-5 stele, independent de status (ca in Lightroom: flag-ul
   * pick/reject si rating-ul sunt axe separate — o poza poate fi Selectata
   * SI 3 stele, sau De verificat fara nicio stea). Optional/0/absent = fara
   * rating; nu necesita bump de schema Dexie (camp neindexat, filtrat client-side).
   */
  rating?: number;
  /**
   * Genul fotografic activ la momentul importului ("Nunta", "Portret", ...),
   * ales de utilizator inainte de import — vezi state/genre.ts. Prefixeaza
   * contextKey (ContextEngine.deriveContextKey), astfel incat modelul de
   * preferinte invatat pentru "Nunta:portrait:known" sa fie complet separat
   * de "Peisaj:landscape". Pastrat PE POZA (nu doar ca setare globala curenta)
   * ca schimbarea genului activ ulterior sa nu "mute" retroactiv contextul
   * unei corectii deja inregistrate. Optional: absent = fara gen ales
   * (comportament identic cu inainte de aceasta functie); nu necesita bump
   * de schema Dexie (camp neindexat, filtrat/citit client-side).
   */
  genre?: string;
  /**
   * Numele proiectului/sesiunii activ la momentul importului (ProjectNameField
   * din App.tsx, PhotoRecord distinct de `genre` — un proiect ("Nunta Ana & Mihai")
   * poate contine mai multe genuri, desi de obicei coincid). Pastrat PE POZA, nu
   * doar ca eticheta curenta, ca "Modulul Proiecte" (plan 3.2.3) sa poata agrega
   * retroactiv istoricul real de import per proiect. Optional: absent = fara
   * proiect ales; nu necesita bump de schema Dexie (camp neindexat).
   */
  project?: string;
  /**
   * Eticheta de culoare (Lightroom-style color label) — a DOUA axa de
   * organizare libera, independenta de status/rating (ex. "rosu" = de
   * retusat, "albastru" = trimis clientului deja). Absent sau 'none' = fara
   * eticheta; nu necesita bump de schema Dexie (camp neindexat, filtrat
   * client-side, exact ca `rating`/`genre`/`project` de mai sus).
   */
  colorLabel?: ColorLabel;
  /**
   * Suprascriere manuala a descrierii/cuvintelor-cheie IPTC (editare in masa,
   * plan "modernizare") — precede iptcCaption/iptcKeywords PARSATE din fisier
   * (AnalysisRecord, vezi core/iptcParser.ts) cand e setata, fara sa le
   * modifice pe cele originale. Absent = foloseste in continuare valorile
   * parsate din fisier; nu necesita bump de schema Dexie (camp neindexat,
   * exact ca `colorLabel`/`rating`/`genre` de mai sus).
   */
  /**
   * DE CE a decis omul asa. Doua lucruri diferite, deliberat separate:
   *
   *  - `decisionReasons`: id-uri din core/decisionReasons.ts, apasate. ASTEA
   *    antreneaza motorul — fiecare trimite catre trasaturi pe care aplicatia
   *    chiar le masoara, iar pasul de invatare se redistribuie catre ele.
   *  - `decisionNote`: text scris de mana. NU antreneaza nimic: nu exista pe
   *    telefon nimic care sa citeasca romana si s-o transforme intr-o pondere.
   *    Se pastreaza, se vede in istoric si se poate CAUTA.
   *
   * Amestecarea lor ar fi fost mai simpla si mincinoasa.
   */
  decisionReasons?: string[];
  decisionNote?: string;

  captionOverride?: string;
  keywordsOverride?: string[];
  /**
   * Placeholder minuscul (JPEG ~16px lat, incarcat direct ca data: URI) generat la
   * import alaturi de miniatura reala — afisat instant, blurat, cat timp miniatura
   * din db.thumbnails se incarca asincron (fetch separat, alt "tabel"). Cateva sute
   * de octeti; stocat direct pe PhotoRecord (nu blob separat) tocmai ca sa fie
   * disponibil SINCRON din PhotoView, fara alt round-trip async la primul randare.
   * Optional: absent pe inregistrari importate inainte de aceasta functie.
   */
  lqip?: string;
  /**
   * Ajustari de baza non-destructive (expunere/contrast/saturatie/temperatura/
   * tinta/highlights/shadows) — vezi core/imageAdjust.ts. Absent sau toate
   * valorile 0 = fara nicio ajustare (fotografia ramane exact ca la import);
   * nu necesita bump de schema Dexie (camp neindexat, exact ca lqip/colorLabel
   * de mai sus). Originalul si preview-ul/miniatura stocate NU sunt modificate
   * niciodata — ajustarile se aplica live, la cerere, pe un canvas separat.
   */
  edits?: EditAdjustments;
  /**
   * Alegerea clientului ('galerie client cu feedback', vezi core/export/clientGallery.ts
   * + core/export/clientFeedback.ts) — importata din JSON-ul descarcat de client din
   * galeria HTML statica trimisa de fotograf, potrivita pe `id` (fallback `fileName`).
   * Distinct de `status`/`rating` (deciziile FOTOGRAFULUI): un client poate aprecia o
   * poza pe care fotograful a respins-o, si invers — ambele axe raman vizibile separat.
   * Absent = niciun feedback de client importat inca; nu necesita bump de schema Dexie
   * (camp neindexat, exact ca `colorLabel`/`rating`/`genre` de mai sus).
   */
  clientFeedback?: 'like' | 'dislike';
  /**
   * URI content:// nativ Android al fisierului original (MediaLibraryPlugin.kt,
   * ACTION_OPEN_DOCUMENT cu permisiune persistenta) — spre deosebire de
   * FileHandleRecord (File System Access API, doar desktop), acesta e ce
   * permite `deleteRejectedPhotos` (state/store.ts) sa ceara stergerea de pe
   * telefon, prin dialogul de confirmare al sistemului
   * (MediaStore.createTrashRequest — tehnic Cos de gunoi, prezentata insa
   * utilizatorului ca definitiva, vezi MediaLibraryPlugin.kt). Absent pentru:
   * poze importate pe web/PWA, poze importate pe Android prin
   * <input type="file"> (plasa de siguranta, nu retine URI-ul), si orice poza
   * importata INAINTE de aceasta functie — in toate aceste cazuri, stergerea
   * ramane manuala din galerie. Nu necesita bump de schema Dexie (camp
   * neindexat, exact ca `colorLabel`/`lqip` de mai sus).
   */
  mediaUri?: string;
  /**
   * Pus deoparte din coada de triaj: bon, factură, captură de ecran.
   * Statusul rămâne `review` (nu e o decizie de păstrat/respins), dar
   * `isReviewQueue` nu le numără la „De verificat”.
   */
  /** `received` = felicitare sau meme primit (core/received.ts). */
  aside?: 'document' | 'screenshot' | 'received';
}

export type ColorLabel = 'none' | 'red' | 'yellow' | 'green' | 'blue' | 'purple';
/** Toate etichetele asignabile, EXCLUZAND 'none' (care inseamna "fara eticheta", nu o culoare reala) — sursa unica pentru orice UI de asignare/filtrare. */
export const COLOR_LABELS: Exclude<ColorLabel, 'none'>[] = ['red', 'yellow', 'green', 'blue', 'purple'];

export interface ThumbnailRecord {
  photoId: string;
  blob: Blob;               // JPEG ~512px pentru grila
}

export interface PreviewRecord {
  photoId: string;
  blob: Blob;               // JPEG ~2048px pentru evaluarea claritatii (zoom 100%)
}

export interface OriginalRecord {
  photoId: string;
  blob: Blob;                // fisierul original, byte-cu-byte (pentru export "format original")
  fileName: string;
  type: string;
}

/**
 * Referinta usoara catre fisierul original de pe disc (File System Access API),
 * folosita IN LOC de OriginalRecord.blob cand browserul o suporta — un handle
 * e cateva zeci de octeti (nu MB/zeci de MB per poza), asa ca nu risca
 * QuotaExceededError pe importuri mari. FileSystemFileHandle e clonabil
 * structural in IndexedDB (Chromium); getFile()/permisiunile sunt verificate
 * la citire (vezi filePicker.ts reacquireFile).
 */
export interface FileHandleRecord {
  photoId: string;
  handle: import('./filePicker').FileSystemFileHandleLike;
}

export interface FaceInsight {
  box: [number, number, number, number];
  faceScore: number;
  smile: number;
  eyesOpen: { left: number; right: number };
  isBlinking: boolean;
  /**
   * Înclinarea capului sus/jos, în grade (calea mesh, core/nativeFaceMesh.ts). Optional: absentă pe
   * ML Kit, pe web și pe înregistrările vechi. Deosebește „privește în jos” de clipit (core/contentNotes.ts).
   */
  pitch?: number;
  personId: string | null;
  personName: string | null;
  similarity: number;
  embedding?: number[];
  /** Persoanele despre care omul a spus „nu e el/ea” pe fața asta — recunoașterea automată nu le mai pune. */
  notPersonIds?: string[];
  /**
   * Vectorul complet de emotie (7 clase, model FER standard) — smile ramane
   * pastrat separat pentru compatibilitate, dar engagement e derivat din
   * TOATE emotiile (happy+surprise pozitive, angry/disgust/sad/fear negative),
   * nu doar zambet. Optional: inregistrarile vechi nu au acest camp.
   */
  emotion?: { happy: number; surprise: number; neutral: number; negative: number };
  /** Supărarea (tristețe, furie, teamă) citită de FER+, 0..1; absentă = necitită. Cu geometria feței: plâns (core/evidence.ts). */
  distress?: number;
  /**
   * Contact vizual estimat (0..1), din unghiul capului (yaw/pitch fata de
   * camera) + offset-ul irisului fata de centrul ochiului (Human.js
   * rotation.gaze). Foloseste doar MAGNITUDINEA acestor semnale, nu directia —
   * nu conteaza daca subiectul se uita stanga sau dreapta, doar CAT de departe
   * e de a privi direct spre camera. Optional: necesita mesh de 478 puncte
   * (iris activat) si o fata suficient de mare/clara.
   */
  eyeContact?: number;
  /**
   * Gura vizibil deschisa (Mouth Aspect Ratio geometric, din mesh — acelasi
   * principiu ca eyeOpenness/EAR pentru clipit), fara nicio judecata de
   * emotie inca. Folosit impreuna cu `emotion` ca sa deosebim un zambet larg
   * / o expresie de surpriza (dorite) de un moment "la mijlocul vorbirii"
   * sau cascat (nedorit) — vezi groupAwkwardRatio pe AnalysisRecord.
   */
  mouthOpen?: boolean;
  /**
   * Catchlight ("lumina in ochi") — un punct mic si luminos reflectat pe
   * cornee, reper clasic de portret ("privire vie" vs. ochi "stinsi"). Vezi
   * detectCatchlight in worker. Optional: absent pe inregistrari vechi
   * (dinainte de aceasta functie), tratat neutru, nu ca "fara catchlight".
   */
  catchlight?: boolean;
}

export interface AnalysisRecord {
  photoId: string;
  faces: FaceInsight[];
  faceCount: number;
  knownFaceCount: number;
  strangerCount: number;
  bestSmile: number;
  allEyesOpen: boolean;
  sharpness: number;
  exposure: number;
  sceneType: 'portrait' | 'group' | 'landscape' | 'detail';
  aiScore: number;
  analyzedAt: number;
  /**
   * CU CE motor de fete au fost masurate semnalele faciale ale acestei poze.
   *
   * Exista pentru un singur motiv, si e unul serios: cele doua cai
   * (core/faceEngine.ts) produc `smile`/`eyesOpen`/casete pe scari diferite, iar
   * intr-o serie care le amesteca "cel mai bun cadru" ar compara mere cu pere
   * fara sa dea nicio eroare. Cu campul asta, amestecul se poate MASURA (vezi
   * hasMixedFaceEngines) si reparat printr-o re-analiza.
   *
   * ABSENT = 'mlkit': inregistrarile de dinaintea campului vin, prin definitie,
   * de pe singura cale care exista atunci.
   */
  faceEngine?: import('./faceEngine').FaceEngine;
  /**
   * Compozitie, calculata geometric din pozitia subiectului principal (fata
   * cea mai mare) fata de cadru — 0..1, 1 = aliniere ideala. Optionale: pozele
   * fara fete nu au subiect detectabil, iar inregistrarile mai vechi (dinainte
   * de aceasta functie) nu le au deloc — extractFeatures (ContextEngine)
   * trateaza absenta ca neutru (0.5), nu ca zero.
   */
  ruleOfThirds?: number;   // regula treimilor: cat de aproape e centrul fetei de o intersectie de treimi
  headroom?: number;       // spatiul deasupra capului: 0 = fata lipita de margine, 1 = in zona ideala
  /** topFactors din predictia ContextEngine la momentul importului — "de ce" a primit poza acest scor. */
  aiFactors?: { feature: string; contribution: number }[];
  /**
   * Cat de putin se poate baza cineva pe `aiScore` PENTRU ACEASTA POZA — vezi
   * uncertaintyOf() in learning/ContextEngine.ts. 0 = raspuns limpede, 1 =
   * motorul chiar nu stie. Optional: inregistrarile de dinaintea acestei
   * functii nu-l au, iar apelantii trateaza absenta ca "nu se stie", nu ca 0.
   */
  aiUncertainty?: number;
  /**
   * Cat din `aiScore` vine din gustul utilizatorului si nu din regulile
   * generale de fotografie — vezi Prediction.personalDelta. -100..100.
   * Optional: inregistrarile de dinaintea acestei functii nu-l au.
   */
  aiPersonalDelta?: number;
  /**
   * Scorare de GRUP (toate fetele, nu doar cea mai buna) — problema clasica la
   * poze cu mai multe persoane: mereu cineva clipeste. 0..1, fractiunea de fete
   * cu ochii deschisi / care zambesc. Optional: doar cand faceCount > 0.
   */
  groupEyesOpenRatio?: number;
  groupSmileRatio?: number;
  /**
   * Fractiunea de fete cu o expresie "stanjenitoare" — gura vizibil deschisa
   * (mouthOpen) FARA sa fie explicata de un zambet sau o surpriza reala
   * (emotion.happy/surprise scazute): tipic un moment prins "la mijlocul
   * vorbirii" sau un cascat, nu o expresie pe care fotograful si-ar dori-o
   * intr-o poza aleasa. 0..1. Optional: doar cand faceCount > 0.
   */
  groupAwkwardRatio?: number;
  /**
   * Fractiunea de fete cu un zambet AUTENTIC (marker Duchenne — zambet real +
   * ochi usor ingustati, nu doar gura care zambeste) — vezi
   * GENUINE_SMILE_EYE_THRESHOLD in worker pentru datele de calibrare reale
   * (90 de fete, diferenta mare intre grupul autentic/fortat). Complementar
   * fata de groupSmileRatio/bestSmile (care masoara CAT de mult se zambeste,
   * nu CAT de autentic e). 0..1. Optional: doar cand faceCount > 0 SI lumina
   * nu e 'hard' (lightQuality) — ochi ingustati intr-o lumina puternica/directa
   * pot insemna clipit de la soare, nu zambet, deci evitam sa facem vreo
   * afirmatie cand nu putem distinge sigur intre cele doua.
   */
  groupGenuineSmileRatio?: number;
  /**
   * Fractiunea de fete cu catchlight (vezi FaceInsight.catchlight) — un reper
   * clasic de portret profesionist ("privire vie"), independent de zambet/
   * ochi deschisi. Nu e calibrat pe date reale (spre deosebire de
   * groupGenuineSmileRatio) — pragurile din detectCatchlight sunt o
   * aproximare rezonabila de cunostinte generale de fotografie. 0..1.
   * Optional: doar cand faceCount > 0.
   */
  groupCatchlightRatio?: number;
  /**
   * Fractiunea de fete cu ten "natural" (fara cast de culoare de la un balans
   * de alb gresit) — vezi hasNaturalSkinTone in worker. Diferit de
   * colorHarmonyScore (care judeca TOATA paleta cadrului, nu specific tenul).
   * Nu e calibrat pe date reale (la fel ca groupCatchlightRatio) — banda de
   * hue folosita e un reper din literatura de skin-detection, nu o calibrare
   * proprie. 0..1. Optional: doar cand exista cel putin o fata unde tenul a
   * putut fi masurat (regiune suficient de mare/saturata).
   */
  groupSkinToneNaturalRatio?: number;
  /** Media contact-vizual (eyeContact) pe toate fetele — 0..1. Optional: doar cand faceCount > 0. */
  avgEyeContact?: number;
  /** Claritatea măsurată pe față a fost verificată (lumin/faceFocus.ts) — nu se mai repetă. */
  faceFocusChecked?: boolean;
  /** Media "engagement" (expresie pozitiva vs negativa) pe toate fetele — 0..1. Optional: doar cand faceCount > 0. */
  avgEngagement?: number;
  /**
   * Histograma pe versiunea redusa (320px) deja calculata pentru claritate —
   * fractiune de pixeli aproape complet alb / aproape complet negru, adica
   * detaliu pierdut in highlights/shadows. 0 = fara clipping, 1 = tot cadrul.
   */
  highlightClipping?: number;
  shadowClipping?: number;
  /**
   * Claritatea celor mai clare zone din cadru (media celor mai clare două
   * pătrate dintr-o grilă 4×4), pe aceeași scară 0..100 ca `sharpness`.
   * Un subiect clar pe un fundal topit are `sharpness` mic și `peakSharpness`
   * mare; o poză mișcată sau neclară le are pe amândouă mici. Absent la pozele
   * analizate înainte de câmp — atunci judecata rămâne cea de dinainte.
   * Vezi core/qualityJudge.ts.
   */
  peakSharpness?: number;
  /**
   * La un grup: fracția fețelor PRINCIPALE (core/blinkVerdict.mainFaces — fără
   * trecătorii mici din fundal) cu ochii deschiși. `allEyesOpen` spune doar dacă
   * poza e „cu ochii închiși” după regula omului (fața principală sau jumătate
   * din grup); asta spune și când clipește UNUL singur, ca dintr-o rafală să
   * rămână cadrul în care nu clipește nimeni. Doar la 2+ fețe; absent = nemăsurat.
   */
  mainEyesOpenRatio?: number;
  /**
   * Cât de egal e detaliul pe direcții (0..1): energia celei mai slabe din
   * patru direcții față de cea mai puternică. Aparatul tremurat lasă o urmă
   * într-o singură direcție, deci valoarea scade mult (sub ~0,2); o poză
   * obișnuită stă pe la 0,26–0,5. Absent = nemăsurat.
   */
  motionRatio?: number;
  /**
   * Cât de ascuțite sunt marginile (0,08 = întinse, ~0,35 = clare): pe fața principală, la jumătate de
   * rezoluție și la rezoluție întreagă, și în cele mai clare zone ale cadrului. Prinde poza mișcată cu
   * mult contrast, pe care `sharpness` o dă drept clară. Absent = nemăsurat. Vezi core/edgeDetail.ts.
   */
  faceEdge?: number;
  faceEdgeFine?: number;
  faceStreak?: number;
  frameEdge?: number;
  /** Urma de mișcare a cadrului întreg (core/edgeDetail.ts). */
  sweepEdge?: number;
  sweepStreak?: number;
  /** Cât din poză acoperă un deget pus peste obiectiv (core/lensCover.ts). */
  lensCover?: number;
  /**
   * Luminanța sub care stau 99% din pixeli (0..100). O scenă de noapte cu
   * luminile aprinse are expunerea medie mică, dar luminile sus; o poză doar
   * subexpusă le are pe toate jos. Absent = nemăsurat.
   */
  brightLevel?: number;
  /**
   * Inclinarea orizontului fata de linia perfect orizontala, in grade (0 =
   * perfect drept). Calculata din directia dominanta a gradientilor de margine
   * — doar pentru poze fara fete (unde compozitia geometrica pe fata principala
   * nu se aplica). Optional: absenta = nu s-a putut estima (prea putine
   * margini clare, ex. cer uniform).
   */
  horizonTiltDeg?: number;
  /**
   * Metadate EXIF reale, citite direct din octetii fisierului original
   * (core/exifParser.ts) — createImageBitmap/canvas NU expun deloc EXIF.
   * Optionale: poze fara EXIF (PNG/WebP, sau JPEG cu metadate sterse).
   */
  iso?: number;
  fNumber?: number;        // f/X (diafragma)
  exposureTime?: number;   // secunde (1/250 -> 0.004)
  focalLength?: number;    // mm
  /**
   * "Panou de informatii extins" (plan 3.2.2) — restul metadatelor EXIF utile
   * pentru camera/obiectiv/locatie, dincolo de campurile de mai sus (folosite
   * direct pentru scorare). Vezi core/exifParser.ts pentru ce anume citesc.
   */
  cameraMake?: string;
  cameraModel?: string;
  lensModel?: string;
  exifSoftware?: string;
  exifArtist?: string;
  exifCopyright?: string;
  exposureBias?: number;
  meteringMode?: string;
  flashFired?: boolean;
  whiteBalance?: 'auto' | 'manual';
  focalLength35mm?: number;
  /** Eroarea de pozitionare declarata de aparat, in metri — vezi core/exifParser.ts. */
  gpsAccuracyM?: number;
  gpsLatitude?: number;
  gpsLongitude?: number;

  /**
   * Metadate IPTC-IIM (segment Photoshop APP13, distinct de EXIF/XMP) — vezi
   * core/iptcParser.ts. Multe fluxuri profesionale (agentii foto, Photo
   * Mechanic, exporturi Lightroom mai vechi) inca scriu doar IPTC-IIM.
   */
  /**
   * Descriere scrisa de Gemini Nano, pe telefon (vezi
   * core/nativeImageDescription.ts). Ceruta bucata cu bucata, la apasare — NU
   * la import: e un model de limbaj, nu o masuratoare, si n-are ce cauta pe
   * drumul critic al unui import de o mie de poze.
   *
   * Separata de iptcCaption cu buna stiinta: aia e ce a scris un OM (sau alt
   * program) in fisier, si nu se suprascrie niciodata cu ce a ghicit o masina.
   *
   * E in ENGLEZA — atat suporta API-ul deocamdata. Vezi nota din bridge.
   */
  aiDescription?: string;
  /** Descrierea tradusă în limba aplicației (OPUS-MT, pe telefon) și limba ei. */
  aiDescriptionTr?: string;
  aiDescriptionLang?: string;

  iptcByline?: string;
  iptcCaption?: string;
  iptcHeadline?: string;
  iptcCredit?: string;
  iptcSource?: string;
  iptcCopyright?: string;
  iptcCity?: string;
  iptcCountry?: string;
  iptcKeywords?: string[];

  // ── Analiza estetica avansata ──────────────────────────────────────────
  // Toate calculate geometric/statistic direct din pixeli (Sobel, histograme
  // HSV, varianta locala) sau din campurile deja detectate (fete, EXIF) —
  // fara modele ML noi. Optionale: absente pe inregistrari mai vechi,
  // tratate ca neutre in ContextEngine (extractFeatures), nu ca zero.
  /** Scor agregat de compozitie (0..1) — combina treimile/headroom (subiect uman)
   *  sau liniile directoare/simetria/spatiul negativ (scene fara fete). */
  compositionScore?: number;
  /** Concentrare puternica a muchiilor pe directii convergente/diagonale dominante. */
  leadingLinesDetected?: boolean;
  /** Jumatatea stanga a cadrului e aproape o oglinda a celei drepte (harta de muchii). */
  symmetryDetected?: boolean;
  /** Fractiune din cadru cu detaliu local scazut (zone "goale" — cer, perete, fundal uniform), 0..1. */
  negativeSpaceScore?: number;
  /** Duritatea luminii, din distributia contrastului local (Sobel): 'hard' = umbre nete/contrast mare. */
  lightQuality?: 'soft' | 'hard' | 'mixed' | 'unknown';
  /** Nuanta calda dominanta (portocaliu/auriu) + ora capturii apropiata de rasarit/apus — semnal aproximativ. */
  goldenHourDetected?: boolean;
  /**
   * Subiectul principal e mai clar decat fundalul (claritate locala box
   * subiect vs. rest). Subiectul e fata cea mai mare cand exista fete, sau —
   * pentru poze fara oameni (macro, produs, animale) — cel mai mare obiect
   * detectat de CenterNet cu incredere rezonabila (vezi mainObjectBox in
   * worker), NU tot cadrul: la fel ca la un portret, un fundal difuz
   * (bokeh) intentionat nu trebuie sa penalizeze o poza cu subiectul clar.
   */
  subjectInFocus?: boolean;
  /** Diferenta de claritate subiect/fundal, calitativa — 'n/a' cand nu exista niciun subiect (fata sau obiect) de comparat. */
  bokehQuality?: 'good' | 'average' | 'poor' | 'n/a';
  /** Armonia paletei de culori (0..1) — complementara/analoaga = scor mare, culori dezordonate = scor mic. */
  colorHarmonyScore?: number;
  /** Cele mai frecvente 3 culori din cadru (cuantizate), format hex — pentru afisare/paleta. */
  dominantColors?: string[];
  /** Eticheta compusa din tipul de scena + varsta estimata a subiectului principal (cand e disponibila). */
  sceneSemantic?: string;
  /**
   * Etichete generale de obiect/scena (ex. "seashore", "golden retriever", "mountain bike"),
   * dintr-un clasificator ImageNet generic (MobileNetV2) — spre deosebire de sceneSemantic
   * (derivat din fetele detectate), acestea functioneaza si pe cadre fara oameni. Optionale:
   * absente daca modelul de clasificare nu s-a putut incarca (degradare graduala, ca
   * aiDegraded) sau pe inregistrari dinaintea acestei functii.
   */
  sceneTags?: string[];
  /**
   * Fractiune din cadru acoperita de text detectat (OCR) — 0..1, aproximare
   * (suma ariilor cutiilor de text, nu o uniune reala). Doar pe Android nativ
   * (core/nativeAnalysis.ts, plugin-ul TextRecognition), calculat DOAR cand
   * fotografia nu are nici fete nici sceneTags — semnal pentru
   * importPipeline.ts:hasNoRecognizableSubject ca sa prinda documente/
   * capturi de ecran care altfel ar trece drept "fara subiect recognoscibil"
   * fara sa fie marcate distinct. Absent pe web/PWA (pipeline-ul JS nu are OCR).
   */
  textCoverage?: number;
  /** Imagine lungă, fără date de aparat: textul citit spune dacă e afiș sau ecran (true) ori poză (false). Lipsă = încă necitită. */
  posterText?: boolean;
  /** S-a căutat deja text mare pe ea (lumin/receivedPass.ts). */
  receivedChecked?: boolean;
  /**
   * TEXTUL citit de OCR, nu doar cat la suta din cadru acopera — vezi
   * core/photoText.ts pentru de ce merita pastrat si cat.
   *
   * Camp simplu, NEINDEXAT: cautarea il parcurge liniar odata cu restul
   * campurilor de text ale pozei (nume de fisier, persoane, etichete), pe
   * pozele deja incarcate in memorie, deci un index n-ar avea ce grabi si ar
   * cere o versiune noua de schema pentru nimic.
   *
   * Absent pe web/PWA (nu exista OCR acolo) si absent pe pozele pe care OCR-ul
   * nici nu ruleaza — adica majoritatea. Nu pleaca nicaieri, ca tot ce e aici.
   */
  ocrText?: string;
  /**
   * Embedding general de similaritate vizuala (continut, NU identitate) —
   * MediaPipe Image Embedder + MobileNetV3-small (core/nativeImageEmbedder.ts).
   * Doar Android nativ, si doar cand faceCount === 0: pentru poze CU fete,
   * embedding-urile faciale (FaceInsight.embedding) sunt deja semnalul
   * puternic folosit de hashCompare.worker.ts la rafinarea seriilor/duplicatelor;
   * acesta acopera exact golul ramas — rafale FARA oameni (peisaje, animale),
   * care altfel cad pe un semnal mult mai slab (compozitie/armonie culori).
   */
  imageEmbedding?: number[];
  /**
   * Cât de frumoasă e poza, din perechile CLIP-IQA
   * (core/clip/clipEngine.ts), scara 1–10. Doar Android, după ce modelul CLIP
   * s-a descărcat; absent = necunoscut (neutru în ContextEngine).
   */
  aesthetic?: number;
  /** Embedding-ul CLIP (512, normalizat), la toate pozele — gust, serii, calitate. Doar Android. */
  clipEmbedding?: number[];
  /** CLIP-IQA 0..1: media descrierilor „clară / bine expusă / bună” față de opusul lor. */
  clipQuality?: number;
  /** Bucuria celei mai vesele fețe (FER+, 0..1): râs adevărat, nu zâmbet de poză. Doar Android. */
  joy?: number;
  /**
   * Animalul ca individ, nu doar specia din sceneTags.
   *
   * `petLabel` e eticheta ML Kit („dog”). `petEmbedding` e MobileNetV3-small
   * pe decupaj — embedding de scenă, Apache 2.0, nu o biometrică. `petName`
   * e numele dat de om („Rex”). Absente pe pozele vechi și pe cadrele fără animal.
   */
  petLabel?: string;
  petEmbedding?: number[];
  petName?: string;
  /**
   * true daca cel putin o persoana detectata (MediaPipe Pose Landmarker,
   * core/nativePoseDetection.ts) pare sa aiba o extremitate (mana/incheietura
   * sau picior/glezna) taiata de marginea cadrului — landmark aproape de
   * margine SI cu incredere de vizibilitate scazuta (MediaPipe extrapoleaza
   * punctele din afara cadrului, cu incredere redusa). Doar Android nativ, si
   * doar cand faceCount > 0 (fara consumator pentru poze fara oameni). NU
   * verificat pe un set mare de poze reale — o prima aproximare rezonabila,
   * de recalibrat daca la testare pe device se dovedeste prea sensibila/insensibila.
   */
  bodyCroppedAtEdge?: boolean;
  /** Omul se vede întreg: glezne și încheieturi văzute (nu ghicite) în cadru. Doar asta dovedește „încape tot în cadru”. */
  bodyWhole?: boolean;
  /**
   * Postura NU a fost calculată încă, deși poza are fețe: la prima privire,
   * analiza completă sare peste Pose (un model MediaPipe întreg per poză cu
   * oameni, pentru un singur semnal mic), iar semnalul se completează în
   * fundal, după prima privire (vezi importPipeline, trecerea amânată).
   * Absent = nimic de completat (fie s-a calculat, fie nu se aplică).
   */
  posePending?: boolean;
  /**
   * Fețele NU au fost căutate încă: poza are doar claritatea și lumina din prima citire (core/lightAnalysis.ts),
   * deci `faceCount: 0` înseamnă „nemăsurat”, nu „fără oameni”. `false` = analiza completă s-a făcut.
   */
  facesPending?: boolean;
  /**
   * Căutarea de fețe pe bucăți (3×3) NU a rulat încă, deși poza părea să aibă
   * oameni fără nicio față găsită în cadrul întreg: la prima privire rămâne
   * doar detecția întreagă, iar bucățile rulează în fundal, după prima privire
   * (vezi importPipeline, trecerea amânată). Absent = nimic de completat.
   */
  tilesPending?: boolean;
  /**
   * Fețele au fost căutate și pe bucăți: 2 = 2×2 (o familie în cadru), 3 = și 3×3 (oameni departe).
   * Absent = doar pe poza întreagă. „Trimite protejat” nu mai caută ce s-a căutat deja.
   */
  facesSearched?: 2 | 3;
  /** Cu ce generație de măsurători s-a citit poza (MEASURE_VERSION). Absent = înainte de 4.0. */
  measured?: number;
}

/**
 * Folder personalizat (cerinta directa a utilizatorului: "sa am posibilitatea
 * sa creez foldere, sa le denumesc si sa pun anumite poze in ele") — distinct
 * de folderLabel (core/exportPhotos.ts), care deriva automat un folder din
 * persoane/scena la export. Aici utilizatorul decide EXPLICIT numele si
 * apartenenta, independent de orice semnal AI. Apartenenta traieste pe
 * `memberIds` (nu pe PhotoRecord) — o poza poate fi in mai multe foldere
 * simultan (N:M), fara sa atinga deloc schema tabelei `photos`.
 */
export interface CollectionRecord {
  id: string;
  name: string;
  createdAt: number;
  memberIds: string[];
  /**
   * "Dosar privat" (plan modernizare, core/vault.ts) — un singur folder cu
   * acest flag exista per biblioteca (getOrCreateVaultCollection), filtrat
   * explicit din Albume/selectorul de foldere si din grila principala cat
   * timp nu e deblocat cu PIN in sesiunea curenta. Absent/false = folder
   * normal, vizibil mereu (comportament neschimbat); nu necesita bump de
   * schema Dexie (camp neindexat, exact ca restul campurilor optionale din
   * PhotoRecord de mai sus).
   */
  isPrivate?: boolean;
}

export interface KnownPerson {
  id: string;
  name: string;
  embeddings: number[][];
  updatedAt: number;
  /**
   * Cand a fost inrolata prima data. Separat de `updatedAt`, care se muta la
   * fiecare referinta adaugata — vezi core/activePersons.ts, unde ordinea de
   * inrolare decide cine ramane activ fara abonament. Absent pe inregistrarile
   * de dinainte de camp: acolo se cade pe `updatedAt`, fara migrare.
   */
  enrolledAt?: number;
}

export interface ContextModelRecord {
  contextKey: string;
  weights: Record<string, number>;
  bias: number;
  featureStats: Record<string, { mean: number; m2: number; n: number }>;
  sampleCount: number;
  updatedAt: number;
}

/**
 * "Cu ce seamana pozele pe care le pastrezi" — doua centroide (medii) peste
 * embedding-urile de continut ale pozelor pastrate, respectiv respinse.
 *
 * De ce exista: embedding-ul de 1024 de dimensiuni (AnalysisRecord.imageEmbedding)
 * se calculeaza deja pentru fiecare poza fara fete, dar era folosit EXCLUSIV la
 * detectia de duplicate (hashCompare.worker.ts) — un semnal semantic complet
 * platit si complet ignorat la scorare. Cu el, motorul poate invata ce fel de
 * CONTINUT tii (peisaje de munte, animalul tau, mancare) si ce arunci
 * (capturi de ecran, poze de pereti), nu doar cat de clara/expusa e poza.
 *
 * Un singur rand ('current'). Medie incrementala, deci costul e O(1) per
 * decizie si nu tine minte nicio poza individuala — doar directia generala.
 */
export interface EmbeddingMemoryRecord {
  /** 'current' = embedding-ul MobileNet (1024); 'clip' = CLIP ViT-B/32 (512), la toate pozele. */
  id: 'current' | 'clip';
  /** Suma embedding-urilor pastrate (impartita la keptCount da centroida). */
  keptSum: number[];
  keptCount: number;
  rejectedSum: number[];
  rejectedCount: number;
  updatedAt: number;
}

/**
 * Ce SUBIECTE pastrezi si ce arunci, dupa etichetele de scena — vezi
 * learning/tagMemory.ts. Distinct de EmbeddingMemoryRecord fiindca etichetele
 * exista la ORICE poza, iar embedding-ul de continut doar la pozele fara fete.
 *
 * Un singur rand ('current'). Doar numaratori — nicio poza nu e retinuta.
 */
export interface TagMemoryRecord {
  id: 'current';
  /** eticheta -> de cate ori a aparut pe o poza pastrata / respinsa */
  tags: Record<string, { kept: number; rejected: number }>;
  keptTotal: number;
  rejectedTotal: number;
  updatedAt: number;
}

export interface CorrectionRecord {
  id?: number;
  photoId: string;
  contextKey: string;
  features: Record<string, number>;
  aiDecision: boolean;
  userDecision: boolean;
  /**
   * Scorul motorului pentru poza asta, 0..100, la momentul deciziei.
   *
   * `aiDecision` de mai sus spune doar ce a PROPUS motorul; scorul spune cat de
   * SIGUR era. Fara el se poate masura cat de des are dreptate, dar nu si daca
   * "65" inseamna ceva — iar increderea in scor e exact ce hotaraste ce se
   * decide singur si ce ajunge in coada de verificat (vezi scoreThresholds.ts).
   *
   * Optional: corectiile scrise inainte de acest camp n-au cum sa-l aiba, iar
   * calibrarea le ignora pur si simplu, in loc sa presupuna o valoare.
   */
  aiScore?: number;
  ts: number;
}

/**
 * Istoric de decizii MANUALE (Selecteaza/Respinge), pentru undo — separat de
 * CorrectionRecord (care alimenteaza ContextEngine si NU e revertit la undo:
 * a "de-antrena" corect un pas de gradient online nu e o operatie sigura/
 * curata, iar impactul unui singur pas e oricum mic; undo aici inseamna doar
 * "arata-mi din nou ce am vazut inainte de decizie", nu "sterge ce a invatat
 * modelul din ea").
 */
export interface HistoryRecord {
  id?: number;
  photoId: string;
  previousStatus: PhotoRecord['status'];
  newStatus: PhotoRecord['status'];
  ts: number;
}

/**
 * O faptă a AI-ului, scrisă în jurnalul de activitate (lumin/AiJournal.tsx):
 * ce a hotărât singur, când, pe ce poză. Separat de `history` (care e stiva
 * de anulare a omului — amestecate, „anulează" ar fi putut anula o hotărâre
 * de fundal în locul uneia a omului). Jurnalul e temelia încrederii pentru
 * autonomia viitoare: întâi vezi tot ce face, abia apoi îl lași singur.
 */
export interface AiJournalRecord {
  id?: number;
  at: number;
  kind: 'redecide' | 'series';
  photoId?: string;
  from?: PhotoRecord['status'];
  to?: PhotoRecord['status'];
  /** Pentru 'series': câte cadre are seria și la câte le-a schimbat starea. */
  count?: number;
  changed?: number;
}

// ── Database ─────────────────────────────────────────────────────────────────

/**
 * Vectorul CLIP al unei poze — "despre ce e poza asta", intr-un spatiu in care
 * si cuvintele au coordonate (vezi core/clip/).
 *
 * TABELA SEPARATA, si sunt doua motive, amandoua practice:
 *
 * 1. AnalysisRecord e deja greu. Contine embedding-ul de continut si cate unul
 *    pentru fiecare fata, iar comentariile din InsightsPanel/store explica de ce
 *    `db.analyses.toArray()` pe o biblioteca mare trage zeci de MB in memorie ca
 *    sa citeasca trei campuri mici. Inca 512 de numere pe rand ar inrautati fix
 *    problema aia, pe drumuri care n-au nevoie de vector.
 * 2. Functia e OPTIONALA si se poate opri. Cand utilizatorul o opreste, datele
 *    ei trebuie sa dispara — iar `db.clipEmbeddings.clear()` e o operatie, nu o
 *    parcurgere a intregii biblioteci care rescrie fiecare analiza.
 *
 * `modelId` sta pe FIECARE rand, nu o singura data undeva global: dupa o
 * schimbare de model, biblioteca are legitim vectori din doua spatii, iar
 * cei vechi trebuie sa poata fi recunoscuti si ignorati unul cate unul. Vezi
 * regula din core/clip/clipVector.ts — vectori din modele diferite nu se
 * compara niciodata.
 */
/*
 * ACTUALIZARE (S9-1, valul 16): tabela a devenit depozitul TUTUROR vectorilor unei poze — CLIP,
 * imagine, animal, fețe — scoși din rândurile `analyses` de stratul din core/vectorStore.ts, care îi
 * scrie și îi pune la loc transparent. Din acest motiv tabela NU se mai golește niciodată în bloc
 * (panoul de laborator șterge doar rândurile lui, cele fără `v`).
 */
export interface ClipEmbeddingRecord {
  photoId: string;
  /** Vezi ClipManifest.id — identitatea exacta a modelului, cu cuantizare si revizie. */
  modelId: string;
  /**
   * Float32Array, nu number[]: IndexedDB stocheaza tablourile tipizate nativ
   * (structured clone), deci 512 dimensiuni ocupa 2 KB in loc de ~4-6 KB, si
   * nu trec prin serializare la fiecare citire.
   */
  values?: Float32Array;
  /** Fostul AnalysisRecord.imageEmbedding (1024). Vezi core/vectorStore.ts. */
  imageValues?: Float32Array;
  /** Fostul AnalysisRecord.petEmbedding. */
  petValues?: Float32Array;
  /** Fostele faces[i].embedding, în aceeași ordine ca AnalysisRecord.faces (null = fără amprentă). */
  faceValues?: (Float32Array | null)[];
  /** Cand a fost calculat — ca sa se poata recalcula cele vechi fara sa le stergi pe toate. */
  ts: number;
  /** 2 = rând scris de stratul din core/vectorStore.ts (vectorii unei poze). Absent = rând de laborator. */
  v?: number;
}

export class LuminDB extends Dexie {
  photos!: Table<PhotoRecord, string>;
  thumbnails!: Table<ThumbnailRecord, string>;
  previews!: Table<PreviewRecord, string>;
  originals!: Table<OriginalRecord, string>;
  fileHandles!: Table<FileHandleRecord, string>;
  analyses!: Table<AnalysisRecord, string>;
  persons!: Table<KnownPerson, string>;
  contextModels!: Table<ContextModelRecord, string>;
  embeddingMemory!: Table<EmbeddingMemoryRecord, string>;
  clipEmbeddings!: Table<ClipEmbeddingRecord, string>;
  tagMemory!: Table<TagMemoryRecord, string>;
  corrections!: Table<CorrectionRecord, number>;
  history!: Table<HistoryRecord, number>;
  aiJournal!: Table<AiJournalRecord, number>;
  albums!: Table<AlbumRecord, string>;
  safCopies!: Table<SafCopyRecord, [string, string]>;
  collections!: Table<CollectionRecord, string>;
  /** Amprentele etapei 1, ca o rescanare să nu mai decodeze aceeași poză. */
  stageOneCache!: Table<StageOneCacheRecord, string>;
  /** Ce a mutat Cherrypic în coșul Android: Galeria Xiaomi/Samsung nu arată acel coș (raportat). */
  trashed!: Table<TrashedRecord, string>;

  constructor() {
    super('lumin-culler-v2');
    this.version(1).stores({
      photos: 'id, capturedAt, status, dHash',
      thumbnails: 'photoId',
      analyses: 'photoId, sceneType, aiScore',
      persons: 'id, name',
      contextModels: 'contextKey',
      corrections: '++id, contextKey, ts'
    });
    this.version(2).stores({
      photos: 'id, capturedAt, status, dHash, groupId',
      thumbnails: 'photoId',
      previews: 'photoId',
      analyses: 'photoId, sceneType, aiScore',
      persons: 'id, name',
      contextModels: 'contextKey',
      corrections: '++id, contextKey, ts'
    });
    // v3: pastram fisierul original doar pentru pozele SELECTATE (nu toate cele
    // 1000+ importate) — suficient ca exportul "format original" sa supravietuiasca
    // unui reload de tab (frecvent pe mobil, cand browserul descarca tab-urile
    // puse in fundal), fara sa dublam spatiul ocupat de intregul import.
    this.version(3).stores({
      photos: 'id, capturedAt, status, dHash, groupId',
      thumbnails: 'photoId',
      previews: 'photoId',
      originals: 'photoId',
      analyses: 'photoId, sceneType, aiScore',
      persons: 'id, name',
      contextModels: 'contextKey',
      corrections: '++id, contextKey, ts'
    });
    // v4: istoric de decizii pentru undo ("Anuleaza ultimele 10 decizii") —
    // tabela noua, nu doar campuri adaugate, deci necesita bump de versiune.
    this.version(4).stores({
      photos: 'id, capturedAt, status, dHash, groupId',
      thumbnails: 'photoId',
      previews: 'photoId',
      originals: 'photoId',
      analyses: 'photoId, sceneType, aiScore',
      persons: 'id, name',
      contextModels: 'contextKey',
      corrections: '++id, contextKey, ts',
      history: '++id, ts'
    });
    // v5: handle-uri File System Access API pentru fisierele originale (plan
    // 2.3.4) — tabela noua, separata de `originals` (care ramane blob-ul
    // complet, fallback pentru browserele fara suport pentru API).
    this.version(5).stores({
      photos: 'id, capturedAt, status, dHash, groupId',
      thumbnails: 'photoId',
      previews: 'photoId',
      originals: 'photoId',
      fileHandles: 'photoId',
      analyses: 'photoId, sceneType, aiScore',
      persons: 'id, name',
      contextModels: 'contextKey',
      corrections: '++id, contextKey, ts',
      history: '++id, ts'
    });
    // v6: NU schimba schema (groupId era deja indexat inca din v2) — repara doar
    // datele. Bug real gasit de auditul QA (suggestion, scalabilitate): pozele
    // fara serie/duplicat nu primeau NICIODATA campul groupId (ramanea complet
    // absent, nu doar gol) — IndexedDB exclude din index orice inregistrare al
    // carei camp indexat lipseste, deci interogarea "poze negrupate" din
    // importPipeline.ts nu putea folosi indexul si trebuia sa scaneze intreaga
    // tabela (db.photos.filter(), nu db.photos.where()) la FIECARE import, cost
    // care creste cu marimea totala a bibliotecii, nu doar cu lotul curent.
    // Migrarea de mai jos scrie explicit groupId: '' (sir gol, nu undefined)
    // pentru orice poza negrupata deja existenta — acopera indexul si pentru
    // datele vechi, o singura data, la upgrade. '' ramane falsy identic cu
    // undefined pentru tot codul existent (verificat: fiecare loc din aplicatie
    // testeaza `if (p.groupId)`/`!p.groupId`, niciunul `=== undefined`), deci
    // comportamentul observabil nu se schimba — doar interogarea devine index-backed.
    this.version(6).stores({
      photos: 'id, capturedAt, status, dHash, groupId',
      thumbnails: 'photoId',
      previews: 'photoId',
      originals: 'photoId',
      fileHandles: 'photoId',
      analyses: 'photoId, sceneType, aiScore',
      persons: 'id, name',
      contextModels: 'contextKey',
      corrections: '++id, contextKey, ts',
      history: '++id, ts'
    }).upgrade(async tx => {
      await tx.table<PhotoRecord, string>('photos')
        .filter(p => p.groupId === undefined)
        .modify({ groupId: '' });
    });
    // v7: foldere personalizate (CollectionRecord) — tabela noua, vezi comentariul
    // de langa interfata mai sus. Apartenenta traieste pe memberIds, nu pe
    // PhotoRecord, deci restul tabelelor raman neschimbate.
    this.version(7).stores({
      photos: 'id, capturedAt, status, dHash, groupId',
      thumbnails: 'photoId',
      previews: 'photoId',
      originals: 'photoId',
      fileHandles: 'photoId',
      analyses: 'photoId, sceneType, aiScore',
      persons: 'id, name',
      contextModels: 'contextKey',
      corrections: '++id, contextKey, ts',
      history: '++id, ts',
      collections: 'id, name'
    });

    // v8: tabela noua pentru memoria de continut (vezi EmbeddingMemoryRecord).
    // Migrare pur aditiva — Dexie creeaza tabela goala, nu atinge nimic existent.
    this.version(8).stores({
      photos: 'id, capturedAt, status, dHash, groupId',
      thumbnails: 'photoId',
      previews: 'photoId',
      originals: 'photoId',
      fileHandles: 'photoId',
      analyses: 'photoId, sceneType, aiScore',
      persons: 'id, name',
      contextModels: 'contextKey',
      corrections: '++id, contextKey, ts',
      history: '++id, ts',
      collections: 'id, name',
      embeddingMemory: 'id'
    });

    // v9: memoria de subiecte, dupa etichetele de scena (vezi TagMemoryRecord).
    // Tot aditiva, ca v8.
    this.version(9).stores({
      photos: 'id, capturedAt, status, dHash, groupId',
      thumbnails: 'photoId',
      previews: 'photoId',
      originals: 'photoId',
      fileHandles: 'photoId',
      analyses: 'photoId, sceneType, aiScore',
      persons: 'id, name',
      contextModels: 'contextKey',
      corrections: '++id, contextKey, ts',
      history: '++id, ts',
      collections: 'id, name',
      embeddingMemory: 'id',
      tagMemory: 'id'
    });

    // v10: vectorii CLIP, in tabela lor (vezi ClipEmbeddingRecord de ce separat).
    // Doar o tabela NOUA — nicio tabela existenta nu se atinge, deci upgrade-ul
    // e instant si nu poate pierde nimic din ce exista deja. Cine nu foloseste
    // functia ramane cu o tabela goala, adica zero octeti.
    //
    // `modelId` e indexat: dupa o schimbare de model trebuie sa putem numara si
    // sterge vectorii ramasi din spatiul vechi fara sa parcurgem tot.
    this.version(10).stores({
      photos: 'id, capturedAt, status, dHash, groupId',
      thumbnails: 'photoId',
      previews: 'photoId',
      originals: 'photoId',
      fileHandles: 'photoId',
      analyses: 'photoId, sceneType, aiScore',
      persons: 'id, name',
      contextModels: 'contextKey',
      corrections: '++id, contextKey, ts',
      history: '++id, ts',
      collections: 'id, name',
      embeddingMemory: 'id',
      tagMemory: 'id',
      clipEmbeddings: 'photoId, modelId'
    });

    /**
     * v11 — NICIO tabela schimbata. Exista doar pentru migrarea de mai jos:
     * completeaza `PhotoRecord.aiDecided` pentru pozele deja din biblioteca.
     *
     * De ce e nevoie. Campul spune cine a pus eticheta — motorul sau omul — si
     * fara el bara de severitate era ireversibila (vezi core/aiDecision.ts).
     * Pozele importate de acum incolo il primesc la import; cele deja acolo
     * l-ar fi avut absent pentru totdeauna, adica tratate ca decizii ale omului
     * si niciodata rescrise. Utilizatorul care a raportat bugul ar fi ramas
     * exact cu el, in propria lui biblioteca.
     *
     * DE UNDE STIM, retroactiv. Nu ghicim: `corrections` e jurnalul de
     * antrenare, si in el se scrie o intrare de fiecare data cand OMUL decide o
     * poza (vezi ContextEngine.learn, chemat din setStatus si din operatiile in
     * masa pornite de el). Motorul, cand decide singur la import, nu antreneaza
     * nimic — n-are de la cine sa invete. Deci:
     *   poza apare in `corrections`  -> a decis-o omul   -> aiDecided = false
     *   poza NU apare               -> a decis-o motorul -> aiDecided = true
     *
     * Greselile posibile merg intr-o singura directie, si e cea buna: daca o
     * poza ajunge marcata drept "a omului" fara sa fie, severitatea doar n-o
     * atinge — exact comportamentul de pana acum. Invers nu se poate intampla,
     * fiindca o poza decisa de motor nu are cum sa apara in jurnalul de
     * antrenare.
     *
     * `candidate` nu trece prin verificarea de mai sus: statusul asta il pune
     * NUMAI omul ("o tin deoparte"), niciodata motorul.
     */
    this.version(11).stores({}).upgrade(async tx => {
      const corrections = tx.table('corrections');
      const photos = tx.table('photos');
      const deciseDeOm = new Set<string>();
      // O singura trecere prin jurnal: `photoId` nu e indexat acolo, si oricum
      // ne trebuie multimea intreaga, nu o cautare per poza.
      await corrections.each((c: { photoId?: string }) => {
        if (c.photoId) deciseDeOm.add(c.photoId);
      });
      await photos.toCollection().modify((p: PhotoRecord) => {
        if (p.aiDecided !== undefined) return;
        if (p.status === 'candidate') { p.aiDecided = false; return; }
        if (p.status !== 'selected' && p.status !== 'rejected') return;
        p.aiDecided = !deciseDeOm.has(p.id);
      });
    });

    /**
     * v12 — nicio tabela schimbata. Completeaza `capturedAtExact` pentru pozele
     * deja din biblioteca.
     *
     * De ce e nevoie: fara campul asta, gruparea trata data unui FISIER ca pe
     * momentul declansarii. Pozele descarcate n-au EXIF, deci data lor e cea a
     * descarcarii — descarcate in acelasi minut, pareau facute in acelasi
     * minut, si asa deblocau pragul de asemanare larg gandit pentru rafale. Bug
     * raportat cu doua capturi: un peisaj montan insorit si un portret la
     * lumina de lumanare, grupate ca "serie de 2 cadre similare".
     *
     * DE UNDE STIM, retroactiv. Din metadatele de aparat deja salvate. Un
     * fisier care are `cameraMake`/`cameraModel`/`iso`/`fNumber`/`exposureTime`
     * a avut EXIF citibil, deci `capturedAt` a venit aproape sigur din el.
     * Fara niciunul dintre ele, EXIF-ul lipsea — cazul tipic al unei poze
     * descarcate, careia i s-au sters metadatele.
     *
     * Directia greselii, si aici e mai delicat decat la migrarea v11: daca
     * marcam gresit o poza drept "data sigura", pastram comportamentul de pana
     * acum (inclusiv bugul, pentru acea poza). Daca o marcam gresit drept
     * nesigura, pierdem gruparea in rafala pentru ea — dar NU si gruparea pe
     * asemanare vizuala stransa, care ramane activa si care oricum prinde
     * majoritatea rafalelor adevarate. A doua doare mai putin.
     */
    this.version(12).stores({}).upgrade(async tx => {
      // Metadatele de aparat stau pe `analyses`, nu pe `photos` — o singura
      // trecere prin ele, apoi o singura trecere prin poze.
      const cuExif = new Set<string>();
      await tx.table('analyses').each((a: AnalysisRecord) => {
        if (a.cameraMake !== undefined || a.cameraModel !== undefined
          || a.iso !== undefined || a.fNumber !== undefined || a.exposureTime !== undefined) {
          cuExif.add(a.photoId);
        }
      });
      await tx.table('photos').toCollection().modify((p: PhotoRecord) => {
        if (p.capturedAtExact !== undefined) return;
        p.capturedAtExact = cuExif.has(p.id);
      });
    });

    // v13: cache-ul etapei 1. Tabelă nouă, nimic existent nu se atinge.
    this.version(13).stores({
      stageOneCache: 'key, updatedAt'
    });
    this.version(14).stores({
      trashed: 'uri, at'
    });
    // v15: jurnalul de activitate al AI-ului. Tabelă nouă, nimic existent nu se atinge.
    this.version(15).stores({
      aiJournal: '++id, at'
    });
    // v16 (3.9): albumele lunare și ale copiilor, și evidența pozelor copiate pe card/stick. Tabele noi.
    this.version(16).stores({
      albums: 'id, kind',
      safCopies: '[dest+photoId], dest, state'
    });
  }
}

/** Un album pregătit de Cherrypic: luna („2026-12”) sau povestea unui copil („kid:<personId>”). Doar id-uri, nu imagini. */
export interface AlbumRecord {
  id: string;
  kind: 'month' | 'kid';
  title: string;
  /** `key`: doar la copii, pagina la care ține alegerea („m:2026-12”, „f:snow”; vezi lumin/kidStory.ts). */
  pages: { photoIds: string[]; line?: string; key?: string; /** O poză lată, pe două foi. */ look?: 'spread' }[];
  /** O lună cu puține poze: albumul începe din luna asta („2026-10”) și se termină cu `id`. */
  from?: string;
  /** Stilul copertei, ales de om. Absent = pe hârtie. */
  cover?: 'paper' | 'photo' | 'cherry';
  /** Scoase de om: nu mai sunt propuse la refacere. */
  removed: string[];
  /** Omul a schimbat ceva: albumul nu se mai recalculează singur. */
  edited?: boolean;
  seen?: boolean;
  /** Primul album gratuit sau făcut în timpul Pro: rămâne al omului, și după expirare. */
  unlocked?: boolean;
  updatedAt: number;
}

/** O poză copiată (sau în curs) într-un folder ales de om, pe card sau stick. */
export interface SafCopyRecord { dest: string; photoId: string; uri?: string; size?: number; state: 'pending' | 'done'; at: number }

/** O poză mutată în coșul Android de Cherrypic, cu miniatura ei, ca să poată fi pusă înapoi. */
export interface TrashedRecord {
  uri: string;
  at: number;
  capturedAt?: number;
  thumb?: Blob;
  /** Absent = poză. Clipurile nu apar în interogarea nativă a coșului (vezi core/trashedList.ts). */
  kind?: 'video';
  /** Mărimea fișierului: când se pune înapoi, spațiul nu mai e eliberat. */
  bytes?: number;
}

/** Rezultatul ieftin al unei poze, refolosit la rescanare. JPEG-urile sunt cele reduse, nu originalul. */
export interface StageOneCacheRecord {
  key: string;
  dHash: string;
  width: number;
  height: number;
  sharpness: number;
  exposure: number;
  paperScore?: number;
  size: number;
  mtime: number;
  lqip: string;
  preview: Blob;
  thumb: Blob;
  updatedAt: number;
}

export const db = new LuminDB();
// Vectorii pozelor stau în tabela lor, transparent pentru restul codului (vezi core/vectorStore.ts).
db.use(photoVectorMiddleware);
// Ce a corectat omul pe o poză rămâne corectat la orice citire nouă (core/notSo.ts).
db.use(notSoMiddleware);
// O poză recitită nu-și pierde amprentele și numele fețelor (core/faceKeep.ts).
db.use(faceKeepMiddleware);
// O versiune nouă a bazei (după o actualizare) nu are voie să rămână blocată de conexiunea asta:
// o închidem, iar următoarea deschidere merge pe versiunea nouă (Muse val 11, K3-7).
db.on('versionchange', () => { db.close(); });
