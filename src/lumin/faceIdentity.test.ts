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
import { alsoRejected, clusterFaces, confirmFace, cosine, markNotHuman, markNotPerson, moreOf, outlierFaces, personModels, scoreFace, unsureFaces } from './faceIdentity';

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
    const ada = [[1, 0.1, 0], [0.95, 0.15, 0], [1, 0.05, 0.05], [0.9, 0.2, 0]];
    expect(outlierFaces([...ada, [0, 0, 1]])).toEqual([4]);
    expect(outlierFaces(ada)).toEqual([]);
    // Sub 4 fețe nu se poate spune cine e „în plus”.
    expect(outlierFaces([[1, 0], [0, 1], [1, 0]])).toEqual([]);
    // Jumătate amestecate: nu se atinge nimic.
    expect(outlierFaces([[1, 0], [1, 0], [0, 1], [0, 1]])).toEqual([]);
  });

  it('unsureFaces vede și fețele numite la import (similarity, fără autoNamed), nu doar pe cele autoNamed', async () => {
    h.analyses = [{ photoId: 'p1', faces: [
      { personId: 'ada', personName: 'Ada', autoNamed: true, similarity: 0.6, box },
      // Potrivită la import/analiză: personId + similarity, fără autoNamed. Înainte
      // de reparare, verificarea „E Ada?” n-o vedea deloc — exact fața riscantă.
      { personId: 'ada', personName: 'Ada', similarity: 0.55, box },
      // Numită de om: nu e de verificat.
      { personId: 'ada', personName: 'Ada', box },
      // Altă persoană: nu apare la Ada.
      { personId: 'bob', personName: 'Bob', similarity: 0.5, box },
    ]}];
    const out = await unsureFaces('ada');
    // Cele mai nesigure întâi: întâi cea de la import (0,55), apoi cea automată (0,6).
    expect(out.map(f => f.faceIndex)).toEqual([1, 0]);
  });

  it('confirmFace șterge autoNamed și similarity: fața devine numită de om', async () => {
    h.analyses = [{ photoId: 'p1', faces: [{ personId: 'ada', personName: 'Ada', similarity: 0.55, box }] }];
    await confirmFace('p1', 0);
    const f = h.analyses[0].faces[0];
    expect(f.autoNamed).toBeUndefined();
    expect(f.similarity).toBeUndefined();
    expect(f.personId).toBe('ada');
    // Și nu mai apare la verificat.
    expect(await unsureFaces('Ada')).toEqual([]);
  });

  it('markNotPerson scrie respingerea pe față, o singură dată, și nu atinge fețele deja numite', async () => {
    h.persons = [{ id: 'ada', name: 'Ada' }];
    h.analyses = [{ photoId: 'p2', faces: [
      { personId: null, personName: null, box },
      { personId: 'ada', personName: 'Ada', box },
    ]}];
    await markNotPerson('p2', 0, 'ada'); // numele se rezolvă fără diacritice de caz
    await markNotPerson('p2', 0, 'Ada'); // a doua apăsare nu dublează
    expect(h.analyses[0].faces[0].notPersonIds).toEqual(['ada']);
    await markNotPerson('p2', 1, 'Ada'); // față deja numită: denumirea e alt flux
    expect(h.analyses[0].faces[1].notPersonIds).toBeUndefined();
    await markNotPerson('p2', 0, 'Necunoscut'); // persoană inexistentă: nimic
    expect(h.analyses[0].faces[0].notPersonIds).toEqual(['ada']);
  });

  it('„Nu e Ada”: pleacă și fețele puse de aplicație care seamănă cu cele respinse', () => {
    const ada = [[1, 0, 0], [0.97, 0.1, 0]];
    const alta = [[0, 1, 0]];
    // candidații: încă o „altă fetiță”, o Ada adevărată, una nehotărâtă
    expect(alsoRejected(alta, ada, [[0.05, 0.98, 0], [0.99, 0.05, 0], [0.7, 0.7, 0]])).toEqual([0]);
    expect(alsoRejected([], ada, [[0, 1, 0]])).toEqual([]);
  });
  it('scoreFace sare persoanele respinse de om (notPersonIds)', () => {
    const models = personModels(new Map([['ada', [[1, 0]]]]), [{ id: 'ada', name: 'Ada' }]);
    expect(scoreFace({ embedding: [1, 0] }, models)).toHaveLength(1);
    expect(scoreFace({ embedding: [1, 0], notPersonIds: ['ada'] }, models)).toEqual([]);
  });
});

describe('„Mai e Mia aici?”', () => {
  const people = [{ id: 'm', name: 'Mia' }, { id: 'a', name: 'Ana' }];
  const named = (m: number[][], a: number[][] = []) => new Map([['m', m], ...(a.length ? [['a', a] as [string, number[][]]] : [])]);
  const at = (s: number) => [s, 0, Math.sqrt(1 - s * s)];
  const own = (s: number, axis: number) => { const v = [s, 0, 0, 0, 0, 0]; v[axis] = Math.sqrt(1 - s * s); return v; };
  const run = (l: ReturnType<typeof moreOf>) => l.map(x => `${x.face.photoId}${x.sure ? '+' : ''}`).join(' ');
  it('dintr-o singură față: cele sigure bifate, cele posibile nebifate, străinii deloc', () => {
    expect(run(moreOf('m', named([[1, 0, 0, 0, 0, 0]]), [face('jos', own(.1, 1)), face('poate', own(.35, 2)), face('sigur', own(.7, 3)), face('aproape', own(.42, 4))], new Set(), people))).toBe('sigur+ aproape poate');
  });
  it('o față bifată o ajută pe următoarea, dar nu aduce pe cineva străin de fața numită', () => {
    const l = moreOf('m', named([[1, 0, 0]]), [face('una', at(.6)), face('alta', at(.4)), face('departe', at(.05))], new Set(), people);
    expect(run(l)).toBe('una+ alta+');
  });
  it('cine seamănă mai mult cu altcineva nu apare, iar unde omul e deja numit nu se mai întreabă', () => {
    expect(run(moreOf('m', named([[1, 0, 0]], [[0, 1, 0]]), [face('alAnei', [.4, .8, .4]), face('luat', at(.8))], new Set(['m:luat']), people))).toBe('');
  });
  it('într-o poză doar o față vine bifată; „nu e ea” nu se mai propune', () => {
    const two = [{ ...face('p', at(.9)), faceIndex: 0 }, { ...face('p', at(.8)), faceIndex: 1 }, { ...face('q', at(.9)), notPersonIds: ['m'] }];
    expect(run(moreOf('m', named([[1, 0, 0]]), two, new Set(), people))).toBe('p+ p');
  });
  it('fără nicio amprentă de reper, nu inventează', () => expect(moreOf('m', new Map(), [face('p', at(.9))], new Set(), people)).toEqual([]));
  it('„nu e om” se scrie pe față, dar nu pe un om numit', async () => {
    h.analyses = [{ photoId: 'p', faces: [{ box, personId: null }, { box, personId: 'm' }] }];
    await markNotHuman([{ photoId: 'p', faceIndex: 0 }, { photoId: 'p', faceIndex: 1 }]);
    expect(h.analyses[0].faces.map(f => !!f.notHuman)).toEqual([true, false]);
  });
});
