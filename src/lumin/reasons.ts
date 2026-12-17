/**
 * lumin/reasons.ts
 * De ce a ales AI-ul așa, în cuvinte scurte: ce se vede pe poză (clară,
 * mișcată, ochi închiși, zâmbet), nu un scor. Primele 3 motive, cele bune
 * și cele rele separat colorate.
 */
import { isMoment } from '../core/momentKind';
import { PEOPLE_TAG } from '../core/contentNotes';
import { cameraShake, judgedSharpness, lowKeyWithLights } from '../core/qualityJudge';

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
}

export interface Reason {
  key: string;
  tone: 'good' | 'bad' | 'info';
}

export function reasonsFor(p: ReasonInput): Reason[] {
  const out: Reason[] = [];
  if (p.aside) out.push({ key: `lx.reason.aside.${p.aside}`, tone: 'info' });
  if (p.faceCount > 0 && !p.allEyesOpen) out.push({ key: 'lx.reason.eyesClosed', tone: 'bad' });
  // Claritatea judecată ca la decizie: un peisaj neted, noaptea și fundalul topit nu sunt „mișcate”.
  const sharp = judgedSharpness(p);
  if (sharp < 40 || cameraShake(p)) out.push({ key: 'lx.reason.blurry', tone: 'bad' });
  // Noaptea cu luminile aprinse nu e „prea întunecată”.
  if (p.exposure < 28 && !lowKeyWithLights(p)) out.push({ key: 'lx.reason.dark', tone: 'bad' });
  else if (p.exposure > 78) out.push({ key: 'lx.reason.bright', tone: 'bad' });
  // Momentul întâi: e motivul pentru care omul ține la poză (tortul, joaca, râsul).
  if (isMoment(p)) out.push({ key: 'lx.reason.moment', tone: 'good' });
  if (p.faceCount > 0 && p.bestSmile >= 0.6) out.push({ key: 'lx.reason.smile', tone: 'good' });
  if (p.faceCount > 1 && p.allEyesOpen) out.push({ key: 'lx.reason.eyesAll', tone: 'good' });
  else if (p.faceCount > 0 && p.allEyesOpen) out.push({ key: 'lx.reason.eyesOpen', tone: 'good' });
  // „Clară” lângă „prea întunecată” (Muse val 15, P1-3): în poza întunecată, lauda vine din claritatea brută,
  // nu din curba de peisaj — întunericul e chiar motivul pentru care nu se vede.
  const dark = p.exposure < 28 && !lowKeyWithLights(p);
  if ((dark ? p.sharpness : sharp) >= 70) out.push({ key: 'lx.reason.sharp', tone: 'good' });
  if (p.goldenHourDetected && nearSunriseOrSunset(p.capturedAt)) out.push({ key: 'lx.reason.goldenHour', tone: 'good' });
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
  if (people || isMoment(p) || p.bestSmile >= 0.3) return 'lx.day.why.noDefect';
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
