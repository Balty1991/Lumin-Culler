/**
 * core/lensCover.ts
 * Un deget peste obiectiv: o zonă mare, netedă, roșcată (lumina trece prin piele), lipită de marginea pozei, cu conturul
 * topit, lângă un rest clar. Raportat: degetul de pe jumătate de poză, „păstrată: e clară”, nota 82.
 *
 * Ce o deosebește de ce îi seamănă: peretele maro, lemnul și pielea luminată normal sunt mai puțin roșii; apusul are
 * mult mai puțin albastru; canapeaua sau rochia roșie au conturul ascuțit. Măsurat pe 602 poze reale: nicio alarmă.
 * Port 1:1 în android/.../plugins/LensCover.kt; paritatea: lensCover.parity.txt. Verdictul: qualityJudge.lensCovered.
 */
/** Latura imaginii primite, a celei mediate pe 4×4 (fără zgomot) și câte pătrate de 4 px are pe o latură. */
export const COVER_SIDE = 320;
const SMALL = 80, GRID = 20, CELL = 4;
const SMOOTH = 6, RED_CELL = 1.25, BLUE_CELL = 0.85;
const MIN_AREA = 0.12, MIN_SIDE = 0.4, RED = 1.75, BLUE = 0.65, REST_DETAIL = 15;
/** Conturul: cât din diferența de culoare se face într-un singur pas de pixel. Ascuțit ~0,7, topit ~0,3. */
const SOFT_EDGE = 0.4, REACH = 6, MIN_STEP = 40, MIN_CROSSINGS = 4;

const at = (values: number[], p: number): number => values.sort((a, b) => a - b)[Math.floor((values.length - 1) * p)];

/** Cât din poză e acoperit (0..1), sau `undefined` când nu arată a deget. `rgb` = 320×320, câte trei valori pe pixel. */
export function lensCover(rgb: ArrayLike<number>, stride: 3 | 4 = 3): number | undefined {
  const s = new Float64Array(SMALL * SMALL * 3), g = new Float64Array(SMALL * SMALL), k = COVER_SIDE / SMALL;
  for (let y = 0; y < COVER_SIDE; y++) for (let x = 0; x < COVER_SIDE; x++) {
    const o = (Math.floor(y / k) * SMALL + Math.floor(x / k)) * 3, i = (y * COVER_SIDE + x) * stride;
    s[o] += rgb[i] / (k * k); s[o + 1] += rgb[i + 1] / (k * k); s[o + 2] += rgb[i + 2] / (k * k);
  }
  for (let i = 0; i < g.length; i++) g[i] = 0.299 * s[i * 3] + 0.587 * s[i * 3 + 1] + 0.114 * s[i * 3 + 2];
  const mean = new Float64Array(GRID * GRID * 3), rough = new Float64Array(GRID * GRID), mark = new Int32Array(GRID * GRID);
  for (let c = 0; c < GRID * GRID; c++) {
    const cx = (c % GRID) * CELL, cy = Math.floor(c / GRID) * CELL;
    let e = 0;
    for (let y = cy; y < cy + CELL; y++) for (let x = cx; x < cx + CELL; x++) {
      const i = y * SMALL + x;
      for (let b = 0; b < 3; b++) mean[c * 3 + b] += s[i * 3 + b] / (CELL * CELL);
      if (x > 0 && y > 0 && x < SMALL - 1 && y < SMALL - 1) e += (g[i - SMALL] + g[i + SMALL] + g[i - 1] + g[i + 1] - 4 * g[i]) ** 2;
    }
    rough[c] = Math.sqrt(e / (CELL * CELL));
    const r = mean[c * 3], v = mean[c * 3 + 1], b = mean[c * 3 + 2];
    mark[c] = r >= 30 && r >= RED_CELL * v && v >= BLUE_CELL * b && r - b >= 20 && rough[c] < SMOOTH ? -1 : 0;
  }
  // Cea mai mare zonă lipită de o margine.
  let best = 0, size = 0, side = 0;
  const rest = Array.from(rough).filter((_, c) => mark[c] === 0);
  for (let c = 0, id = 1; c < mark.length; c++) {
    if (mark[c] !== -1) continue;
    const queue = [c], edges = [0, 0, 0, 0];
    mark[c] = id;
    for (let q = 0; q < queue.length; q++) {
      const n = queue[q], x = n % GRID, y = Math.floor(n / GRID);
      if (y === 0) edges[0]++; if (y === GRID - 1) edges[1]++; if (x === 0) edges[2]++; if (x === GRID - 1) edges[3]++;
      for (const m of [x > 0 ? n - 1 : -1, x < GRID - 1 ? n + 1 : -1, y > 0 ? n - GRID : -1, y < GRID - 1 ? n + GRID : -1]) {
        if (m >= 0 && mark[m] === -1) { mark[m] = id; queue.push(m); }
      }
    }
    const touch = Math.max(...edges);
    if (touch > 0 && queue.length > size) { best = id; size = queue.length; side = touch; }
    id++;
  }
  const area = size / (GRID * GRID);
  if (area < MIN_AREA || side < MIN_SIDE * GRID || !rest.length || at(rest, 0.75) < REST_DETAIL) return undefined;
  let r = 0, v = 0, b = 0;
  for (let c = 0; c < mark.length; c++) if (mark[c] === best) { r += mean[c * 3]; v += mean[c * 3 + 1]; b += mean[c * 3 + 2]; }
  if (r < RED * v || b < BLUE * v) return undefined;
  const steps: number[] = [];
  for (let line = 0; line < GRID; line++) for (let pos = 0; pos < GRID - 1; pos++) for (const flat of [true, false]) {
    const cell = (p: number) => mark[flat ? line * GRID + p : p * GRID + line] === best;
    if (cell(pos) === cell(pos + 1)) continue;
    const from = Math.max(0, (pos + 1) * CELL - REACH), to = Math.min(SMALL, (pos + 1) * CELL + REACH);
    const px = (p: number, band: number) => {
      let sum = 0;
      for (let j = 0; j < CELL; j++) sum += s[(flat ? (line * CELL + j) * SMALL + p : p * SMALL + line * CELL + j) * 3 + band];
      return sum / CELL;
    };
    const diff = (p: number, q: number) => Math.abs(px(p, 0) - px(q, 0)) + Math.abs(px(p, 1) - px(q, 1)) + Math.abs(px(p, 2) - px(q, 2));
    const total = diff(from, to - 1);
    if (total <= MIN_STEP) continue;
    let top = 0;
    for (let p = from; p < to - 1; p++) top = Math.max(top, diff(p, p + 1));
    steps.push(top / total);
  }
  if (steps.length < MIN_CROSSINGS || at(steps, 0.5) > SOFT_EDGE) return undefined;
  return Math.round(area * 1000) / 1000;
}
