import { centre, dot, faceVec } from '../core/faceSpace';

/**
 * lumin/looseOrder.ts
 * „Alte fețe”, în ordinea asemănării: fețele care ar putea fi ale aceluiași om stau una lângă alta,
 * iar când atingi una, cele care îi seamănă vin lângă ea, propuse. Funcții pure.
 */
interface Loose { photoId: string; faceIndex: number; embedding?: number[] }
/** De la atât în sus două fețe se țin alături. La „Mai e … aici?”, tot atât (lumin/faceIdentity.ts). */
export const ALIKE = 0.3;

/** Șiruri de fețe asemănătoare (întâi cele lungi), apoi cele singure, în ordinea primită. */
export function orderFaces<T extends Loose>(faces: readonly T[]): T[] {
  const left = faces.filter(f => f.embedding?.length);
  const runs: T[][] = [];
  while (left.length) {
    const run = [left.shift()!];
    for (;;) {
      const home = centre(run.map(f => f.embedding!));
      let at = -1, top = ALIKE;
      left.forEach((f, i) => { const s = dot(faceVec(f.embedding!), home); if (s >= top && !run.some(r => r.photoId === f.photoId)) { top = s; at = i; } });
      if (at < 0) break;
      run.push(left.splice(at, 1)[0]);
    }
    runs.push(run);
  }
  const many = runs.filter(r => r.length > 1).sort((a, b) => b.length - a.length);
  return [...many.flat(), ...runs.filter(r => r.length === 1).flat(), ...faces.filter(f => !f.embedding?.length)];
}

const same = (a: Loose, b: Loose) => a.photoId === b.photoId && a.faceIndex === b.faceIndex;

/** Fețele care seamănă cu cele alese, cele mai apropiate întâi. Un om nu apare de două ori într-o poză. */
export function alikeTo<T extends Loose>(faces: readonly T[], picked: readonly T[], most = 12): T[] {
  const own = picked.filter(f => f.embedding?.length);
  if (!own.length) return [];
  const home = centre(own.map(f => f.embedding!));
  const photos = new Set(picked.map(f => f.photoId));
  return faces.filter(f => f.embedding?.length && !photos.has(f.photoId)).map(f => ({ f, s: dot(faceVec(f.embedding!), home) }))
    .filter(x => x.s >= ALIKE).sort((a, b) => b.s - a.s).slice(0, most).map(x => x.f);
}

/** Fețele asemănătoare vin imediat după cea atinsă. Ce e înaintea ei stă pe loc: fața nu fuge de sub deget. */
export function bringNear<T extends Loose>(faces: readonly T[], anchor: T | null): T[] {
  const at = anchor ? faces.findIndex(f => same(f, anchor)) : -1;
  if (at < 0) return [...faces];
  const after = faces.slice(at + 1), near = alikeTo(after, [faces[at]]);
  return [...faces.slice(0, at + 1), ...near, ...after.filter(f => !near.includes(f))];
}
