/**
 * lumin/heldPhotos.ts
 * Cifrele nu se schimbă sub ochii omului. După prima privire și la fiecare pornire, AI-ul completează
 * în fundal (fețe mici, CLIP, note noi), iar Azi și Galeria săreau singure: „Neclare 1 → 2”, „De hotărât
 * 19 → 20 → 42”, „Păstrate 32 → 41” (filmare, 25 dec.). Ce schimbă fundalul la o poză deja arătată
 * așteaptă până omul trece pe alt ecran sau revine în aplicație; ce face omul se vede pe loc.
 * Fără React și fără magazin, ca să se poată testa.
 */
import type { PhotoView } from '../state/store';

/** Ce doar omul (sau galeria telefonului) schimbă la o poză. */
const OWN: readonly (keyof PhotoView)[] = ['edits', 'rating', 'colorLabel', 'clientFeedback', 'decisionReasons', 'decisionNote', 'notSo', 'personNames', 'petNames', 'iptcCaption', 'fileName', 'mediaUri', 'capturedAt'];
const same = (a: unknown, b: unknown) => a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]));

/** Schimbarea vine din mâna omului: o hotărâre a lui (sau luată înapoi), un nume, o editare. */
export function ownChange(before: PhotoView, now: PhotoView): boolean {
  if (now.status !== before.status && (now.aiDecided === false || before.aiDecided === false)) return true;
  if ((now.aiDecided === false) !== (before.aiDecided === false)) return true;
  return OWN.some(k => !same(before[k], now[k]));
}

/**
 * Lista de arătat. `shown` = ce e pe ecran, `prev` = magazinul dinaintea schimbării, `live` = magazinul acum.
 * `touched`: omul tocmai a apăsat ceva, deci schimbarea de acum e răspunsul la el (și „Sortează” pune
 * hotărâri de-ale AI-ului). Pozele noi apar și cele șterse dispar mereu. Aceeași listă = nimic de redesenat.
 */
export function holdBackground(shown: readonly PhotoView[], prev: readonly PhotoView[], live: readonly PhotoView[], touched: boolean): readonly PhotoView[] {
  const onScreen = new Map(shown.map(p => [p.id, p]));
  const before = touched ? new Map(prev.map(p => [p.id, p])) : null;
  const next = live.map(p => {
    const s = onScreen.get(p.id);
    return !s || s === p || ownChange(s, p) || (before && before.get(p.id) !== p) ? p : s;
  });
  return next.length === shown.length && next.every((p, i) => p === shown[i]) ? shown : next;
}
