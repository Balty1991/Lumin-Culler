import { describe, expect, it } from 'vitest';
import { brightLevel, motionRatio, peakTileVariance } from './sharpnessMaps';

const W = 64, H = 64;

/** Textură aleatoare, deterministă (un LCG simplu). */
function noise(seed = 7): Float32Array {
  const g = new Float32Array(W * H);
  let s = seed;
  for (let i = 0; i < g.length; i++) { s = (s * 1103515245 + 12345) % 2147483648; g[i] = (s / 2147483648) * 255; }
  return g;
}

/** Media pe orizontală, pe `k` pixeli: urma unui aparat mișcat. */
function streak(g: Float32Array, k: number): Float32Array {
  const out = new Float32Array(g.length);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let d = -k; d <= k; d++) s += g[y * W + Math.max(0, Math.min(W - 1, x + d))];
      out[y * W + x] = s / (2 * k + 1);
    }
  }
  return out;
}

describe('sharpnessMaps', () => {
  it('detaliul egal pe direcții are motionRatio mare; urma de mișcare, mic', () => {
    const sharp = noise();
    expect(motionRatio(sharp, W, H)).toBeGreaterThan(0.5);
    expect(motionRatio(streak(sharp, 3), W, H)).toBeLessThan(0.2);
  });

  it('o imagine fără detaliu nu e „mișcată”', () => {
    expect(motionRatio(new Float32Array(W * H).fill(120), W, H)).toBe(1);
  });

  it('zona clară dintr-un cadru altfel neted dă claritatea de vârf, nu media', () => {
    const g = new Float32Array(W * H).fill(100);
    const tex = noise(3);
    // o pată clară de două pătrate (16×32) într-un colț
    for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) g[y * W + x] = tex[y * W + x];
    let sum = 0, sumSq = 0, n = 0;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const lap = g[i - W] + g[i + W] + g[i - 1] + g[i + 1] - 4 * g[i];
      sum += lap; sumSq += lap * lap; n++;
    }
    const global = sumSq / n - (sum / n) ** 2;
    expect(peakTileVariance(g, W, H)).toBeGreaterThan(global * 4);
  });

  it('brightLevel: luminanța sub care stau 99% din pixeli', () => {
    const dark = new Array(1000).fill(20);
    expect(brightLevel(dark)).toBe(8);
    // 2% lumini aprinse într-o scenă întunecată
    const night = [...new Array(980).fill(20), ...new Array(20).fill(255)];
    expect(brightLevel(night)).toBe(100);
    expect(brightLevel([])).toBe(0);
  });
});
