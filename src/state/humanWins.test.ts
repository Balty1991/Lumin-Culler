/**
 * Omul sortează în timp ce AI-ul își scrie hotărârile (la o galerie mare, secunde întregi după pornire).
 * Ce a ales el între citirea planului și scriere rămâne, pe ecran și în baza de date.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore, type PhotoView } from './store';
import { db, type PhotoRecord } from '../core/db';

const rec = (id: string, status: PhotoRecord['status'], aiDecided = true): PhotoRecord => ({
  id, fileName: `${id}.jpg`, importedAt: 1, capturedAt: 1, width: 10, height: 10, dHash: 'f0', status, aiDecided, groupId: '', sizeBytes: 1
} as PhotoRecord);
const seed = async (recs: PhotoRecord[]) => {
  await db.photos.bulkPut(recs);
  useStore.setState({ collections: [], photos: recs.map(r => ({ ...r, personNames: [], sceneTags: [], faceCount: 0, aiScore: 50 }) as unknown as PhotoView) });
};
const both = async (id: string) => {
  const d = await db.photos.get(id), m = useStore.getState().photos.find(p => p.id === id);
  return [d?.status, d?.aiDecided, m?.status, m?.aiDecided];
};
/** Alegerea omului cade exact după prima citire din bază a operației, înainte ca ea să scrie. */
const decideAfterRead = (id: string, status: PhotoRecord['status']) => {
  const read = db.photos.bulkGet.bind(db.photos);
  const spy = vi.spyOn(db.photos, 'bulkGet').mockImplementationOnce((async (ids: string[]) => {
    const out = await read(ids);
    await useStore.getState().setStatus(id, status);
    return out;
  }) as never);
  return () => spy.mockRestore();
};

beforeEach(async () => { await db.photos.clear(); await db.analyses.clear(); useStore.setState({ photos: [], history: [], batchHistory: [] }); });

describe('alegerea omului câștigă în fața unei scrieri automate începute înainte', () => {
  it.each([
    ['demoteAutoPicks', 'review', 'selected', 'rejected'],
    ['promoteAutoPicks', 'review', 'rejected', 'selected'],
    ['softenAutoKeeps', 'selected', 'rejected', 'review'],
    ['softenAutoRejects', 'rejected', 'selected', 'review']
  ] as const)('%s', async (op, start, chosen, auto) => {
    await seed([rec('mia', start), rec('ana', start)]);
    const done = decideAfterRead('mia', chosen);
    expect(await useStore.getState()[op](['mia', 'ana'])).toBe(1);
    done();
    expect(await both('mia')).toEqual([chosen, false, chosen, false]);
    expect((await both('ana'))[0]).toBe(auto);
    expect((await both('ana'))[2]).toBe(auto);
  });

  it('re-scorarea nu readuce pe ecran starea de dinainte', async () => {
    await seed([rec('mia', 'review')]);
    await db.analyses.put({ photoId: 'mia', faces: [], aiScore: 50 } as never);
    const done = decideAfterRead('mia', 'selected');
    await useStore.getState().rescorePhotos();
    done();
    expect(await both('mia')).toEqual(['selected', false, 'selected', false]);
  });
});
