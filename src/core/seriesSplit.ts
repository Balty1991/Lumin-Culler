/**
 * core/seriesSplit.ts
 * Seriile se fac la import, pe amprenta de lumină (64 de biți) și pe oră. CLIP, care vede CE e în poză, vine
 * abia după. Aici seria se mai judecă o dată: cadrele care arată altceva ies din ea.
 * Raportat cu filmare (24 dec.): „Alege din 3” între doi oameni care dansează, un afiș și o fetiță care aleargă.
 */

/** Sub atât, două poze arată lucruri diferite (același prag ca CLIP_SCENE_VETO din hashCompare.worker). */
export const SAME_SCENE = 0.78;
/** Copie aproape identică: amprenta e dovada, oricât ar ezita CLIP. */
const NEAR_COPY_BITS = 4;

export interface SplitFrame { id: string; hash?: string; clip?: ArrayLike<number> }

function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0, n = Math.min(a.length, b.length); i < n; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  const d = Math.sqrt(na) * Math.sqrt(nb);
  return d > 0 ? dot / d : 0;
}
function bits(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) d++;
  return d;
}

/**
 * Bucățile adevărate ale unei serii. `null` = seria e bună (sau n-avem ce judeca). Un cadru fără vector
 * rămâne cu primul: lipsa dovezii nu rupe o serie reală.
 */
export function splitSeries(frames: readonly SplitFrame[]): string[][] | null {
  if (frames.filter(f => f.clip?.length).length < 2) return null;
  const parent = frames.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let i = 0; i < frames.length; i++) for (let j = i + 1; j < frames.length; j++) {
    const a = frames[i], b = frames[j];
    const same = !a.clip?.length || !b.clip?.length ? i === 0 || j === 0
      : cosine(a.clip, b.clip) >= SAME_SCENE || (!!a.hash && !!b.hash && a.hash.length === b.hash.length && bits(a.hash, b.hash) <= NEAR_COPY_BITS);
    if (same) parent[find(j)] = find(i);
  }
  const parts = new Map<number, string[]>();
  frames.forEach((f, i) => { const r = find(i), l = parts.get(r); if (l) l.push(f.id); else parts.set(r, [f.id]); });
  return parts.size > 1 ? [...parts.values()] : null;
}
