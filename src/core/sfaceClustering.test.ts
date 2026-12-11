import { describe, expect, it } from 'vitest';
import { clusterByMeanSimilarity } from './sfaceClustering';

/**
 * Algoritmul de grupare SFace, extras din lumin/faceIdentity.ts ca funcție
 * pură (pentru worker). Fixture-ul oglindește cazul din
 * faceIdentity.test.ts: gruparea trebuie să fie aceeași ca înainte de
 * extragere — a și c și d împreună (direcții aproape identice), b separat.
 */
type F = { id: string; embedding: number[] };
const face = (id: string, embedding: number[]): F => ({ id, embedding });

describe('clusterByMeanSimilarity', () => {
  it('grupează fețele aproape identice și le separă pe cele diferite', () => {
    const groups = clusterByMeanSimilarity(
      [face('a', [1, 0.1]), face('b', [0, 1]), face('c', [0.95, 0.15]), face('d', [1, 0])],
      0.42
    );
    expect(groups.map(g => g.map(f => f.id).sort())).toEqual([['a', 'c', 'd'], ['b']]);
  });

  it('un prag mai strict desface grupurile', () => {
    const groups = clusterByMeanSimilarity([face('a', [1, 0.1]), face('c', [0.95, 0.15])], 0.9999);
    expect(groups).toHaveLength(2);
  });

  it('lista goală dă zero grupuri', () => {
    expect(clusterByMeanSimilarity([], 0.42)).toEqual([]);
  });
});
