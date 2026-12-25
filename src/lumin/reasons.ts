/**
 * lumin/reasons.ts
 * De ce a ales AI-ul așa, în cuvinte scurte: ce se vede pe poză (clară,
 * mișcată, ochi închiși, zâmbet), nu un scor. Primele 3 motive, cele bune
 * și cele rele separat colorate.
 */
import { isMoment } from '../core/momentKind';
import { PEOPLE_TAG } from '../core/contentNotes';
import { cameraShake, judgedSharpness, lowKeyWithLights, lensCovered, softEdges, unsureEdges } from '../core/qualityJudge';
import { asleepProven, blinkers, closedCount, cryingSeen, expressionReadable, namedSubject, proven, smileProven, type FaceReading } from '../core/evidence';

/** Fața aplecată: „privește în jos”, nu „ochi închiși”. */
export const EYES_DOWN = 'v40.alege.eyesDown';

export interface ReasonInput {
  sharpness: number;
  exposure: number;
  faceCount: number;
  allEyesOpen: boolean;
  bestSmile: number;
  groupId?: string;
  goldenHourDetected?: boolean;
  aside?: string;
  capturedAt?: number;
  sceneTags?: string[];
  joy?: number;
  /** Semnalele judecății clarității și a luminii (core/qualityJudge.ts); absente = judecata veche. */
  highlightClipping?: number;
  subjectInFocus?: boolean;
  peakSharpness?: number;
  motionRatio?: number;
  brightLevel?: number;
  faceEdge?: number;
  faceEdgeFine?: number;
  faceStreak?: number;
  frameEdge?: number;
  /** Urma de mișcare a cadrului întreg (core/edgeDetail.ts). */
  sweepEdge?: number;
  sweepStreak?: number;
  /** Cât din poză acoperă un deget pus peste obiectiv (core/lensCover.ts). */
  lensCover?: number;
  /** Cât din grup are ochii deschiși (0..1), când s-a măsurat. */
  groupEyesOpenRatio?: number;
  /** Numărate pe fețe (core/evidence.ts), mărimea celei mai mari fețe și descrierea scenei: dovezile. */
  reading?: FaceReading;
  mainFaceArea?: number;
  aiDescription?: string;
  notSo?: readonly string[];
  groupAwkwardRatio?: number;
  /** `false` = ora e a fișierului, nu a pozei. */
  capturedAtExact?: boolean;
}

/** Râsul cu ochii strânși (la nivel de motiv, fără fața cu `isBlinking`, pragul sigur e 0,85). */
const LAUGH_SMILE = 0.85;
const INDOOR_TAG = /^(room|party|christmas|christmas tree|restaurant|concert|indoor|indoors|event|curtain|ceiling|shelf|furniture|couch|sofa|bed|toy|stage|nativity|santa|folk costume|costume)$/i;
const OUTDOOR_TAG = /^(sky|cloud|sunset|sunrise|beach|sea|ocean|lake|river|mountain|landscape|forest|field|garden|city|street|park|nature|tree|grass|hill|horizon|snow)$/i;
/** Sub claritatea asta (judecată), expresia unui om nu se mai citește. */
export const BLUR_SEVERE = 20;

export interface Reason {
  key: string;
  tone: 'good' | 'bad' | 'info';
}

export function reasonsFor(p: ReasonInput): Reason[] {
  const out: Reason[] = [];
  if (p.aside) out.push({ key: `lx.reason.aside.${p.aside}`, tone: 'info' });
  else if (lensCovered(p)) out.push({ key: 'v40.alege.finger', tone: 'bad' });
  // Ochii închiși, spus ca un fotograf (Muse val 19, V1–V3): somnul și râsul nu sunt cusururi,
  // iar la un grup aproape reușit e „unul singur clipește”, nu „ochi închiși”.
  const crying = cryingSeen(p);
  const readable = expressionReadable(p);
  const closed = closedCount(p);
  // Cine plânge: spus, dar nici laudă, nici cusur. Hotărăște omul.
  if (crying) out.push({ key: p.faceCount > 1 && (p.reading?.smiling ?? 0) > 0 ? 'v40.alege.mixed' : p.faceCount > 1 ? 'v40.alege.cryOne' : 'v40.alege.cry', tone: 'info' });
  // Doar un trecător mic din fundal a clipit: nu e un cusur al pozei.
  const onlyBackground = !!p.reading && p.reading.closed > 0 && p.reading.closedMain === 0;
  if (p.faceCount > 0 && !p.allEyesOpen && !crying && readable && !onlyBackground) {
    if (asleepProven(p)) out.push({ key: 'lx.reason.sleeping', tone: 'good' });
    else if (p.faceCount === 1 && p.bestSmile >= LAUGH_SMILE) out.push({ key: 'lx.reason.laughEyes', tone: 'good' });
    else if (p.faceCount >= 3 && blinkers(p) === 1 && p.reading?.closedSure !== false) out.push({ key: 'lx.reason.eyesMinor', tone: 'bad' });
    // Fața întoarsă sau aplecată: pleoapele par închise și când doar privește în jos (spus așa, nu „ochi închiși”).
    else if (p.reading?.closedSure === false) out.push({ tone: 'bad', key: EYES_DOWN });
    // La un bebeluș, ochii închiși pot fi somn sau plâns: se spune ce se vede, fără să i se socotească un cusur.
    else out.push({ key: 'lx.reason.eyesClosed', tone: p.faceCount === 1 && (p.sceneTags ?? []).some(t => /^(baby|newborn|infant)$/i.test(t)) ? 'info' : 'bad' });
  }
  // Claritatea judecată ca la decizie: un peisaj neted, noaptea și fundalul topit nu sunt „mișcate”.
  const sharp = judgedSharpness(p);
  // Prea mișcată ca expresia să se mai citească (V7): zâmbetul și ochii nu se mai laudă.
  const severe = p.faceCount > 0 && sharp < BLUR_SEVERE;
  if (severe) out.push({ key: 'lx.reason.blurSevere', tone: 'bad' });
  else if (sharp < 40 || cameraShake(p) || softEdges(p)) out.push({ key: 'lx.reason.blurry', tone: 'bad' });
  // Noaptea cu luminile aprinse nu e „prea întunecată”; cadrul aproape negru e „nu se distinge nimic” (V8).
  if (p.exposure < 28 && !lowKeyWithLights(p)) {
    const black = p.faceCount === 0 && p.brightLevel !== undefined && p.brightLevel < 15;
    out.push({ key: black ? 'lx.reason.noVisible' : 'lx.reason.dark', tone: 'bad' });
  }
  else if (p.exposure > 78) out.push({ key: 'lx.reason.bright', tone: 'bad' });
  // Momentul întâi: e motivul pentru care omul ține la poză (tortul, joaca, râsul).
  // „Un moment cu oameni care se bucură” cere bucurie văzută, nu doar o jucărie sau un tort în etichete.
  const smile = smileProven(p);
  const joyful = !severe && smile === 'clear' && p.faceCount >= 2 && (p.reading ? p.reading.smiling >= 2 : true);
  if (isMoment(p) && joyful && !crying) out.push({ key: 'lx.reason.moment', tone: 'good' });
  if (!severe && smile === 'clear') out.push({ key: 'lx.reason.smile', tone: 'good' });
  // „Toți” doar numărați: pe telefon, `allEyesOpen` trece și când unul din spate clipește.
  if (!severe && readable && p.faceCount > 1 && p.allEyesOpen && blinkers(p) === 1) out.push({ key: 'lx.reason.eyesMinor', tone: 'info' });
  else if (!severe && readable && p.faceCount > 1 && p.allEyesOpen && closed === 0 && p.reading?.openSure !== false) out.push({ key: 'lx.reason.eyesAll', tone: 'good' });
  else if (!severe && readable && p.faceCount === 1 && p.allEyesOpen && p.reading?.openSure !== false && !(p.sceneTags ?? []).some(t => /^(sunglasses|goggles)$/i.test(t))) out.push({ key: 'lx.reason.eyesOpen', tone: 'good' });
  // „Clară” lângă „prea întunecată” (Muse val 15, P1-3): în poza întunecată, lauda vine din claritatea brută,
  // nu din curba de peisaj — întunericul e chiar motivul pentru care nu se vede.
  const dark = p.exposure < 28 && !lowKeyWithLights(p);
  if ((dark ? p.sharpness : sharp) >= 70 && !softEdges(p) && !unsureEdges(p)) out.push({ key: 'lx.reason.sharp', tone: 'good' });
  // Lumina caldă din casă (bradul, sala de serbare) nu e „apus” (raportat cu video, 22 dec.).
  // Trei dovezi: culoarea caldă, ora știută și ceva care arată că e afară (iarna, la 4 după-amiaza, becul din casă e la fel de cald).
  if (p.goldenHourDetected && p.capturedAt !== undefined && p.capturedAtExact !== false && nearSunriseOrSunset(p.capturedAt)
    && proven(p, OUTDOOR_TAG, OUTDOOR_TAG) && !(p.sceneTags ?? []).some(t => INDOOR_TAG.test(t))) out.push({ key: 'lx.reason.goldenHour', tone: 'good' });
  if (p.groupId) out.push({ key: 'lx.reason.series', tone: 'info' });
  return out.slice(0, 3);
}

/**
 * De ce a ajuns o poză la „Nu păstrez”, într-un cuvânt-două: primul motiv rău (mișcată,
 * întunecată…), altfel „dublură” dacă e dintr-un grup de poze aproape la fel.
 */
export function rejectWhyKey(p: ReasonInput): string {
  const bad = reasonsFor(p).find(r => r.tone === 'bad');
  if (bad) return bad.key;
  if (p.groupId) return 'lx.day.why.seriesOther';
  // Cu oameni, zâmbet sau un moment, „nici subiect, nici moment” ar fi fals (Muse val 16, C-2:
  // copilul zâmbind lângă brad). Spus cinstit: niciun cusur, doar un scor mai mic.
  const people = p.faceCount > 0 || (p.sceneTags ?? []).some(t => PEOPLE_TAG.test(t));
  if (people || isMoment(p) || p.bestSmile >= 0.3 || namedSubject(p)) return 'lx.day.why.noDefect';
  return 'lx.day.why.plain';
}

/**
 * „Lumină de apus” doar la ora potrivită (raportat: apărea pe poze făcute la prânz,
 * când culorile erau doar calde). Răsăritul și apusul aproximative pentru România,
 * pe lună; fără oră cunoscută, semnalul din analiză rămâne.
 */
const SUNRISE = [7.8, 7.3, 6.6, 6.7, 6.0, 5.5, 5.6, 6.1, 6.8, 7.4, 7.1, 7.7];
const SUNSET = [16.9, 17.6, 18.4, 20.0, 20.6, 21.0, 21.0, 20.4, 19.5, 18.4, 16.9, 16.5];
export function nearSunriseOrSunset(at?: number): boolean {
  if (!at) return true;
  const d = new Date(at);
  const h = d.getHours() + d.getMinutes() / 60;
  const m = d.getMonth();
  return (h >= SUNRISE[m] - 0.5 && h <= SUNRISE[m] + 1.5) || (h >= SUNSET[m] - 1.5 && h <= SUNSET[m] + 0.5);
}
