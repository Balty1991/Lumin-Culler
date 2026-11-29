/**
 * core/sharpnessMaps.ts
 * Trei măsurători mici, pe imaginea gri de analiză (320×320), care lipseau ca
 * judecata calității să poată spune „fundal topit”, „aparat tremurat” și
 * „noapte cu lumini” (vezi core/qualityJudge.ts):
 *
 *  - peakTileVariance: claritatea celor mai clare zone (media celor mai clare
 *    două pătrate dintr-o grilă 4×4);
 *  - motionRatio: energia derivatei a doua pe cea mai slabă din 4 direcții
 *    (orizontal, vertical, două diagonale) față de cea mai puternică;
 *  - brightLevel: luminanța sub care stau 99% din pixeli, 0..100.
 *
 * Port 1:1 în android/.../plugins/ImageMath.kt (peakTileVariance, motionRatio,
 * brightLevel) — partea nativă e cea care rulează pe telefon; aici e calea web
 * și testul formulelor. Aceleași măsurători, în Python, în
 * scripts/quality-eval/measure.py.
 */

const PEAK_GRID = 4;

/** Varianța laplacianului pe cele mai clare două zone dintr-o grilă 4×4 (aceeași scară ca varianța globală). */
export function peakTileVariance(gray: ArrayLike<number>, w: number, h: number): number {
  const tw = Math.floor(w / PEAK_GRID);
  const th = Math.floor(h / PEAK_GRID);
  if (tw < 4 || th < 4) return 0;
  const vars: number[] = [];
  for (let gy = 0; gy < PEAK_GRID; gy++) {
    for (let gx = 0; gx < PEAK_GRID; gx++) {
      const x0 = Math.max(1, gx * tw), x1 = Math.min(w - 1, (gx + 1) * tw);
      const y0 = Math.max(1, gy * th), y1 = Math.min(h - 1, (gy + 1) * th);
      let sum = 0, sumSq = 0, n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = y * w + x;
          const lap = gray[i - w] + gray[i + w] + gray[i - 1] + gray[i + 1] - 4 * gray[i];
          sum += lap; sumSq += lap * lap; n++;
        }
      }
      vars.push(n > 0 ? Math.max(0, sumSq / n - (sum / n) ** 2) : 0);
    }
  }
  vars.sort((a, b) => a - b);
  return (vars[vars.length - 1] + vars[vars.length - 2]) / 2;
}

/** 0..1: cât de egal e detaliul pe direcții. Sub ~0,2 = urmă de mișcare într-o singură direcție. 1 pe o imagine fără detaliu. */
export function motionRatio(gray: ArrayLike<number>, w: number, h: number): number {
  let eh = 0, ev = 0, ed1 = 0, ed2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const c2 = 2 * gray[i];
      const dh = gray[i - 1] + gray[i + 1] - c2;
      const dv = gray[i - w] + gray[i + w] - c2;
      const d1 = gray[i - w - 1] + gray[i + w + 1] - c2;
      const d2 = gray[i - w + 1] + gray[i + w - 1] - c2;
      eh += dh * dh; ev += dv * dv; ed1 += d1 * d1; ed2 += d2 * d2; n++;
    }
  }
  if (n === 0) return 1;
  const hi = Math.max(eh, ev, ed1, ed2);
  if (hi / n < 1e-9) return 1;
  return Math.round((Math.min(eh, ev, ed1, ed2) / hi) * 1000) / 1000;
}

/**
 * Luminanța (0..100) sub care stau 99% din pixelii eșantionați — din histograma
 * cu 256 de trepte. `lum` sunt luminanțele 0..255 ale eșantionului (1 din 4 pixeli,
 * ca la expunere).
 */
export function brightLevel(lum: ArrayLike<number>): number {
  const n = lum.length;
  if (n === 0) return 0;
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[Math.max(0, Math.min(255, Math.floor(lum[i])))]++;
  const need = Math.ceil(n * 0.99);
  let acc = 0;
  for (let level = 0; level < 256; level++) {
    acc += hist[level];
    if (acc >= need) return Math.round((level / 255) * 100);
  }
  return 100;
}
