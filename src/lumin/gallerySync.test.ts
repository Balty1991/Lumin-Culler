import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const missing = vi.fn();
const inTrash = vi.fn();
vi.mock('../core/nativeMediaLibrary', () => ({ missingNativePhotos: (u: string[], onMoved: unknown) => missing(u, onMoved), trashedNativeList: () => inTrash() }));
const setState = vi.fn();
const forget = vi.fn(async (ids: string[]) => ids.length);
vi.mock('../state/store', () => ({
  useStore: { getState: () => ({ photos: Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, mediaUri: 'u' + i, status: 'selected' })), forgetGonePhotos: forget, setNotice: () => {}, locale: 'ro' }), setState: (f: unknown) => setState(f) }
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

describe('cardul SD întors, cu alte numere în galerie', () => {
  it('poza rămâne aceeași, cu alegerea ei; o adresă luată deja de altă poză nu se dă a doua oară', async () => {
    vi.resetModules(); setState.mockClear(); forget.mockClear();
    const { db } = await import('../core/db');
    await db.photos.bulkPut([{ id: 'p1', mediaUri: 'u1', status: 'selected', rating: 5 }, { id: 'p2', mediaUri: 'u2', status: 'rejected' }] as never);
    missing.mockReset().mockImplementation(async (_u: string[], onMoved: (m: unknown[]) => Promise<void>) => { await onMoved([{ from: 'u1', to: 'nou1' }, { from: 'u2', to: 'u3' }]); return []; });
    const { syncGalleryDeletions } = await import('./gallerySync');
    expect(await syncGalleryDeletions()).toBe(0);
    expect(await db.photos.get('p1')).toMatchObject({ mediaUri: 'nou1', status: 'selected', rating: 5 });
    expect(await db.photos.get('p2')).toMatchObject({ mediaUri: 'u2' });
    const change = setState.mock.calls[0][0] as (s: { photos: unknown[] }) => { photos: unknown[] };
    expect(change({ photos: [{ id: 'p1', mediaUri: 'u1' }, { id: 'p2', mediaUri: 'u2' }] }).photos).toEqual([{ id: 'p1', mediaUri: 'nou1' }, { id: 'p2', mediaUri: 'u2' }]);
    expect(forget).not.toHaveBeenCalled();
  });
});

describe('mutarea în coș întreruptă (aplicația închisă cât fereastra Android era deschisă)', () => {
  beforeEach(async () => {
    vi.resetModules();
    forget.mockClear(); missing.mockReset().mockResolvedValue([]); inTrash.mockReset();
    localStorage.clear();
    const { db } = await import('../core/db');
    await db.trashed.clear();
  });
  // Pagina de dinainte a murit: rămâne doar ce era scris.
  const leftBehind = (uris: string[]) => localStorage.setItem('cp.trash.pending', JSON.stringify({ uris, at: 1000 }));

  it('pozele cu Mia și Luca, plecate totuși, apar în „Șterse recent”; cea cu Ana, rămasă în galerie, nu', async () => {
    leftBehind(['u1', 'u2', 'u4']);
    inTrash.mockResolvedValue({ photos: [{ uri: 'u1' }, { uri: 'u2' }, { uri: 'altă-aplicație' }], complete: true });
    const { syncGalleryDeletions } = await import('./gallerySync');
    await syncGalleryDeletions();
    const { db } = await import('../core/db');
    expect((await db.trashed.toArray()).map(r => r.uri).sort()).toEqual(['u1', 'u2']);
    expect(localStorage.getItem('cp.trash.pending')).toBeNull();
  });

  it('coșul necitit acum nu pierde lista: se verifică data viitoare', async () => {
    leftBehind(['u1']);
    inTrash.mockResolvedValue({ photos: [], complete: false });
    const { syncGalleryDeletions } = await import('./gallerySync');
    await syncGalleryDeletions();
    expect(localStorage.getItem('cp.trash.pending')).not.toBeNull();
  });

  it('cât ștergerea e în curs în pagina asta, nu se amestecă', async () => {
    const { markTrashIntent, clearTrashIntent } = await import('../core/trashIntent');
    markTrashIntent(['u1']);
    const { syncGalleryDeletions } = await import('./gallerySync');
    await syncGalleryDeletions();
    expect(inTrash).not.toHaveBeenCalled();
    clearTrashIntent();
    expect(localStorage.getItem('cp.trash.pending')).toBeNull();
  });
});
