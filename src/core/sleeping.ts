/**
 * core/sleeping.ts
 * Somnul nu e un cusur (Muse val 19, D-3): bebelușul care doarme primea scor 2, pentru că ochii
 * închiși și lipsa zâmbetului erau citite ca defecte. Explicațiile știau deja de somn
 * (core/contentNotes.ts); de aici încolo știe și scorul.
 *
 * Doarme: eticheta de somn, sau un bebeluș cu ochii închiși. Un adult care clipește NU doarme:
 * acolo ochii închiși rămân cusur. Nici un bebeluș care plânge: ochii lui sunt strânși, dar gura e deschisă
 * fără zâmbet (raportat cu captură: „doarme liniștit”, nota 93, pe un bebeluș care urla).
 *
 * Aici e judecata pentru NOTĂ, îngăduitoare: un bebeluș cu ochii închiși nu e pedepsit. Ca să se și SPUNĂ
 * „doarme”, trebuie dovadă: core/evidence.ts (asleepProven).
 */
import { cryingIn } from './evidence';

const SLEEP_TAG = /^(sleep|sleeping|nap|asleep)$/i;
const BABY_TAG = /^(baby|newborn|infant)$/i;
/** Spus de o descriere a pozei, nu ghicit din „bebeluș + ochi strânși”. */
const SLEEP_SEEN = /^(sleeping|asleep)$/i;
const CRY_TAG = /^(cry|crying|tears)$/i;

export function sleepingSubject(a: {
  faceCount?: number;
  allEyesOpen?: boolean;
  sceneTags?: readonly string[];
  groupAwkwardRatio?: number;
  faces?: readonly { isBlinking?: boolean; mouthOpen?: boolean; smile?: number }[];
}): boolean {
  if ((a.faceCount ?? 0) <= 0) return false;
  const tags = a.sceneTags ?? [];
  if (tags.some(t => CRY_TAG.test(t)) || cryingIn(a as Parameters<typeof cryingIn>[0])) return false;
  if (tags.some(t => SLEEP_SEEN.test(t))) return true;
  // Gura larg deschisă, fără zâmbet: plâns, căscat sau vorbă, nu somn.
  if ((a.groupAwkwardRatio ?? 0) > 0 || (a.faces ?? []).some(f => f.isBlinking === true && f.mouthOpen === true && (f.smile ?? 0) < 0.4)) return false;
  if (tags.some(t => SLEEP_TAG.test(t))) return true;
  const eyesClosed = a.allEyesOpen === false || (a.faces ?? []).some(f => f.isBlinking === true);
  return eyesClosed && tags.some(t => BABY_TAG.test(t));
}
