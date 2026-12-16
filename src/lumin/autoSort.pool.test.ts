import { describe, expect, it } from 'vitest';
import { libraryUnsureIds } from './autoSort';
import type { PhotoView } from '../state/store';

const p = (id: string, o: Partial<PhotoView> = {}) => ({ id, status: 'review', faceCount: 0, sceneTags: [], personNames: [], ...o }) as unknown as PhotoView;

describe('libraryUnsureIds (val 9, Y1-3)', () => {
  it('exclude oamenii, animalele, pozele puse deoparte și cele deja hotărâte', () => {
    const ids = libraryUnsureIds([
      p('simplu'),
      p('fata', { faceCount: 1 }),
      p('caine', { sceneTags: ['dog'] }),
      p('pisica', { petNames: ['Tom'] } as Partial<PhotoView>),
      p('captura', { aside: 'screenshot' } as Partial<PhotoView>),
      p('pastrata', { status: 'selected' }),
    ]);
    expect(ids).toEqual(['simplu']);
  });
});
