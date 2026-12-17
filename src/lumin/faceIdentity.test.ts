import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  analyses: [] as { photoId: string; faces: Record<string, unknown>[] }[],
  persons: [] as { id: string; name: string }[],
}));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => ({}), Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.mock('../core/db', () => ({
  db: {
    analyses: {
      each: async (cb: (a: { photoId: string; faces: Record<string, unknown>[] }) => void) => { for (const a of h.analyses) cb(a); },
      get: async (id: string) => h.analyses.find(a => a.photoId === id),
      put: async (a: { photoId: string; faces: Record<string, unknown>[] }) => {
        const i = h.analyses.findIndex(x => x.photoId === a.photoId);
        if (i >= 0) h.analyses[i] = a; else h.analyses.push(a);
      },
    },
    transaction: async (_mode: string, _table: unknown, cb: () => Promise<void>) => { await cb(); },
  },
}));
// Ajutoarele de citire în pagini (core/photoVectors.ts) peste aceeași bază simulată.
vi.mock('../core/photoVectors', () => ({
  eachAnalysis: async (cb: (a: { photoId: string; faces: Record<string, unknown>[] }) => void) => { for (const a of h.analyses) cb(a); },
  filterAnalyses: async (pred: (a: { photoId: string; faces: Record<string, unknown>[] }) => boolean) => h.analyses.filter(pred)
}));
vi.mock('../state/store', () => ({ useStore: { getState: () => ({ persons: h.persons }) } }));
import { alsoRejected, clusterFaces, confirmFace, cosine, markNotPerson, outlierFaces, scoreFace, unsureFaces } from './faceIdentity';

const face = (id: string, e: number[]) => ({ photoId: id, faceIndex: 0, box: [0, 0, 0.2, 0.2] as [number, number, number, number], embedding: e });
const box = [0, 0, 0.2, 0.2];

beforeEach(() => { h.analyses = []; h.persons = []; });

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

  it('unsureFaces vede și fețele numite la import (similarity, fără autoNamed), nu doar pe cele autoNamed', async () => {
    h.analyses = [{ photoId: 'p1', faces: [
      { personId: 'ami', personName: 'Ami', autoNamed: true, similarity: 0.6, box },
      // Potrivită la import/analiză: personId + similarity, fără autoNamed. Înainte
      // de reparare, verificarea „E Ami?” n-o vedea deloc — exact fața riscantă.
      { personId: 'ami', personName: 'Ami', similarity: 0.55, box },
      // Numită de om: nu e de verificat.
      { personId: 'ami', personName: 'Ami', box },
      // Altă persoană: nu apare la Ami.
      { personId: 'bob', personName: 'Bob', similarity: 0.5, box },
    ]}];
    const out = await unsureFaces('ami');
    // Cele mai nesigure întâi: întâi cea de la import (0,55), apoi cea automată (0,6).
    expect(out.map(f => f.faceIndex)).toEqual([1, 0]);
  });

  it('confirmFace șterge autoNamed și similarity: fața devine numită de om', async () => {
    h.analyses = [{ photoId: 'p1', faces: [{ personId: 'ami', personName: 'Ami', similarity: 0.55, box }] }];
    await confirmFace('p1', 0);
    const f = h.analyses[0].faces[0];
    expect(f.autoNamed).toBeUndefined();
    expect(f.similarity).toBeUndefined();
    expect(f.personId).toBe('ami');
    // Și nu mai apare la verificat.
    expect(await unsureFaces('Ami')).toEqual([]);
  });

  it('markNotPerson scrie respingerea pe față, o singură dată, și nu atinge fețele deja numite', async () => {
    h.persons = [{ id: 'ami', name: 'Ami' }];
    h.analyses = [{ photoId: 'p2', faces: [
      { personId: null, personName: null, box },
      { personId: 'ami', personName: 'Ami', box },
    ]}];
    await markNotPerson('p2', 0, 'ami'); // numele se rezolvă fără diacritice de caz
    await markNotPerson('p2', 0, 'Ami'); // a doua apăsare nu dublează
    expect(h.analyses[0].faces[0].notPersonIds).toEqual(['ami']);
    await markNotPerson('p2', 1, 'Ami'); // față deja numită: denumirea e alt flux
    expect(h.analyses[0].faces[1].notPersonIds).toBeUndefined();
    await markNotPerson('p2', 0, 'Necunoscut'); // persoană inexistentă: nimic
    expect(h.analyses[0].faces[0].notPersonIds).toEqual(['ami']);
  });

  it('„Nu e Ami”: pleacă și fețele puse de aplicație care seamănă cu cele respinse', () => {
    const ami = [[1, 0, 0], [0.97, 0.1, 0]];
    const alta = [[0, 1, 0]];
    // candidații: încă o „altă fetiță”, o Ami adevărată, una nehotărâtă
    expect(alsoRejected(alta, ami, [[0.05, 0.98, 0], [0.99, 0.05, 0], [0.7, 0.7, 0]])).toEqual([0]);
    expect(alsoRejected([], ami, [[0, 1, 0]])).toEqual([]);
  });
  it('scoreFace sare persoanele respinse de om (notPersonIds)', () => {
    const models = [{ id: 'ami', name: 'Ami', sum: [1, 0], exemplars: [[1, 0]] }] as unknown as Parameters<typeof scoreFace>[1];
    expect(scoreFace({ embedding: [1, 0] }, models)).toHaveLength(1);
    expect(scoreFace({ embedding: [1, 0], notPersonIds: ['ami'] }, models)).toEqual([]);
  });
});
