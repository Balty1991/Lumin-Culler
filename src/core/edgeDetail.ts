/**
 * core/edgeDetail.ts
 * Cât de „ascuțite” sunt marginile, pe față și în tot cadrul: măsura care vede mișcarea.
 *
 * De ce nu ajunge varianța laplacianului pe 320×320 (`sharpness`): la 320 de pixeli o urmă de 12 px
 * din poza mare are 2–3 px, iar valoarea depinde de contrast. Raportat: copilul mișcat la tort, 100 din
 * 100. Aici se compară energia gradientului la scară fină cu aceeași energie pe imaginea micșorată de 4
 * ori. Raportul nu depinde de contrast sau de lumină: o margine clară îl are pe la 0,3, una întinsă pe
 * mulți pixeli coboară spre 0,08.
 *
 * Mișcarea șterge detaliul într-o SINGURĂ direcție. De aceea nu se ia media, ci direcția cea mai ștearsă:
 * cel mai mic λ din det(F − λC) = 0, unde F și C sunt tensorii de gradient (fin și grosier) ai regiunii.
 * Unde o direcție nu are deloc margini (un gard, un orizont), termenul DELTA trage spre „clar”.
 *
 * Zgomotul de noapte pare detaliu fin, deci se scade: varianța lui se estimează pe zonele cele mai netede.
 *
 * Port 1:1 în android/.../plugins/EdgeDetail.kt; paritatea se verifică pe aceleași date
 * (edgeDetail.parity.fixture.json) în edgeDetail.test.ts și EdgeDetailTest.kt. Pragurile sunt în qualityJudge.ts.
 */

/** De câți pixeli e făcut un pixel „grosier”. */
const COARSE = 4;
/** Latura unui pătrat, pe imaginea la jumătate (640 px latura lungă). */
export const EDGE_TILE = 40;
/** Pe tot cadrul se citește un rând din două: aceeași valoare (±0,01), jumătate din timp. */
const FRAME_STEP = 2;
const DELTA = 0.05;
/** Cât are o margine clară: spre asta trage DELTA când nu e nimic de măsurat. */
const SHARP_RATIO = 0.35;
/** Sub atât (plus zgomotul), pătratul e neted: nu spune nimic despre claritate. */
const MIN_ENERGY = 20;
const MIN_TILES = 12;
/** Nici o poză complet neclară nu coboară sub ~0,07: mai jos, zgomotul scăzut a mâncat semnalul. */
const NOISE_EATEN = 0.06;
/** O față mai mică de atât, pe imaginea măsurată, nu se poate judeca. */
const MIN_FACE_PX = 20;
/** Peste zgomotul ăsta, scara fină a feței nu mai spune nimic. */
const FINE_MAX_NOISE = 1;
/** Fețe mai mici de atât (din aria cadrului) sunt trecători: nu ele hotărăsc. La fel ca MIN_SUBJECT_FACE_AREA. */
const MIN_FACE_AREA = 0.004;
/** Dintr-un grup contează fețele cel puțin cât o treime din cea mai mare. */
const MAIN_FACE_SHARE = 0.35;

export type EdgeBox = readonly [number, number, number, number];

export interface EdgeDetail {
  /** Cea mai clară dintre fețele principale, la jumătate de rezoluție. Absent = nemăsurat. */
  faceEdge?: number;
  /** Aceeași față la rezoluție întreagă; absent când poza are zgomot. */
  faceEdgeFine?: number;
  /**
   * Cât de la fel sunt direcțiile pe față, 0..1: mișcarea șterge una singură (~0,6), pielea netedă și lipsa de
   * focus le lasă pe amândouă la fel (~0,8–0,9). Fără el, o față mare și clară părea mișcată.
   */
  faceStreak?: number;
  /** Cele mai clare zone ale cadrului (al 90-lea percentil). */
  frameEdge?: number;
  /**
   * Tot cadrul deodată, fiecare zonă cu aceeași greutate: direcția cea mai ștearsă și cât de la fel sunt cele două.
   * Când aparatul se mișcă, toate zonele pierd ACEEAȘI direcție, deci urma se vede și dacă fața a ieșit moale în
   * ambele (raportat: copiii de pe canapea, mișcați, „Păstrată”). Texturile obișnuite se compensează între ele.
   */
  sweepEdge?: number;
  sweepStreak?: number;
}

const round3 = (x: number): number => Math.round(x * 1000) / 1000;

/** Imaginea la jumătate: media pe câte 2×2 pixeli. */
export function halve(gray: ArrayLike<number>, w: number, h: number): { gray: Float32Array; w: number; h: number } {
  const hw = Math.floor(w / 2), hh = Math.floor(h / 2);
  const out = new Float32Array(hw * hh);
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < hw; x++) {
      const i = y * 2 * w + x * 2;
      out[y * hw + x] = (gray[i] + gray[i + 1] + gray[i + w] + gray[i + w + 1]) / 4;
    }
  }
  return { gray: out, w: hw, h: hh };
}

/** Media pe pătrate de 4×4, pentru dreptunghiul dat. */
function coarseOf(gray: ArrayLike<number>, w: number, x0: number, y0: number, cw: number, ch: number): Float32Array {
  const out = new Float32Array(cw * ch);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      let s = 0;
      for (let j = 0; j < COARSE; j++) {
        const row = (y0 + y * COARSE + j) * w + x0 + x * COARSE;
        for (let i = 0; i < COARSE; i++) s += gray[row + i];
      }
      out[y * cw + x] = s / (COARSE * COARSE);
    }
  }
  return out;
}

/** Tensorul de gradient mediu [xx, yy, xy] pe dreptunghiul [x0,x1)×[y0,y1), din `step` în `step` rânduri. */
function tensor(g: ArrayLike<number>, w: number, x0: number, y0: number, x1: number, y1: number, step = 1): [number, number, number] {
  let xx = 0, yy = 0, xy = 0, n = 0;
  for (let y = y0; y < y1 - 1; y += step) {
    for (let x = x0; x < x1 - 1; x++) {
      const i = y * w + x;
      const a = g[i], b = g[i + 1], c = g[i + w], d = g[i + w + 1];
      const gx = (b + d - a - c) / 2, gy = (c + d - a - b) / 2;
      xx += gx * gx; yy += gy * gy; xy += gx * gy; n++;
    }
  }
  return n ? [xx / n, yy / n, xy / n] : [0, 0, 0];
}

/** Varianța zgomotului pe un pătrat (operatorul Immerkaer: nu vede marginile drepte). */
function noiseOf(g: ArrayLike<number>, w: number, h: number, x0: number, y0: number, x1: number, y1: number): number {
  let s = 0, n = 0;
  for (let y = Math.max(1, y0); y < Math.min(h - 1, y1); y += FRAME_STEP) {
    for (let x = Math.max(1, x0); x < Math.min(w - 1, x1); x++) {
      const i = y * w + x;
      const v = g[i - w - 1] - 2 * g[i - w] + g[i - w + 1] - 2 * g[i - 1] + 4 * g[i] - 2 * g[i + 1] + g[i + w - 1] - 2 * g[i + w] + g[i + w + 1];
      s += v * v; n++;
    }
  }
  return n ? s / n / 36 : 0;
}

/** Raportul fin/grosier pe direcția cea mai ștearsă și pe cea mai clară. */
export function edgeDirections(f: readonly number[], c: readonly number[], noise: number): [number, number] {
  const d = DELTA * (c[0] + c[1]) / 2 + 1e-6;
  const fx = f[0] - noise + SHARP_RATIO * d, fy = f[1] - noise + SHARP_RATIO * d, fxy = f[2];
  const cx = c[0] + d, cy = c[1] + d, cxy = c[2];
  const A = cx * cy - cxy * cxy;
  const B = -(fx * cy + fy * cx - 2 * fxy * cxy);
  const K = fx * fy - fxy * fxy;
  const root = Math.sqrt(Math.max(0, B * B - 4 * A * K));
  return [Math.max(0, (-B - root) / (2 * A)), Math.max(0, (-B + root) / (2 * A))];
}

function percentile(values: number[], p: number): number {
  values.sort((a, b) => a - b);
  return values[Math.floor((values.length - 1) * p)];
}

/** Zgomotul și cele mai clare zone, pe imaginea la jumătate. */
export function frameEdges(gray: ArrayLike<number>, w: number, h: number): { noise: number; frameEdge?: number; sweepEdge?: number; sweepStreak?: number } {
  const nx = Math.floor(w / EDGE_TILE), ny = Math.floor(h / EDGE_TILE);
  if (nx * ny < MIN_TILES) return { noise: 0 };
  const per = EDGE_TILE / COARSE;
  const cw = nx * per;
  const coarse = coarseOf(gray, w, 0, 0, cw, ny * per);
  const fine: [number, number, number][] = [], rough: [number, number, number][] = [];
  const noises: number[] = [], usable: number[] = [];
  for (let ty = 0; ty < ny; ty++) {
    for (let tx = 0; tx < nx; tx++) {
      const x0 = tx * EDGE_TILE, y0 = ty * EDGE_TILE;
      fine.push(tensor(gray, w, x0, y0, x0 + EDGE_TILE, y0 + EDGE_TILE, FRAME_STEP));
      rough.push(tensor(coarse, cw, tx * per, ty * per, (tx + 1) * per, (ty + 1) * per));
      const v = noiseOf(gray, w, h, x0, y0, x0 + EDGE_TILE, y0 + EDGE_TILE);
      let lum = 0;
      for (let y = 0; y < per; y++) for (let x = 0; x < per; x++) lum += coarse[(ty * per + y) * cw + tx * per + x];
      lum /= per * per;
      noises.push(v);
      // Negrul și albul plin taie zgomotul: acolo pare că nu e.
      if (lum > 14 && lum < 240) usable.push(v);
    }
  }
  const noise = percentile(usable.length > 4 ? usable : noises, 0.2);
  const ratios: number[] = [];
  const F = [0, 0, 0], C = [0, 0, 0];
  for (let i = 0; i < fine.length; i++) {
    const c = rough[i];
    const energy = c[0] + c[1];
    if (energy <= MIN_ENERGY + 3 * noise) continue;
    ratios.push(edgeDirections(fine[i], c, noise)[0]);
    for (let k = 0; k < 3; k++) { F[k] += (fine[i][k] - (k < 2 ? noise : 0)) / energy; C[k] += c[k] / energy; }
  }
  if (ratios.length < MIN_TILES) return { noise };
  const frameEdge = percentile(ratios, 0.9);
  if (frameEdge < NOISE_EATEN) return { noise };
  const [weak, strong] = edgeDirections(F, C, 0);
  return { noise, frameEdge: round3(frameEdge), sweepEdge: round3(weak), sweepStreak: round3(strong > 0 ? weak / strong : 1) };
}

/** Dreptunghiul feței, cu puțin păr și bărbie în jur, în pixeli. */
export function faceRect(box: EdgeBox, w: number, h: number): [number, number, number, number] {
  const [x, y, bw, bh] = box;
  return [
    Math.max(0, Math.floor((x - 0.1 * bw) * w)), Math.max(0, Math.floor((y - 0.15 * bh) * h)),
    Math.min(w, Math.floor((x + 1.1 * bw) * w)), Math.min(h, Math.floor((y + 1.1 * bh) * h))
  ];
}

/** Claritatea marginilor dintr-un dreptunghi; undefined = prea mic, neted sau plin de zgomot. */
export function regionEdge(gray: ArrayLike<number>, w: number, rect: readonly number[], noise: number): [number, number] | undefined {
  const [x0, y0, x1, y1] = rect;
  if (Math.min(x1 - x0, y1 - y0) < MIN_FACE_PX) return undefined;
  const cw = Math.floor((x1 - x0) / COARSE), ch = Math.floor((y1 - y0) / COARSE);
  const c = tensor(coarseOf(gray, w, x0, y0, cw, ch), cw, 0, 0, cw, ch);
  if (c[0] + c[1] <= MIN_ENERGY + 3 * noise) return undefined;
  const v = edgeDirections(tensor(gray, w, x0, y0, x1, y1), c, noise);
  return v[0] < NOISE_EATEN ? undefined : v;
}

/** Fețele după care se judecă poza: cele principale, nu trecătorii. */
export function mainEdgeBoxes(boxes: readonly EdgeBox[]): EdgeBox[] {
  const big = boxes.filter(b => b[2] * b[3] >= MIN_FACE_AREA);
  const top = Math.max(0, ...big.map(b => b[2] * b[3]));
  return big.filter(b => b[2] * b[3] >= MAIN_FACE_SHARE * top);
}

/**
 * Toată măsura. `gray` e poza cu latura lungă de cel mult 1280 px.
 * Din mai multe fețe se ia cea mai clară: un copil care se mișcă lângă altul clar nu strică poza.
 */
export function edgeDetail(gray: ArrayLike<number>, w: number, h: number, boxes: readonly EdgeBox[]): EdgeDetail {
  const half = halve(gray, w, h);
  const { noise, ...frame } = frameEdges(half.gray, half.w, half.h);
  let faceEdge: number | undefined, fine: number | undefined, streak = 1;
  for (const box of mainEdgeBoxes(boxes)) {
    const v = regionEdge(half.gray, half.w, faceRect(box, half.w, half.h), noise);
    if (v === undefined || (faceEdge !== undefined && v[0] <= faceEdge)) continue;
    faceEdge = v[0];
    streak = v[0] / v[1];
    fine = noise < FINE_MAX_NOISE ? regionEdge(gray, w, faceRect(box, w, h), noise)?.[0] : undefined;
  }
  return {
    ...(faceEdge !== undefined ? { faceEdge: round3(faceEdge), faceStreak: round3(streak) } : {}),
    ...(fine !== undefined ? { faceEdgeFine: round3(fine) } : {}),
    ...frame
  };
}
