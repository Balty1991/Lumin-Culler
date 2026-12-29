/**
 * core/photoVerdict.ts
 *
 * Judecata unei singure poze: are un subiect recunoscut? are un defect care
 * se poate numi? si, din scor + aceste doua raspunsuri, ce stare primeste
 * (selected / review / rejected)?
 *
 * Extras din importPipeline.ts (curatenie, 11 dec. 2026) — functiile sunt
 * pure (doar din inregistrarea de analiza), fara baza de date si fara stare;
 * importPipeline le re-exporta, deci importurile existente nu se schimba.
 */
import type { AnalysisRecord, PhotoRecord } from './db';
import { pickFolderSceneTag } from './sceneTagLabels';
import { hasManufacturedTag, looksManufactured } from './smartInbox';
import { blurDefect, cameraShake, clippingDefect, doubtfulEdges, exposureDefect, lensCovered, softEdges } from './qualityJudge';
import { qualityOf } from './clip/clipEngine';
import { sleepingSubject } from './sleeping';
import { cryingIn } from './evidence';
import { peopleInFrame } from './contentNotes';
import { likesShift, readLikes, withoutSaid } from './likes';
import { isMoment, MOMENT_MARGIN } from './momentKind';
import { FIXED_THRESHOLDS, type Thresholds } from './scoreThresholds';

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
    & Partial<Pick<AnalysisRecord, 'peakSharpness' | 'motionRatio' | 'brightLevel' | EdgeField>>
): boolean {
  // Claritatea se judeca altfel cand exista un om in cadru decat pe un peisaj,
  // raportata la lumina si cu fundalul topit socotit clar — vezi core/qualityJudge.ts.
  if (blurDefect(a)) return true;
  if (exposureDefect(a)) return true;
  if (clippingDefect(a)) return true;
  if (a.subjectInFocus === false) return true;
  // Ochii închiși ai somnului nu sunt un cusur (Muse val 19, D-3).
  // Nici ai cuiva care plânge: părinții țin la pozele acelea (4.0). Hotărăște omul, nu cusurul.
  if (a.faceCount > 0 && !sleepingSubject(a as Parameters<typeof sleepingSubject>[0]) && !cryingIn(a)) {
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

/** De la raportul ăsta în sus, într-un grup, cine clipește e o scăpare mică (ca „eyesMinor” din explicații). */
const EYES_OK_RATIO = 0.7;
/**
 * O poză cu ochii închiși nu se aprobă singură, oricât de bună ar fi nota: te întreb. Excepții: cine
 * doarme, cine râde singur cu ochii strânși și grupurile în care aproape toți au ochii deschiși.
 */
function eyesAcceptable(a: Partial<AnalysisRecord>): boolean {
  const faces = a.faceCount ?? 0;
  if (faces <= 0 || a.allEyesOpen !== false || sleepingSubject(a as Parameters<typeof sleepingSubject>[0])) return true;
  if (faces === 1) return (a.bestSmile ?? 0) >= 0.4;
  return (a.mainEyesOpenRatio ?? a.groupEyesOpenRatio ?? 0) >= EYES_OK_RATIO;
}

const GRAPHIC_TAG = /^(meme|screenshot)$/i;
/**
 * O glumă sau o felicitare primită, cu o față desenată sau lipită în ea: fața o făcea „poză cu oameni”
 * și se aproba singură. CLIP spune „meme” sau „captură” doar când e sigur (peste 0,75). Lipsa datelor de
 * aparat nu ajunge singură, pozele familiei de pe WhatsApp nu le au nici ele, deci se cer amândouă.
 * Cu cineva cunoscut în ea, e a ta. Rezultatul e doar „de decis”.
 */
export function receivedGraphic(a: Partial<AnalysisRecord>): boolean {
  return (a.sceneTags ?? []).some(t => GRAPHIC_TAG.test(t)) && !(a.knownFaceCount ?? 0)
    && a.cameraMake === undefined && a.cameraModel === undefined && a.exposureTime === undefined && a.iso === undefined;
}

type EdgeField = 'faceEdge' | 'faceEdgeFine' | 'faceStreak' | 'frameEdge' | 'sweepEdge' | 'sweepStreak' | 'lensCover';

/** Sub atât, nici cele mai clare zone nu mai au detaliu: neclară fără discuție. */
const FRAME_HOPELESS = 0.16;
/**
 * Doar marginile spun că e mișcată, iar claritatea veche nu. Oprește păstrarea, dar nu scoate poza
 * singură: ceața și zgomotul de noapte se apropie de prag, iar scorul e deja coborât de aceeași măsură.
 */
function onlyEdgesSoft(a: Parameters<typeof hasNamedDefect>[0]): boolean {
  return softEdges(a) && (a.frameEdge ?? 1) >= FRAME_HOPELESS
    && !blurDefect({ ...a, faceEdge: undefined, faceEdgeFine: undefined, frameEdge: undefined, sweepEdge: undefined, sweepStreak: undefined });
}

/** Mișcată, neclară pe margini, îndoielnică sau cu un deget peste obiectiv: motorul singur nu o păstrează și nu o pune copertă. */
export function shaky(a: Parameters<typeof hasNamedDefect>[0]): boolean {
  return softEdges(a) || cameraShake(a) || doubtfulEdges(a) || lensCovered(a);
}

function verdictOf(
  score: number,
  analysis: Pick<AnalysisRecord, 'faceCount' | 'knownFaceCount' | 'sceneTags' | 'textCoverage' | 'subjectInFocus'
    | 'sharpness' | 'exposure' | 'highlightClipping' | 'shadowClipping' | 'allEyesOpen' | 'groupEyesOpenRatio'>
    & Partial<Pick<AnalysisRecord, 'peakSharpness' | 'motionRatio' | 'brightLevel' | 'clipEmbedding' | EdgeField>>,
  thresholds: Thresholds
): PhotoRecord['status'] {
  if (receivedGraphic(analysis as Partial<AnalysisRecord>) && (analysis.faceCount > 0 || (analysis.sceneTags ?? []).some(t => /^meme$/i.test(t)))) return 'review';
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
  if (analysis.faceCount === 0 && !peopleSeen && !(analysis.sceneTags ?? []).some(t => PET_TAG.test(t)) && !onlyEdgesSoft(analysis)) {
    const manufactured = onlyManufacturedSubject(analysis);
    const junk = hasNoRecognizableSubject(analysis) || manufactured;
    if (score <= thresholds.reject && (junk || (!!e && defectConfirmed(analysis))) && !moment) return 'rejected';
    // Peste pragul de respingere, „nimeni văzut” nu ajunge singur (raportul Muse val 6, W1-1): o
    // scanare veche sau un copil din spate, cu fața ratată de detector și fără CLIP încă, pleca la
    // „Nu păstrez” fără niciun cusur. Acum cere și un defect numit — aceeași regulă cu două condiții
    // ca la pozele cu oameni. Capturile și imaginile fabricate („TOTAL CÂȘTIG”) pleacă în continuare.
    const named = hasNamedDefect(analysis);
    if (score < thresholds.select && (manufactured || (junk && named))) return 'rejected';
    // Un ambalaj sau un afiș fotografiat bine rămâne gunoi (Muse val 19, D-7): scorul măsoară
    // execuția, nu dacă poza e o amintire. Obiect fabricat cu text dominant → „Nu păstrez” la orice scor.
    if (manufactured && (analysis.textCoverage ?? 0) >= TEXT_DOMINANT_THRESHOLD && !moment) return 'rejected';
    // Fără nimeni în poză și cu nota în jumătatea de jos (strada cu mașini, o clădire, un colț
    // oarecare): „Nu păstrez”, nu „de decis” — raportat: „poze nesemnificative păstrate”, „nu a
    // avut curaj să respingă nimic”. Nu se șterge nimic; peisajele frumoase au nota mai mare.
    // Tot cu un cusur numit (W1-1): fără el, rămâne „de decis”.
    if (score < (thresholds.select + thresholds.reject) / 2 && named && !moment) return 'rejected';
  }
  // Cineva plânge: poate fi poza cea mai dragă din an sau una de uitat. Doar omul știe care.
  if (cryingIn(analysis)) return 'review';
  // Mișcată (se vede pe miniatură) sau cu semnale care se contrazic: nu se păstrează singură, oricât de mare e nota.
  if (shaky(analysis)) return 'review';
  // Momentele (tortul, joaca, râsul): păstrate cu o marjă mai largă, cât poza nu e chiar ratată.
  if (
    moment
    && thresholds.select <= FIXED_THRESHOLDS.select
    && score >= thresholds.select - MOMENT_MARGIN
    && analysis.allEyesOpen !== false
    && !subjectConfirmedOutOfFocus(analysis)
    && !hasNoRecognizableSubject(analysis)
    // Marja de moment nu acoperă o poză chiar ratată (mișcată, prea întunecată): fără poarta de focus
    // la fețele mici (val 16, C-1), un copil mișcat cu scor 44 ar fi trecut drept „păstrat”.
    && !hasNamedDefect(analysis)
  ) return 'selected';
  // O copie a ta păstrează o poză reușită cu oameni chiar dacă nu e „de expoziție”: fețe clare,
  // ochii deschiși, fără defect numit și un scor decent. Duplicatele le taie regula seriilor
  // (rămâne cel mai bun cadru). Raportat: 40 de poze bune cu copilul respinse, 7 păstrate.
  // Și când omul e în cadru fără față găsită (fular, din spate): aplicația știe că e un om acolo
  // (Muse val 19, D-6), deci aceeași marjă, nu doar protecția de respingere.
  if (
    (analysis.faceCount > 0 || peopleSeen)
    // „Strict” (prag de păstrare peste cel implicit) înseamnă mai puține poze: fără excepție.
    && thresholds.select <= FIXED_THRESHOLDS.select
    && score >= thresholds.select - GOOD_PEOPLE_MARGIN
    && (analysis.faceCount === 0 || analysis.allEyesOpen !== false)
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
    && !softEdges(analysis)
    && eyesAcceptable(analysis)
  ) return 'selected';
  return 'review';
}

/**
 * Starea unei poze. Ce a bifat omul la „Ce păstrezi de obicei?” (core/likes.ts) îi poate coborî nota, dar nu o scoate:
 * dacă fără vorbele lui ar fi rămas, e întrebat.
 */
export function decidePhotoStatus(
  score: number,
  analysis: Parameters<typeof verdictOf>[1],
  thresholds: Thresholds = FIXED_THRESHOLDS,
  /** Cât a mutat nota ce a spus omul. Pentru o notă ținută în bază se dă cel de atunci (`saidIn`), nu cel de acum. */
  said?: number
): PhotoRecord['status'] {
  const status = verdictOf(score, analysis, thresholds);
  if (status !== 'rejected') return status;
  const z = said ?? likesShift(analysis, readLikes()).z;
  return z < 0 && verdictOf(100 * withoutSaid(score / 100, z), analysis, thresholds) !== 'rejected' ? 'review' : status;
}
