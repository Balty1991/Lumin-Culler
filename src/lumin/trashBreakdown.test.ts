import { describe, it, expect } from 'vitest';
import { inAlbumIds, trashBreakdown, trashKind, type TrashPhoto } from './trashBreakdown';

const base: TrashPhoto = { id: 'x', aiScore: 30, sharpness: 80, exposure: 50, faceCount: 0, allEyesOpen: true, bestSmile: 0 };
const ph = (o: Partial<TrashPhoto>): TrashPhoto => ({ ...base, ...o });

describe('de ce pleacă fiecare poză', () => {
  it('ce a scos omul rămâne „alegerea ta”, oricât de mișcată ar fi', () => {
    expect(trashKind(ph({ aiDecided: false, sharpness: 5 }))).toBe('yours');
  });
  it('mișcată, ochi închiși, lumină, dublură, captură', () => {
    expect(trashKind(ph({ sharpness: 5 }))).toBe('blurry');
    expect(trashKind(ph({ faceCount: 1, allEyesOpen: false }))).toBe('eyesClosed');
    expect(trashKind(ph({ exposure: 10 }))).toBe('light');
    expect(trashKind(ph({ groupId: 'g' }))).toBe('duplicate');
    expect(trashKind(ph({ aside: 'screenshot' }))).toBe('aside');
    expect(trashKind(ph({}))).toBe('other');
  });
});

describe('rezumatul dinainte de ștergere', () => {
  it('numără pe motive, în ordinea fixă, doar motivele prezente', () => {
    const b = trashBreakdown([ph({ id: 'a', groupId: 'g' }), ph({ id: 'b', sharpness: 5 }), ph({ id: 'c', groupId: 'g' })]);
    expect(b.groups).toEqual([{ kind: 'blurry', count: 1 }, { kind: 'duplicate', count: 2 }]);
  });
  it('arată întâi pozele cu oameni, apoi cele mai reușite', () => {
    const b = trashBreakdown([
      ph({ id: 'bun', aiScore: 60 }),
      ph({ id: 'slab', aiScore: 10 }),
      ph({ id: 'mama', aiScore: 20, personNames: ['Mama'] }),
      ph({ id: 'fata', aiScore: 15, faceCount: 2 })
    ], 3);
    expect(b.withPeople).toBe(2);
    expect(b.sample).toEqual(['mama', 'fata', 'bun']);
  });
  it('fără poze, nimic', () => {
    expect(trashBreakdown([])).toEqual({ groups: [], withPeople: 0, sample: [] });
  });
});

describe('pozele din albume (val 9, Y3-7)', () => {
  it('inAlbumIds unește colecțiile normale, sare dosarul privat și nu dublează', () => {
    const set = inAlbumIds([
      { memberIds: ['a', 'b'] }, { isPrivate: true, memberIds: ['c'] }, { memberIds: ['b', 'd'] }
    ]);
    expect([...set].sort()).toEqual(['a', 'b', 'd']);
  });
});
