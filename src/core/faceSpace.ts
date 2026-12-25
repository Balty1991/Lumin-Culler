/**
 * core/faceSpace.ts
 * Cum se compară două amprente SFace și cum devin grupuri. Funcții pure, folosite și în worker.
 *
 * De ce o axă: SFace a învățat pe adulți, iar toți copiii mici stau, pentru el, aproape unii de
 * alții. Măsurat (docs/EVAL_IDENTITATE.md): la pragul vechi, 21,6% din perechile de copii DIFERIȚI
 * treceau drept același copil (adulții: 0,014%) — de acolo albumul „Ada” cu trei copii în el.
 * `CHILD_AXIS` e direcția comună a fețelor de copil; scoasă din amprentă, rămâne doar ce îi
 * deosebește: 0,28% la copii, 0,001% la adulți. E o medie peste sute de fețe, nu fața cuiva.
 */
const CHILD_AXIS: readonly number[] = [
  -0.1753, 0.0015, 0.106, 0.034, 0.1275, 0.131, -0.0244, -0.0561, -0.1137, 0.0318, 0.1095, 0.1943, 0.1019, -0.0021, 0.0296, 0.0389,
  -0.0791, -0.0026, -0.0933, -0.0907, 0.1288, -0.0873, 0.0517, -0.1115, 0.064, 0.0201, -0.0753, 0.0611, 0.0553, -0.0231, 0.0825, 0.0577,
  0.0422, -0.0069, 0.014, -0.0678, -0.0291, 0.0056, 0.0229, -0.011, -0.0425, -0.0275, 0.0104, -0.0421, 0.1228, -0.1533, -0.0684, -0.0863,
  -0.0548, 0.1407, -0.0183, -0.0496, -0.0553, 0.0911, 0.0538, 0.0024, 0.1221, -0.223, -0.052, -0.0142, -0.0644, 0.0349, -0.2113, -0.0188,
  0.0462, -0.0636, 0.0917, 0.0281, -0.049, 0.0608, -0.0793, -0.0438, 0.0405, -0.1057, 0.1041, -0.0321, 0.0036, -0.0711, -0.2087, -0.0903,
  -0.0076, 0.0151, -0.1281, 0.0315, -0.1156, 0.0322, 0.0647, -0.1467, -0.0118, -0.0534, -0.0465, 0.1478, 0.0835, 0.1291, 0.0143, -0.1283,
  -0.0956, 0.1497, -0.0582, 0.0719, -0.1103, 0.0192, -0.1002, -0.039, -0.0357, -0.1766, -0.038, -0.1047, 0.0634, 0.0538, 0.163, 0.0775,
  -0.1115, -0.1361, 0.1582, 0.1334, -0.0259, 0.0644, -0.0425, 0.1223, 0.111, 0.0294, 0.0984, 0.0072, 0.0798, -0.1116, -0.0964, -0.0286,
];
/** Peste atât pe axă, fața e de copil mic (adulți: 1 din 200). Copiii mari nu ajung aici. */
export const CHILD_FACE = 0.4;

/** Ce știm despre fața din care s-a făcut amprenta (FaceEmbedPlugin). */
export interface FaceQuality { /** Latura feței, în pixeli. */ px: number; /** Întoarsă din profil: 0 = din față, 0,4 ≈ 28°. */ turn: number; /** Claritatea feței îndreptate. */ sharp: number; /** Lungimea amprentei brute: sub 7,8 modelul nu vede un om (pisică, mască, desen). */ norm?: number }

const spaced = new WeakMap<readonly number[], Float32Array>();
/** Amprenta fără partea comună copiilor, de lungime 1. Ținută minte pe amprentă. */
export function faceVec(e: readonly number[]): Float32Array {
  let v = spaced.get(e);
  if (!v) {
    v = Float32Array.from(e);
    if (v.length === CHILD_AXIS.length) { let k = 0; for (let i = 0; i < v.length; i++) k += v[i] * CHILD_AXIS[i]; for (let i = 0; i < v.length; i++) v[i] -= k * CHILD_AXIS[i]; }
    unit(v);
    spaced.set(e, v);
  }
  return v;
}
/** Cât de copil arată fața (0..1). */
export function childLevel(e: readonly number[]): number {
  if (e.length !== CHILD_AXIS.length) return 0;
  let d = 0, n = 0;
  for (let i = 0; i < e.length; i++) { d += e[i] * CHILD_AXIS[i]; n += e[i] * e[i]; }
  return n ? d / Math.sqrt(n) : 0;
}
function unit(v: Float32Array): Float32Array {
  let n = 0;
  for (const x of v) n += x * x;
  if (n) { n = Math.sqrt(n); for (let i = 0; i < v.length; i++) v[i] /= n; }
  return v;
}
export function dot(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;
  let d = 0;
  for (let i = 0; i < a.length; i++) d += a[i] * b[i];
  return d;
}
/** Asemănarea a două fețe (cosinus, în spațiul de mai sus). */
export const likeness = (a: readonly number[], b: readonly number[]): number => dot(faceVec(a), faceVec(b));
/** Centrul mai multor fețe. */
export function centre(list: readonly (readonly number[])[]): Float32Array {
  const c = new Float32Array(list[0]?.length ?? 0);
  for (const e of list) { const v = faceVec(e); for (let i = 0; i < c.length; i++) c[i] += v[i] ?? 0; }
  return unit(c);
}

export interface GroupFace { photoId?: string; embedding: number[]; box?: readonly number[]; blinking?: boolean; unaligned?: boolean; quality?: FaceQuality | null }

/** Modelul nu recunoaște un om aici: animale, măști, jucării (nu toate păpușile). */
export const noHuman = (q?: FaceQuality | null): boolean => q?.norm !== undefined && q.norm < 7.8;

/** Foarte mică, din profil, neclară, cu ochii închiși sau neîndreptată: nu începe un grup și nu dă nume. */
export function weakFace(f: GroupFace): boolean {
  if (f.blinking || f.unaligned) return true;
  if (f.quality) return f.quality.px < 40 || f.quality.turn > 0.5 || f.quality.sharp < 12 || noHuman(f.quality);
  return !!f.box && f.box[2] * f.box[3] < 0.004;
}

/** Nicio față din grup nu e mai departe de atât (sub prag) de oricare alta: A≈B≈C nu mai leagă A de C. */
const FARTHEST = 0.12;
/**
 * Prima pereche a unui grup cere puțin mai mult: doi străini care seamănă întâmplător sunt aproape mereu
 * o pereche singură (măsurat: 12,3 → 4,3 fețe străine, fără să se piardă nimic din ai casei).
 */
const PAIR = 0.04;
/** Două grupuri întregi se unesc doar când centrele lor sunt mult mai apropiate decât cere pragul. */
const JOIN = 0.16;

/**
 * Grupează fețele aceluiași om. Întâi fețele bune, cele mai mari întâi, măsurate cu centrul
 * grupului (nu cu un vecin); două fețe din aceeași poză nu sunt niciodată același om; la sfârșit,
 * fiecare față e măsurată din nou cu restul grupului, iar cine nu mai ajunge la prag iese.
 */
export function groupFaces<T extends GroupFace>(faces: readonly T[], threshold: number): T[][] {
  interface G { members: T[]; sum: Float32Array; photos: Set<string> }
  const vec = (f: T) => faceVec(f.embedding);
  const add = (g: G, f: T, k = 1) => { const v = vec(f); for (let i = 0; i < g.sum.length; i++) g.sum[i] += k * (v[i] ?? 0); };
  const near = (v: Float32Array, sum: Float32Array) => { let d = 0, n = 0; for (let i = 0; i < sum.length; i++) { d += (v[i] ?? 0) * sum[i]; n += sum[i] * sum[i]; } return n ? d / Math.sqrt(n) : 0; };
  const clash = (g: G, f: T) => f.photoId !== undefined && g.photos.has(f.photoId);
  const size = (f: T) => f.quality?.px ?? Math.sqrt((f.box?.[2] ?? 0) * (f.box?.[3] ?? 0)) * 1600;
  const make = (members: T[]): G => { const g: G = { members, sum: new Float32Array(members[0].embedding.length), photos: new Set() }; for (const f of members) { add(g, f); if (f.photoId !== undefined) g.photos.add(f.photoId); } return g; };

  const good = faces.filter(f => !weakFace(f)).map((f, i) => ({ f, i, s: size(f) })).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.f);
  let groups: G[] = [];
  for (const f of good) {
    const v = vec(f);
    let best: G | null = null, top = -1;
    for (const g of groups) {
      if (g.sum.length !== v.length || clash(g, f)) continue;
      const s = near(v, g.sum);
      if (s > top && s >= threshold + (g.members.length === 1 ? PAIR : 0) && g.members.every(m => dot(v, vec(m)) >= threshold - FARTHEST)) { best = g; top = s; }
    }
    if (best) { best.members.push(f); add(best, f); if (f.photoId !== undefined) best.photos.add(f.photoId); } else groups.push(make([f]));
  }
  // Încă o privire, cu grupul întreg: prima față hotărâse singură cine o urmează.
  const out: T[] = [];
  for (const g of groups) while (g.members.length > 1) {
    let worst = -1, low = threshold;
    g.members.forEach((m, i) => { add(g, m, -1); const s = near(vec(m), g.sum); add(g, m); if (s < low) { low = s; worst = i; } });
    if (worst < 0) break;
    const [m] = g.members.splice(worst, 1);
    add(g, m, -1);
    if (m.photoId !== undefined) g.photos.delete(m.photoId);
    out.push(m);
  }
  // Același om, în două grupuri doar din cauza ordinii: se unesc, dacă n-au nicio poză în comun.
  const big = groups.filter(g => g.members.length > 1).sort((a, b) => b.members.length - a.members.length);
  for (let i = 0; i < big.length; i++) for (let j = i + 1; j < big.length; j++) {
    const a = big[i], b = big[j];
    if (a.sum.length !== b.sum.length || near(unit(Float32Array.from(b.sum)), a.sum) < threshold + JOIN || [...b.photos].some(p => a.photos.has(p))) continue;
    big[i] = make([...a.members, ...b.members]);
    big.splice(j, 1);
    j = i;
  }
  groups = [...big, ...groups.filter(g => g.members.length === 1), ...out.map(f => make([f]))];
  const homes = groups.filter(g => g.members.length > 1);
  for (const f of faces) {
    if (!weakFace(f)) continue;
    const v = vec(f);
    let best: G | null = null, top = threshold;
    for (const g of homes) { if (g.sum.length !== v.length || clash(g, f)) continue; const s = near(v, g.sum); if (s >= top) { best = g; top = s; } }
    if (best) { best.members.push(f); if (f.photoId !== undefined) best.photos.add(f.photoId); } else groups.push(make([f]));
  }
  return groups.map(g => g.members).sort((a, b) => b.length - a.length);
}
