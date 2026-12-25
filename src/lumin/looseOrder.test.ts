import { describe, expect, it } from 'vitest';
import { alikeTo, bringNear, orderFaces } from './looseOrder';

const f = (photoId: string, embedding?: number[]) => ({ photoId, faceIndex: 0, embedding });
const ids = (l: { photoId: string }[]) => l.map(x => x.photoId).join('');
const all = [f('a', [1, 0, 0]), f('b', [0, 1, 0]), f('n'), f('c', [0, 0, 1]), f('d', [.1, 1, .1]), f('e', [0, .9, .2])];

describe('„Alte fețe”, după asemănare', () => {
  it('același om stă la un loc, apoi cei singuri, la urmă fețele fără amprentă', () => expect(ids(orderFaces(all))).toBe('bdeacn'));
  it('două fețe din aceeași poză nu sunt puse ca același om', () => expect(ids(orderFaces([f('x', [1, 0]), f('y', [0, 1]), f('x', [1, .1])]))).toBe('xyx'));
  it('la atingere, asemănătoarele vin lângă ea, iar ce e înainte nu se mișcă', () => {
    expect(ids(bringNear(all, all[1]))).toBe('abdenc');
    expect(ids(bringNear(all, null))).toBe(ids(all));
  });
  it('propune doar ce seamănă, fără cele deja alese', () => {
    expect(ids(alikeTo(all, [all[1]]))).toBe('de');
    expect(ids(alikeTo(all, [all[1], all[4]]))).toBe('e');
    expect(alikeTo(all, [all[2]])).toEqual([]);
  });
});
