import { describe, expect, it, vi } from 'vitest';

vi.mock('./momentAlbums', async orig => {
  const real = await orig<typeof import('./momentAlbums')>();
  return { ...real, buildMomentAlbums: vi.fn(() => []), buildEvents: vi.fn(() => []) };
});

import { buildMomentAlbums } from './momentAlbums';
import { cachedMoments } from './MomentsView';

describe('Momente: calculate o dată pe aceeași listă (Muse val 11, K1-5)', () => {
  it('două vizite cu aceeași listă → un singur calcul; listă nouă → recalcul', () => {
    const photos: never[] = [];
    const key = [photos, 'col', 'arch', undefined, undefined, 'ro'];
    cachedMoments(key, photos, 'ro');
    cachedMoments([...key], photos, 'ro');
    expect(buildMomentAlbums).toHaveBeenCalledTimes(1);
    const next: never[] = [];
    cachedMoments([next, 'col', 'arch', undefined, undefined, 'ro'], next, 'ro');
    expect(buildMomentAlbums).toHaveBeenCalledTimes(2);
  });
});
