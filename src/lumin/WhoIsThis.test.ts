import { describe, expect, it, vi } from 'vitest';

vi.mock('../state/store', () => {
  const state = { persons: [], askPrompt: async () => null, enrollFaceCluster: async () => {}, setNotice: () => {} };
  const useStore = (sel: (s: typeof state) => unknown) => sel(state);
  (useStore as unknown as { getState: () => typeof state }).getState = () => state;
  return { useStore };
});
vi.mock('./lxStore', () => {
  const state = { faceVersion: 0, reader: false, bumpFaces: () => {} };
  const useLx = (sel: (s: typeof state) => unknown) => sel(state);
  return { useLx };
});
vi.mock('./context', () => ({ useTr: () => (k: string) => k }));
vi.mock('./faces', () => ({ usePeopleFaces: () => ({ people: [], unknown: [], loose: [] }) }));
vi.mock('./faceIdentity', () => ({ autoNameFaces: async () => 0, markNotPerson: async () => {}, suggestFaces: async () => [] }));
vi.mock('./useLxPhotos', () => ({ visiblePhotos: () => [] }));
vi.mock('./FaceThumb', () => ({ FaceThumb: () => null }));
import { snoozeRecord } from './WhoIsThis';

describe('snoozeRecord (amânarea „Cine e?”)', () => {
  it('amână toate pozele grupului, nu doar prima — ordinea membrilor nu e stabilă între grupări', () => {
    expect(snoozeRecord({}, ['a', 'b', 'c'], 999)).toEqual({ a: 999, b: 999, c: 999 });
  });
  it('păstrează amânările vechi și nu modifică înregistrarea originală', () => {
    const cur = { x: 5 };
    const out = snoozeRecord(cur, ['a'], 9);
    expect(out).toEqual({ x: 5, a: 9 });
    expect(cur).toEqual({ x: 5 });
  });
});
