import { describe, expect, it } from 'vitest';
import type { PhotoView } from '../state/store';
import { addFindings, lotShare, NO_FINDINGS, readPct } from './readFindings';

const photo = (id: string, over: Partial<PhotoView> = {}): PhotoView => ({
  id, status: 'review', aiScore: 60, aiDecided: true, faceCount: 1, personNames: [], sceneTags: [], aiFactors: [], mediaUri: id,
  allEyesOpen: true, bestSmile: 0, sharpness: 80, dHash: 'aaaaaaaaaaaaaaaa', importedAt: 1, ...over
} as unknown as PhotoView);

describe('ce s-a găsit sigur în timpul citirii', () => {
  it('numără doar loturile terminate', () => {
    const photos = [photo('a', { groupId: 'g', status: 'selected' }), photo('b', { groupId: 'g' }), photo('c', { sharpness: 1 })];
    const one = addFindings(NO_FINDINGS, photos, new Set(['a']));
    expect([one.faces, one.series, one.blurry]).toEqual([1, 0, 0]);
    const all = addFindings(one, photos, new Set(['b', 'c']));
    expect([all.faces, all.series, all.blurry]).toEqual([3, 1, 1]);
  });

  it('nu scade când o poză se schimbă după aceea, și nu numără de două ori', () => {
    const shut = photo('a', { allEyesOpen: false });
    const one = addFindings(NO_FINDINGS, [shut], new Set(['a']));
    expect(one.blinks).toBe(1);
    expect(addFindings(one, [photo('a')], new Set(['a']))).toBe(one);
    expect(addFindings(one, [photo('a'), photo('b')], new Set(['b'])).blinks).toBe(1);
  });
});

describe('procentul citirii', () => {
  it('nu ajunge la 100 cât mai e de lucru', () => {
    expect(readPct({ done: 150, total: 150 })).toBe(99);
    expect(readPct({ done: 150, total: 150, ready: 0 })).toBe(90);
    expect(readPct({ done: 150, total: 150, ready: 0.5 })).toBe(95);
    expect(readPct({ done: 150, total: 150, ready: 1 })).toBe(99);
    expect(readPct({ done: 0, total: 0 })).toBe(0);
  });
  it('partea din lot crește și când încep analizele complete', () => {
    const steps = [
      { phase: 'analiza', done: 8, total: 16 }, { phase: 'analiza', done: 16, total: 16 },
      { phase: 'grupare', done: 16, total: 16, upgradesDone: 0, upgradesTotal: 10 }, { phase: 'grupare', done: 16, total: 16, upgradesDone: 10, upgradesTotal: 10 }
    ].map(p => lotShare(p, false));
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(steps[steps.length - 1]).toBe(1);
    expect(lotShare({ phase: 'analiza', done: 16, total: 16 }, true)).toBe(1);
  });
});
