/**
 * lumin/beauty.ts
 * „Cât de frumoasă e poza pentru omul ăsta”, pe scara 1–10: scorul estetic din CLIP, mutat de
 * gustul personal când modelul lui e validat (±1,5). Folosit oriunde aplicația alege
 * „cele mai frumoase” (amintiri, colaje, raportul de dimineață, anul).
 *
 * O poză mișcată sau una în care cineva din prim-plan are ochii închiși nu e „cea mai frumoasă”, oricât
 * de bine e compusă: `flaw` o coboară peste tot unde se alege o copertă sau o creație (raportat: coperta
 * albumului era tortul mișcat; felicitarea lua cadrul în care tata clipește, deși seria avea unul bun).
 */
import { asleepProven, blinkers, cryingSeen, type FaceReading } from '../core/evidence';
import { blurDefect, cameraShake, doubtfulEdges, lensCovered, softEdges, type QualitySignals } from '../core/qualityJudge';

export interface BeautyInput extends Partial<Omit<QualitySignals, 'sceneTags'>> {
  aesthetic?: number; aiScore: number; tasteP?: number; facesPending?: boolean;
  poster?: 'maybe' | 'yes'; allEyesOpen?: boolean; bestSmile?: number; groupEyesOpenRatio?: number; reading?: FaceReading; sceneTags?: string[]; aiDescription?: string;
}

/** Mișcată sau neclară. O analiză fără claritate măsurată nu e învinuită de nimic. */
export function blurry(p: BeautyInput): boolean {
  return p.sharpness !== undefined && blurDefect({ ...p, faceCount: p.faceCount ?? 0, sharpness: p.sharpness, exposure: p.exposure ?? 50 });
}

/** Destul de clară ca s-o pui mare: nici mișcată, nici îndoielnică. O dală mare arată exact cusurul ăsta. */
export function steady(p: BeautyInput): boolean {
  const q = { ...p, faceCount: p.faceCount ?? 0, sharpness: p.sharpness ?? 100, exposure: p.exposure ?? 50 };
  return !blurry(p) && !softEdges(q) && !cameraShake(q) && !doubtfulEdges(q) && !lensCovered(q);
}

/** Cineva din prim-plan are ochii închiși. Un copil care doarme sau plânge nu e o greșeală de cadru. */
export function eyesShut(p: BeautyInput): boolean {
  const seen = { ...p, faceCount: p.faceCount ?? 0 };
  if (!seen.faceCount || asleepProven(seen) || cryingSeen(seen)) return false;
  return (blinkers(seen) ?? 0) > 0 || p.allEyesOpen === false;
}

// O dată pe poză: sortările o cer de zeci de ori pentru fiecare, iar la 30.000 de poze se simțea la închiderea sortării.
// O poză schimbată e alt obiect (magazinul nu scrie peste cel vechi), deci nota veche nu rămâne niciodată.
const flaws = new WeakMap<BeautyInput, number>();
/** Cât coboară cusurul pe scara 1–10: destul cât, dintre cadrele aceleiași clipe, să câștige cel curat. */
export function flaw(p: BeautyInput): number {
  let f = flaws.get(p);
  if (f === undefined) flaws.set(p, f = measureFlaw(p));
  return f;
}
function measureFlaw(p: BeautyInput): number {
  return (p.poster ? 6 : 0) + (blurry(p) ? 4 : steady(p) ? 0 : 2) + (eyesShut(p) ? (p.allEyesOpen === false ? 2.5 : 1.75) : 0);
}

/** Curată de pus mare: clară, cu ochii deschiși. */
export const clean = (p: BeautyInput): boolean => flaw(p) === 0;

/** Ordinea după scorul AI, cu cusururile la urmă: pentru coperte, colaje și filme. */
export const byShow = (a: BeautyInput, b: BeautyInput): number => (b.aiScore - 12 * flaw(b)) - (a.aiScore - 12 * flaw(a));

/** Cadrul care reprezintă seria: dintre cele păstrate, dacă sunt, cel fără cusur și cel mai bun. */
export function frameOf<P extends BeautyInput & { status?: string }>(series: readonly P[]): P {
  const kept = series.filter(p => p.status === 'selected');
  return [...(kept.length ? kept : series)].sort(byShow)[0];
}

export function beautyScore(p: BeautyInput): number {
  const base = (p.aesthetic ?? p.aiScore / 12) - flaw(p);
  // Citită doar pe miniatură: nota ei nu vede mișcarea (raportat la test: coperta era o fetiță mișcată).
  const read = p.facesPending ? base - 6 : base;
  return p.tasteP === undefined ? read : read + 3 * (p.tasteP - 0.5);
}

const scores = new WeakMap<BeautyInput, number>();
/** Nota pentru copertele poveștilor: frumusețea, plus un avans pentru pozele cu cineva numit. Socotită o dată pe poză, ca `flaw`. */
export function coverScore(p: BeautyInput & { personNames?: readonly string[] }): number {
  let s = scores.get(p);
  if (s === undefined) scores.set(p, s = beautyScore(p) + (p.personNames?.length ? 0.6 : 0));
  return s;
}
