/**
 * core/qualityJudge.ts
 * „E neclară? E prea întunecată?” spus o singură dată, pentru toată aplicația:
 * decizia de la import (hasNamedDefect), scorul (ContextEngine), explicațiile,
 * Curățenia pe criterii și alegerea cadrului dintr-o serie citesc de aici.
 *
 * Ce repară față de citirea directă a lui `sharpness` / `exposure`:
 *
 *  1. Întunericul nu e neclaritate. Claritatea e varianța laplacianului, care
 *     crește cu contrastul: aceeași scenă, de 3 ori mai întunecată, iese de ~3
 *     ori „mai neclară”, deși e la fel de clară. Măsurat pe pozele reale din
 *     docs/real-photo-samples (vezi qualityJudge.eval.test.ts): întunecate
 *     controlat, 16 din 20 ieșeau „neclare”; acum 3. Sub expunerea 40, claritatea se
 *     raportează la luminozitate (cel mult ×2,5).
 *
 *  2. Fundalul topit nu e neclaritate. Fără oameni în cadru, claritatea era
 *     media pe tot cadrul, deci o floare clară pe un fundal estompat ieșea
 *     „neclară”. Acum contează și cele mai clare zone (`peakSharpness`).
 *
 *  3. Mișcat e altceva decât neclar. Aparatul tremurat lasă detaliul într-o
 *     singură direcție (`motionRatio` mic); acolo zonele „clare” sunt doar
 *     muchiile paralele cu mișcarea, deci nu salvează poza.
 *
 *  4. Noaptea nu e o poză subexpusă. Un oraș noaptea are media mică, dar
 *     luminile sus (`brightLevel`, zone arse mici); o poză doar întunecată le
 *     are pe toate jos. Cerul negru al nopții nici nu e „umbre înfundate”.
 *
 *  5. Mișcată uniform, dar cu mult contrast, ieșea „clară” (raportat: copilul mișcat la tort). Unde
 *     s-au măsurat marginile (core/edgeDetail.ts: faceEdge, frameEdge), ele hotărăsc: întinse =
 *     mișcată sau neclară, oricât de mare ar fi varianța; ascuțite = clară, chiar cu contrast mic.
 *
 * Toate câmpurile noi sunt opționale: o analiză veche, fără ele, e judecată
 * exact ca înainte (cu excepția punctului 1, care are nevoie doar de expunere).
 *
 * Fără dependințe: folosit și din workere (gruparea seriilor).
 */

/** Sub atât (scara 0..100, după judecată), poza e neclară. */
export const DEFECT_SHARPNESS = 45;
/** Peste atâtea puncte față de 50, expunerea e un defect (dacă nu e noapte, vezi mai jos). */
export const DEFECT_EXPOSURE_OFF = 15;
/** Peste această fracțiune de pixeli arși / înfundați, se pierde detaliu. */
export const DEFECT_CLIPPING = 0.06;

export interface QualitySignals {
  faceCount: number;
  sharpness: number;
  exposure: number;
  highlightClipping?: number;
  shadowClipping?: number;
  subjectInFocus?: boolean;
  peakSharpness?: number;
  motionRatio?: number;
  brightLevel?: number;
  /** Marginile feței principale, la jumătate și la rezoluție întreagă, și ale cadrului (core/edgeDetail.ts). */
  faceEdge?: number;
  faceEdgeFine?: number;
  /** Mișcarea șterge o singură direcție: mic = urmă pe față (core/edgeDetail.ts). */
  faceStreak?: number;
  frameEdge?: number;
  /** Urma de mișcare a cadrului întreg (core/edgeDetail.ts). */
  sweepEdge?: number;
  sweepStreak?: number;
  /** Cât din poză acoperă un deget pus peste obiectiv (core/lensCover.ts). */
  lensCover?: number;
  /** Etichetele de scenă: un om fără față găsită (mișcat, din spate) tot om e. */
  sceneTags?: readonly string[];
}

/**
 * Peisajele n-au o față după care să judeci, deci claritatea lor globală se
 * citește pe o curbă mai blândă (gamma 0,6): cer, ceață, apă sunt netede
 * fără să fie neclare. Aceeași curbă ca înainte (ContextEngine.landscapeSharpness).
 */
export function landscapeCurve(raw: number): number {
  return Math.pow(Math.max(0, Math.min(100, raw)) / 100, 0.6) * 100;
}

/** Sub expunerea asta, claritatea se raportează la luminozitate. */
const DARK_REFERENCE = 40;
/** Cel mult de atâtea ori: zgomotul unei poze foarte întunecate nu trebuie să pară detaliu. */
const DARK_GAIN_MAX = 2.5;

/** Cu cât se înmulțește claritatea măsurată, după cât de întunecată e poza. */
export function darkGain(exposure: number): number {
  if (!Number.isFinite(exposure) || exposure >= DARK_REFERENCE) return 1;
  return Math.min(DARK_GAIN_MAX, DARK_REFERENCE / Math.max(1, exposure));
}

/**
 * Urma aparatului tremurat. Pe pozele reale nemișcate, cea mai slabă direcție
 * are cel puțin ~0,26 din energia celei mai puternice; mișcate controlat (4–7
 * pixeli, orizontal sau pe diagonală), sub 0,2 în 57 din 60.
 */
const STREAK_RATIO = 0.2;
/**
 * O textură chiar clară și pe o singură direcție (jaluzele, un gard, dungi)
 * are și ea `motionRatio` mic — dar are claritatea mare. Mișcatele măsurate
 * stau sub ~55 (claritatea măsurată, fără corecția de întuneric); peste prag
 * nu se mai numește mișcare.
 */
const STREAK_MAX_SHARPNESS = 65;

/*
 * Pragurile marginilor, măsurate pe 153 de poze clare (69 cu oameni reali, neatinse la reglaj) și 16 stricări controlate ale fiecăreia
 * (scripts/quality-eval/degrade.py; cifrele în edgeQuality.eval.fixture.json): o față clară stă aproape mereu peste 0,2, și cu zgomot de noapte, ceață
 * sau compresie de WhatsApp; mișcată cu 20 px la 1600 stă pe la 0,12.
 */
/*
 * Fața, recalibrată (25 dec.) pe 295 de poze reale cu oameni, etichetate cu ochiul, plus stricările de mai sus.
 * Regula veche numea „neclare” 24 din 242 de poze clare: pielea netedă a unei fețe mari arată la fel ca marginile
 * întinse. Acum mișcarea cere urma ei (o direcție ștearsă, cealaltă nu), iar lipsa de focus cere margini cu mult mai
 * întinse. A numi neclară o poză clară cu copilul e mai rău decât a scăpa una ușor moale; ce rămâne între ele e
 * „nu știu” (unsureEdges): nu se spune nici „clară”, nici „neclară”.
 */
/** Sub atât, întinsă în toate direcțiile, fără discuție. */
const FACE_HOPELESS = 0.135;
/** Fără focus: și la rezoluție întreagă marginile sunt întinse. */
const FACE_BLUR = 0.18, FACE_BLUR_FINE = 0.115;
/** Mișcată: urma pe față și marginile fine întinse. */
const STREAK_FACE = 0.74, FACE_MOVED_FINE = 0.13;
/** Mișcare mai scurtă (6–12 px la 1600): se vede și urma aparatului pe tot cadrul. */
const FACE_SHORT_FINE = 0.15;
/** Cu zgomot nu există scara fină: rămâne urma. */
const FACE_MOVED_NOISY = 0.165;
/** Zona „nu știu”. */
const FACE_UNSURE = 0.165, FACE_UNSURE_FINE = 0.15, FACE_UNSURE_AGREE = 0.21;
/** Fără față de judecat: nici cele mai clare zone din cadru nu sunt clare. */
const FRAME_SOFT = 0.27;
/** La fel, când în poză e o față prea zgomotoasă ca s-o măsori: fundalul topit al modului portret nu e un cusur. */
const FRAME_SOFT_FACE = 0.205;
/** De aici în sus marginile sunt sigur ascuțite, chiar dacă poza are contrast mic (ceață, zăpadă). */
const FACE_CRISP = 0.24;
const FRAME_CRISP = 0.45;

/**
 * Tot cadrul a pierdut aceeași direcție: aparatul s-a mișcat (pe miniatură se vede cu ochiul). Măsurat pe 242 de poze
 * clare cu oameni și pe cele patru mișcate de probă: 4 din 4 prinse, nicio alarmă în plus. O față sigur ascuțită
 * înseamnă că s-a mișcat doar fundalul. Se cere și urma de pe imaginea mică (`motionRatio`): fără ea, poate fi un
 * gard sau niște dungi, deci se întreabă.
 */
const SWEPT = 0.25, SWEPT_STREAK = 0.58, SWEPT_RATIO = 0.3;
/** Aproape de urma de mai sus: nu e sigur mișcată, dar nici de păstrat fără să întreb. */
const SWEPT_ASK = 0.27, SWEPT_ASK_STREAK = 0.6;
/** Sub atât, nici cele mai clare zone nu contrazic o față moale. */
const FRAME_MOVED = 0.36;

const measured = (v: number | undefined): v is number => v !== undefined && Number.isFinite(v);

type EdgeSignals = Pick<QualitySignals, 'faceEdge' | 'faceEdgeFine' | 'faceStreak' | 'frameEdge' | 'sweepEdge' | 'sweepStreak' | 'motionRatio'> & { faceCount?: number };

const sweptUnder = (a: EdgeSignals, edge: number, streak: number): boolean =>
  measured(a.sweepEdge) && measured(a.sweepStreak) && a.sweepEdge < edge && a.sweepStreak < streak && !(measured(a.faceEdge) && a.faceEdge >= FACE_CRISP);

/** Marginile spun „mișcată sau neclară”: întâi fața; fără ea, cele mai clare zone ale cadrului. */
export function softEdges(a: EdgeSignals): boolean {
  if (sweptUnder(a, SWEPT, SWEPT_STREAK) && (a.motionRatio ?? 0) < SWEPT_RATIO) return true;
  // Față în poză, dar nemăsurată (zgomot): cadrul o poate acuza doar când nici haina, nici părul nu au margini.
  if (!measured(a.faceEdge)) return measured(a.frameEdge) && a.frameEdge < ((a.faceCount ?? 0) > 0 ? FRAME_SOFT_FACE : FRAME_SOFT);
  const streak = measured(a.faceStreak) && a.faceStreak < STREAK_FACE;
  // Hainele și părul de lângă ea sunt ascuțite, iar pe față nu e nicio urmă de mișcare: focusul a fost bun, pielea e
  // doar netedă (raportat: mama cu fetița la serbare, clare pe fundal topit, „nu e destul de clară”).
  const focused = !streak && measured(a.faceStreak) && measured(a.frameEdge) && a.frameEdge >= FRAME_CRISP;
  if (a.faceEdge < FACE_HOPELESS) return !focused;
  if (!measured(a.faceEdgeFine)) return streak && a.faceEdge < FACE_MOVED_NOISY;
  if (a.faceEdgeFine < FACE_BLUR_FINE && a.faceEdge < FACE_BLUR && !focused) return true;
  if (a.faceEdge >= FACE_CRISP) return false;
  // Pozele citite înainte de `faceStreak`: rămâne doar urma aparatului ca martor.
  return (streak && a.faceEdgeFine < FACE_MOVED_FINE)
    || ((streak || !measured(a.faceStreak)) && a.faceEdgeFine < FACE_SHORT_FINE && measured(a.motionRatio) && a.motionRatio < STREAK_RATIO);
}

/** Nici clară, nici neclară cu siguranță: despre claritate nu se spune nimic. */
export function unsureEdges(a: EdgeSignals): boolean {
  return measured(a.faceEdge) && !softEdges(a) && (a.faceEdge < FACE_UNSURE
    || (measured(a.faceEdgeFine) && a.faceEdgeFine < FACE_UNSURE_FINE && a.faceEdge < FACE_UNSURE_AGREE));
}

/**
 * Semnalele se contrazic: poate fi mișcată, poate nu. Nu se numește neclară, dar nici nu se păstrează singură și nu
 * ajunge copertă sau dală mare: se întreabă.
 */
export function doubtfulEdges(a: EdgeSignals): boolean {
  return !softEdges(a) && (sweptUnder(a, SWEPT_ASK, SWEPT_ASK_STREAK) || (unsureEdges(a) && measured(a.frameEdge) && a.frameEdge < FRAME_MOVED));
}

/** Marginile spun sigur „clară”. */
export function crispEdges(a: EdgeSignals): boolean {
  if (measured(a.faceEdge)) return a.faceEdge >= FACE_CRISP && !softEdges(a);
  return measured(a.frameEdge) && a.frameEdge >= FRAME_CRISP;
}

/** Aparatul a tremurat: detaliul a rămas într-o singură direcție, iar poza nu e clară. */
export function cameraShake(a: QualitySignals): boolean {
  if (a.motionRatio === undefined || !Number.isFinite(a.motionRatio)) return false;
  if (crispEdges(a)) return false;
  const soft = softEdges(a);
  // Fața e clară față de fundal: aparatul a stat, s-a mișcat (eventual) fundalul. Comparația e doar cu
  // fundalul, deci nu mai apără o față măsurată mișcată: când se mișcă tot cadrul, ea iese tot „în focus”.
  // Nici când marginile feței și ale cadrului sunt amândouă moi: urma aparatului le explică pe toate (canapeaua mișcată).
  const bothSoft = measured(a.faceEdge) && a.faceEdge < FACE_UNSURE_AGREE && measured(a.frameEdge) && a.frameEdge < FRAME_MOVED;
  if (a.faceCount > 0 && a.subjectInFocus === true && !soft && !bothSoft) return false;
  return a.motionRatio < STREAK_RATIO && (soft || a.sharpness < STREAK_MAX_SHARPNESS);
}

/**
 * Cât din claritatea celor mai clare zone contează: un subiect clar mic pe
 * un fundal topit nu e totuna cu o poză clară peste tot, dar nici neclară.
 */
const PEAK_SHARE = 0.8;
/** Cât primește o poză cu margini sigur ascuțite și contrast mic: nu e un defect, dar nici „foarte clară”. */
const CRISP_FLOOR = 50;
/** Nici „neclară” (sub 40), nici sigur bună (de la 45): poza se întreabă. */
const FACE_ASK = 42;

/**
 * Claritatea, așa cum o judecă un om, 0..100: raportată la luminozitate,
 * cu subiectul clar pe fundal topit socotit clar și cu mișcarea socotită mișcare.
 *
 * @param humanSubject cadrul e judecat după un om (implicit: are fețe). ContextEngine
 *   trimite aici „subiect uman prominent”, ca un trecător mic să nu schimbe judecata.
 */
/** Om în cadru după etichete, chiar fără față găsită (copilul mișcat noaptea, din spate). */
const PERSON_TAG = /^(child|baby|person|people|girl|boy|man|woman|toddler|selfie|group photo)$/i;
export function personInFrame(a: Pick<QualitySignals, 'faceCount' | 'sceneTags'>): boolean {
  return a.faceCount > 0 || (a.sceneTags ?? []).some(t => PERSON_TAG.test(t));
}

/** Un deget peste obiectiv. Cu un om în cadru se tace: poate fi chiar mâna sau obrazul lui, de aproape. */
export function lensCovered(a: Pick<QualitySignals, 'faceCount' | 'sceneTags' | 'lensCover'>): boolean {
  return (a.lensCover ?? 0) > 0 && !personInFrame(a);
}

/*
 * Un om fără față găsită nu e un peisaj: curba blândă și „cele mai clare zone” (felinare, zăpadă)
 * făceau o poză complet mișcată noaptea, cu un copil, „clară” (raportat de două ori, nota 69–77).
 */
export function judgedSharpness(a: QualitySignals, humanSubject = personInFrame(a)): number {
  const gain = darkGain(a.exposure);
  const raw = Math.min(100, Math.max(0, a.sharpness) * gain);
  const shaken = cameraShake(a);
  let judged: number;
  if (humanSubject) judged = raw;
  else {
    const peak = !shaken && a.peakSharpness !== undefined && Number.isFinite(a.peakSharpness)
      ? Math.min(100, Math.max(0, a.peakSharpness) * gain * PEAK_SHARE)
      : 0;
    judged = landscapeCurve(Math.max(raw, peak));
  }
  if (shaken || softEdges(a)) return Math.min(judged, DEFECT_SHARPNESS - 1);
  // Fața măsurată bate cifra veche, care amestecă și fundalul topit: nu e „neclară”; la limită, rămâne întrebare.
  if (measured(a.faceEdge)) judged = Math.max(judged, unsureEdges(a) ? FACE_ASK : DEFECT_SHARPNESS);
  return crispEdges(a) ? Math.max(judged, CRISP_FLOOR) : judged;
}

/**
 * Claritatea care se arată și se compară. Cifra brută a pozei mișcate de pe canapea era 60, „destul de clară”, deși
 * marginile spuneau deja că e mișcată: ecranele care citeau cifra brută o lăsau să treacă.
 */
export function seenSharpness(a: QualitySignals): number {
  return softEdges(a) || cameraShake(a) ? Math.min(a.sharpness, DEFECT_SHARPNESS - 1) : a.sharpness;
}

/** Cât de îngăduitor e pragul de claritate, învățat din salvările omului (core/defectTolerance.ts). */
let blurTolerance = 0;
export function setBlurTolerance(t: number): void { blurTolerance = Math.max(0, Math.min(0.25, t)); }

/** E neclară sau mișcată (subiectul confirmat neclar se numără separat, în hasNamedDefect). */
export function blurDefect(a: QualitySignals): boolean {
  return judgedSharpness(a) < DEFECT_SHARPNESS * (1 - blurTolerance);
}

/** Sub atât, cadrul e practic negru (buzunar, capac): nu poate fi „noapte”. */
const BLACK_FRAME_EXPOSURE = 6;
/** Peste atât, cele mai luminoase 1% din cadru sunt lumini adevărate (felinare, ferestre, ecrane). */
export const NIGHT_BRIGHT_LEVEL = 60;
/** Sau: măcar atâția pixeli arși, adică surse de lumină în cadru. */
const NIGHT_LIGHTS = 0.003;
/** O scenă de noapte are lumini arse; abia peste atât e prea mult. */
const NIGHT_HIGHLIGHT_CLIPPING = 0.12;

/**
 * Scenă de noapte / în semiîntuneric, cu lumini în cadru: întunecată deliberat,
 * nu subexpusă. Măsurat: 17 din 20 de scene de noapte (luminile aprinse), 0 din
 * 20 de poze doar întunecate.
 */
export function lowKeyWithLights(a: Pick<QualitySignals, 'exposure' | 'brightLevel' | 'highlightClipping'>): boolean {
  if (!(a.exposure < 50 - DEFECT_EXPOSURE_OFF) || a.exposure < BLACK_FRAME_EXPOSURE) return false;
  return (a.brightLevel ?? 0) >= NIGHT_BRIGHT_LEVEL || (a.highlightClipping ?? 0) >= NIGHT_LIGHTS;
}

/**
 * Expunerea judecată ca de un om (Muse val 19, D-5), pentru scor: noaptea cu luminile aprinse e
 * bine expusă (nu „sub mijloc”), iar un cadru aproape negru e cât de întunecat e de fapt
 * (luminozitatea măsurată), nu cât spune media. Fără luminozitate măsurată: expunerea brută.
 */
export function judgedExposure(a: Pick<QualitySignals, 'exposure' | 'brightLevel' | 'highlightClipping'>): number {
  if (lowKeyWithLights(a)) return Math.max(a.exposure, 50);
  if (a.brightLevel !== undefined && a.exposure < 50 - DEFECT_EXPOSURE_OFF && a.brightLevel < a.exposure) return Math.max(0, a.brightLevel);
  return a.exposure;
}

/** Peste atâta expunere medie, poza e arsă oricum ar fi. */
const BRIGHT_ALWAYS = 80;
/** Între 65 și 80, „prea luminoasă” cere și detaliu pierdut în lumini: zăpada, plaja, un perete alb nu sunt arse. */
const BRIGHT_CLIPPING = 0.02;

/** Expunerea e un defect: prea întunecată (fără să fie noapte) sau arsă. */
export function exposureDefect(a: Pick<QualitySignals, 'exposure' | 'brightLevel' | 'highlightClipping'>): 'dark' | 'bright' | null {
  const off = a.exposure - 50;
  if (off < -DEFECT_EXPOSURE_OFF) return lowKeyWithLights(a) ? null : 'dark';
  if (off > DEFECT_EXPOSURE_OFF) {
    if (a.exposure > BRIGHT_ALWAYS || a.highlightClipping === undefined || a.highlightClipping > BRIGHT_CLIPPING) return 'bright';
  }
  return null;
}

/** Detaliu pierdut în lumini sau în umbre. Noaptea, cerul negru și felinarele arse sunt firești. */
export function clippingDefect(a: Pick<QualitySignals, 'exposure' | 'brightLevel' | 'highlightClipping' | 'shadowClipping'>): 'highlights' | 'shadows' | null {
  const night = lowKeyWithLights(a);
  if ((a.highlightClipping ?? 0) > (night ? NIGHT_HIGHLIGHT_CLIPPING : DEFECT_CLIPPING)) return 'highlights';
  if (!night && (a.shadowClipping ?? 0) > DEFECT_CLIPPING) return 'shadows';
  return null;
}
