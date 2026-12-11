import { describe, expect, it, vi } from 'vitest';
vi.mock('@capacitor/core', () => ({ registerPlugin: () => ({}), Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.mock('../core/db', () => ({ db: {} }));
vi.mock('../state/store', () => ({ useStore: { getState: () => ({}) } }));
import { alsoRejected, clusterFaces, cosine, outlierFaces } from './faceIdentity';

const face = (id: string, e: number[]) => ({ photoId: id, faceIndex: 0, box: [0, 0, 0.2, 0.2] as [number, number, number, number], embedding: e });

describe('faceIdentity', () => {
  it('cosine', () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosine([1], [1, 2])).toBe(0);
  });
  it('grupează fețele care seamănă, cele mai mari grupuri primele', () => {
    const groups = clusterFaces([face('a', [1, 0.1]), face('b', [0, 1]), face('c', [0.95, 0.15]), face('d', [1, 0])]);
    expect(groups.map(g => g.map(f => f.photoId).sort())).toEqual([['a', 'c', 'd'], ['b']]);
  });
  it('scoate din album doar fața care nu seamănă cu celelalte ale omului', () => {
    const ami = [[1, 0.1, 0], [0.95, 0.15, 0], [1, 0.05, 0.05], [0.9, 0.2, 0]];
    expect(outlierFaces([...ami, [0, 0, 1]])).toEqual([4]);
    expect(outlierFaces(ami)).toEqual([]);
    // Sub 4 fețe nu se poate spune cine e „în plus”.
    expect(outlierFaces([[1, 0], [0, 1], [1, 0]])).toEqual([]);
    // Jumătate amestecate: nu se atinge nimic.
    expect(outlierFaces([[1, 0], [1, 0], [0, 1], [0, 1]])).toEqual([]);
  });
  it('„Nu e Ami”: pleacă și fețele puse de aplicație care seamănă cu cele respinse', () => {
    const ami = [[1, 0, 0], [0.97, 0.1, 0]];
    const alta = [[0, 1, 0]];
    // candidații: încă o „altă fetiță”, o Ami adevărată, una nehotărâtă
    expect(alsoRejected(alta, ami, [[0.05, 0.98, 0], [0.99, 0.05, 0], [0.7, 0.7, 0]])).toEqual([0]);
    expect(alsoRejected([], ami, [[0, 1, 0]])).toEqual([]);
  });
});
