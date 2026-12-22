import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const missing = vi.fn();
vi.mock('../core/nativeMediaLibrary', () => ({ missingNativePhotos: (u: string[]) => missing(u) }));
const forget = vi.fn(async (ids: string[]) => ids.length);
vi.mock('../state/store', () => ({
  useStore: { getState: () => ({ photos: Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, mediaUri: 'u' + i })), forgetGonePhotos: forget, setNotice: () => {}, locale: 'ro' }) }
}));
vi.mock('../i18n', () => ({ t: () => '' }));

describe('poze dispărute din galerie: confirmate de două ori', () => {
  beforeEach(() => { vi.useFakeTimers(); forget.mockClear(); missing.mockReset(); });
  afterEach(() => vi.useRealTimers());

  it('o listare trecător incompletă nu scoate nimic', async () => {
    const { syncGalleryDeletions } = await import('./gallerySync');
    missing.mockResolvedValueOnce(['u0', 'u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7']).mockResolvedValue([]);
    expect(await syncGalleryDeletions()).toBe(0);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(forget).not.toHaveBeenCalled();
  });

  it('o ștergere reală e uitată la a doua verificare', async () => {
    const { syncGalleryDeletions } = await import('./gallerySync');
    missing.mockResolvedValue(['u3']);
    expect(await syncGalleryDeletions()).toBe(0);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(forget).toHaveBeenCalledWith(['p3']);
  });

  it('după o ștergere eșuată (ids date) nu mai așteaptă', async () => {
    const { syncGalleryDeletions } = await import('./gallerySync');
    missing.mockResolvedValue(['u5']);
    expect(await syncGalleryDeletions(['p5'])).toBe(1);
  });
});
