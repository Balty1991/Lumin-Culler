import { describe, expect, it } from 'vitest';
import type { PhotoView } from '../state/store';
import { pickBackdrop } from './CleanPath';

const p = (id: string, o: Partial<PhotoView> = {}) => ({ id, fileName: `${id}.jpg`, aiScore: 50, faceCount: 0, exposure: 50, sharpness: 80, ...o }) as PhotoView;
describe('pozele de sus din Curățenie', () => {
  it('cadrul negru și captura nu apar; poza cu oameni e cea mare', () => {
    const got = pickBackdrop([[p('negru', { exposure: 2, aiScore: 90 }), p('masa')], [p('Screenshot_1'), p('mia', { faceCount: 1 })]]);
    expect(got.map(x => x.id)).toEqual(['mia', 'masa']);
  });
  it('o singură poză din fiecare serie; nimic bun, nimic arătat', () => {
    expect(pickBackdrop([[p('a', { groupId: 'g' }), p('b', { groupId: 'g' })]])).toHaveLength(1);
    expect(pickBackdrop([[p('negru', { exposure: 0 })]])).toEqual([]);
  });
});
