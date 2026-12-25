import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { edgeDetail, type EdgeBox } from './edgeDetail';

/**
 * Imagine generată doar din întregi, ca să iasă identică aici și în EdgeDetailTest.kt: pătrate de
 * `cell` px cu gri la întâmplare, întinse pe orizontală pe `len` px (mișcare), plus zgomot ±`noise`.
 */
export function patternGray(w: number, h: number, cell: number, len: number, noise: number, seed: number): Float32Array {
  const hash = (a: number, b: number, c: number) => ((a * 7919 + b * 104729 + c * 1299709 + seed * 15485863) % 1000003) * 37 % 1009;
  const base = (x: number, y: number) => 30 + hash(Math.floor(x / cell), Math.floor(y / cell), 1) % 200;
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = 0; k < len; k++) s += base(x + k, y);
      out[y * w + x] = Math.fround(s / len) + (noise ? (hash(x, y, 2) % (2 * noise + 1)) - noise : 0);
    }
  }
  return out;
}

/** Fișierul comun cu testul Kotlin: w h cell len noise seed | cutie | faceEdge faceEdgeFine frameEdge faceStreak sweepEdge sweepStreak. */
const cases = readFileSync('src/core/edgeDetail.parity.txt', 'utf8').split('\n').filter(l => l && !l.startsWith('#')).map(line => {
  const [spec, box, want] = line.split('|').map(p => p.trim().split(/\s+/).map(v => (v === '-' ? undefined : Number(v))));
  return { line, spec: spec as number[], box: box as number[], want };
});

describe('edgeDetail', () => {
  it.each(cases)('paritate cu Kotlin: $line', ({ spec, box, want }) => {
    const [w, h, cell, len, noise, seed] = spec;
    const e = edgeDetail(patternGray(w, h, cell, len, noise, seed), w, h, [box as unknown as EdgeBox]);
    expect([e.faceEdge, e.faceEdgeFine, e.frameEdge, e.faceStreak, e.sweepEdge, e.sweepStreak]).toEqual(want);
  });

  const box: EdgeBox = [0.3, 0.2, 0.3, 0.3];
  it('mișcarea coboară marginile feței și ale cadrului, zgomotul nu', () => {
    const sharp = edgeDetail(patternGray(640, 800, 17, 1, 0, 3), 640, 800, [box]);
    const moved = edgeDetail(patternGray(640, 800, 17, 14, 0, 3), 640, 800, [box]);
    const noisy = edgeDetail(patternGray(640, 800, 17, 1, 12, 3), 640, 800, [box]);
    expect(moved.faceEdge!).toBeLessThan(sharp.faceEdge! * 0.6);
    expect(moved.frameEdge!).toBeLessThan(sharp.frameEdge! * 0.6);
    expect(Math.abs(noisy.faceEdge! - sharp.faceEdge!)).toBeLessThan(0.05);
  });

  it('nu depinde de contrast sau de lumină', () => {
    const g = patternGray(640, 800, 17, 6, 0, 5);
    const dim = g.map(v => 40 + v * 0.3);
    expect(Math.abs(edgeDetail(dim, 640, 800, [box]).faceEdge! - edgeDetail(g, 640, 800, [box]).faceEdge!)).toBeLessThan(0.01);
  });

  it('pe un cadru neted, pe o față prea mică sau pe o poză minusculă nu spune nimic', () => {
    expect(edgeDetail(new Float32Array(640 * 800).fill(120), 640, 800, [box])).toEqual({});
    expect(edgeDetail(patternGray(640, 800, 17, 1, 0, 3), 640, 800, [[0.5, 0.5, 0.02, 0.02]]).faceEdge).toBeUndefined();
    expect(edgeDetail(patternGray(90, 90, 7, 1, 0, 3), 90, 90, []).frameEdge).toBeUndefined();
  });
});
