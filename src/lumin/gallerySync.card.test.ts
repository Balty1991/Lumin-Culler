import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Cardul SD scos și pus la loc, cu magazinul și baza adevărate: ce a hotărât omul rămâne în ambele sensuri. */
type Moved = { from: string; to: string }[];
let answer: { missing: string[]; moved?: Moved } = { missing: [] };
vi.mock('../core/nativeMediaLibrary', async load => ({
  ...(await load<typeof import('../core/nativeMediaLibrary')>()),
  trashedNativeList: async () => ({ photos: [], complete: true }),
  missingNativePhotos: async (_u: string[], onMoved?: (m: Moved) => Promise<void>) => { if (answer.moved) await onMoved?.(answer.moved); return answer.missing; }
}));
const { useStore } = await import('../state/store');
const { db } = await import('../core/db');
const { syncGalleryDeletions } = await import('./gallerySync');

const rows = [
  { id: 'mia', mediaUri: 'content://1', status: 'selected', aiDecided: false, rating: 5, personNames: ['Mia'] },
  { id: 'rex', mediaUri: 'content://2', status: 'rejected', aiDecided: false, rating: 0, personNames: [] },
  ...Array.from({ length: 6 }, (_, i) => ({ id: `t${i}`, mediaUri: `content://9${i}`, status: 'review', rating: 0, personNames: [] }))
].map(p => ({ fileName: `${p.id}.jpg`, importedAt: 1, faceCount: 0, sceneTags: [], aiScore: 50, ...p }));
const mine = async () => ({
  photos: (await db.photos.bulkGet(['mia', 'rex'])).map(p => p && [p.id, p.status, p.aiDecided, p.rating]),
  shown: useStore.getState().photos.filter(p => p.id === 'mia' || p.id === 'rex').map(p => [p.id, p.status, p.aiDecided, p.rating, ...p.personNames]),
  face: (await db.analyses.get('mia'))?.faces[0].personName,
  album: (await db.collections.get('c'))?.memberIds, albumShown: useStore.getState().collections[0]?.memberIds
});
const twice = async () => { await syncGalleryDeletions(); await vi.advanceTimersByTimeAsync(9_000); for (let i = 0; i < 40; i++) await new Promise(r => setImmediate(r)); };

describe('cardul SD scos și pus la loc', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    await db.photos.bulkPut(rows as never);
    await db.analyses.put({ photoId: 'mia', faces: [{ personId: 'm', personName: 'Mia' }], faceCount: 1 } as never);
    const album = { id: 'c', name: 'Mare', createdAt: 1, memberIds: ['mia', 'rex'] };
    await db.collections.put(album as never);
    useStore.setState({ photos: rows, collections: [album], locale: 'ro' } as never);
  });
  afterEach(() => vi.useRealTimers());

  it('scos, apoi întors cu alte numere: alegerea, stelele, albumul și numele rămân', async () => {
    const before = await mine();
    answer = { missing: [] };
    await twice();
    expect(await mine()).toEqual(before);
    answer = { missing: [], moved: [{ from: 'content://1', to: 'content://71' }, { from: 'content://2', to: 'content://72' }] };
    await twice();
    expect(await mine()).toEqual(before);
    expect((await db.photos.get('mia'))?.mediaUri).toBe('content://71');
    expect(useStore.getState().photos.find(p => p.id === 'rex')?.mediaUri).toBe('content://72');
  });

  it('ștearsă definitiv: pleacă din listă, din bază și din album', async () => {
    answer = { missing: ['content://2'] };
    await twice();
    expect(useStore.getState().photos.some(p => p.id === 'rex')).toBe(false);
    expect(await db.photos.get('rex')).toBeUndefined();
    expect((await mine()).album).toEqual(['mia']);
    expect(useStore.getState().photos).toHaveLength(7);
  });
});
