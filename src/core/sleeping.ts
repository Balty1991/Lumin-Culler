/**
 * core/sleeping.ts
 * Somnul nu e un cusur (Muse val 19, D-3): bebelușul care doarme primea scor 2, pentru că ochii
 * închiși și lipsa zâmbetului erau citite ca defecte. Explicațiile știau deja de somn
 * (core/contentNotes.ts); de aici încolo știe și scorul.
 *
 * Doarme: eticheta de somn, sau un bebeluș cu ochii închiși. Un adult care clipește NU doarme:
 * acolo ochii închiși rămân cusur.
 */
const SLEEP_TAG = /^(sleep|sleeping|nap|asleep)$/i;
const BABY_TAG = /^(baby|newborn|infant)$/i;

export function sleepingSubject(a: {
  faceCount?: number;
  allEyesOpen?: boolean;
  sceneTags?: readonly string[];
  faces?: readonly { isBlinking?: boolean }[];
}): boolean {
  if ((a.faceCount ?? 0) <= 0) return false;
  const tags = a.sceneTags ?? [];
  if (tags.some(t => SLEEP_TAG.test(t))) return true;
  const eyesClosed = a.allEyesOpen === false || (a.faces ?? []).some(f => f.isBlinking === true);
  return eyesClosed && tags.some(t => BABY_TAG.test(t));
}
