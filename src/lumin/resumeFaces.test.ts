import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { analysisPool } from '../core/workerPool';
import { db, type AnalysisRecord, type PhotoRecord } from '../core/db';
import { toView, useStore } from '../state/store';
import { MEASURE_VERSION } from '../core/lightAnalysis';
import { pendingFaces, rereadOldPhotos, resumePendingFaces } from './resumeFaces';

const photo = (id: string) => ({ id, fileName: id, importedAt: 1, capturedAt: 1, width: 100, height: 100, status: 'review', aiDecided: true, mediaUri: `content://${id}`, groupId: '' }) as unknown as PhotoRecord;
const read = (id: string, over: Partial<AnalysisRecord> = {}) => ({ photoId: id, faces: [], faceCount: 2, sharpness: 80, exposure: 50, aiScore: 60, analyzedAt: 1, sceneTags: [], facesPending: false, ...over }) as unknown as AnalysisRecord;

describe('ce a amânat prima privire', () => {
  beforeEach(async () => { await Promise.all([db.photos.clear(), db.analyses.clear()]); });

  it('fețele mici se caută după citire, cu marcajul din bază, nu dintr-o listă pierdută', async () => {
    const rows = [read('brad', { tilesPending: true }), read('portret', { posePending: true }), read('gata')];
    await db.photos.bulkPut(rows.map(r => photo(r.photoId))); await db.analyses.bulkPut(rows);
    const views = rows.map(r => toView(photo(r.photoId), r));
    useStore.setState({ photos: views, progress: null });
    expect(pendingFaces(views)).toEqual(['brad', 'portret']);

    vi.spyOn(analysisPool, 'analyzesFromUri').mockReturnValue(true);
    const analyze = vi.spyOn(analysisPool, 'analyze').mockImplementation(async id => read(id, { faceCount: 4 }));
    const body = vi.spyOn(analysisPool, 'measureBody').mockResolvedValue({ bodyCroppedAtEdge: false, bodyWhole: true });
    expect(await resumePendingFaces()).toBe(2);
    // Unde lipsește doar postura, se măsoară doar ea.
    expect([analyze.mock.calls.length, body.mock.calls.length, (await db.analyses.get('portret'))?.faceCount]).toEqual([1, 1, 2]);
    // Căutarea întreagă, fără nimic amânat încă o dată.
    expect(analyze.mock.calls.every(c => c[3] === undefined)).toBe(true);
    const brad = await db.analyses.get('brad');
    expect([brad?.faceCount, brad?.tilesPending]).toEqual([4, undefined]);
    expect(pendingFaces(useStore.getState().photos)).toEqual([]);
  });

  it('fețele găsite se pot învăța din mers, nu abia după tot lotul', async () => {
    const rows = Array.from({ length: 11 }, (_, i) => read(`p${i}`, { tilesPending: true }));
    await db.photos.bulkPut(rows.map(r => photo(r.photoId))); await db.analyses.bulkPut(rows);
    useStore.setState({ photos: rows.map(r => toView(photo(r.photoId), r)), progress: null });
    vi.spyOn(analysisPool, 'analyzesFromUri').mockReturnValue(true);
    vi.spyOn(analysisPool, 'analyze').mockImplementation(async id => read(id, { faceCount: 1 }));
    const learn = vi.fn();
    expect(await resumePendingFaces(undefined, learn)).toBe(11);
    expect(learn).toHaveBeenCalledTimes(2);
  });
});

describe('după actualizare, pozele citite cu versiunea veche', () => {
  beforeEach(async () => { vi.restoreAllMocks(); await Promise.all([db.photos.clear(), db.analyses.clear()]); });
  const battery = (charging: boolean, level: number) => Object.defineProperty(navigator, 'getBattery', { configurable: true, value: async () => ({ charging, level }) });
  const seed = async () => {
    const rows = [read('miscata'), read('buna'), read('aOmului'), read('noua', { measured: MEASURE_VERSION }), read('lipsa')];
    const status = (id: string) => ({ ...photo(id), status: 'selected', aiDecided: id !== 'aOmului' }) as unknown as PhotoRecord;
    await db.photos.bulkPut(rows.map(r => status(r.photoId))); await db.analyses.bulkPut(rows);
    useStore.setState({ photos: rows.map(r => toView(status(r.photoId), r)), progress: null });
    vi.spyOn(analysisPool, 'analyzesFromUri').mockReturnValue(true);
    return vi.spyOn(analysisPool, 'analyze').mockImplementation(async id => {
      if (id === 'lipsa') throw new Error('ștearsă');
      return read(id, { measured: MEASURE_VERSION, sceneTags: ['nou'], ...(id === 'buna' ? { sweepEdge: 0.6, frameEdge: 0.6, faceEdge: 0.4 } : { sweepEdge: 0.03, sweepStreak: 0.05, frameEdge: 0.05, faceEdge: 0.05, faceEdgeFine: 0.05, faceStreak: 0.05, motionRatio: 0.05, sharpness: 5 }) });
    });
  };
  it('se recitesc o dată; cea mișcată coboară la „de hotărât”, ce a ales omul rămâne', async () => {
    battery(true, 1);
    const analyze = await seed();
    expect(await rereadOldPhotos()).toBe(3);
    expect(analyze.mock.calls.map(c => c[0]).sort()).toEqual(['aOmului', 'buna', 'lipsa', 'miscata']);
    const st = Object.fromEntries((await db.photos.toArray()).map(p => [p.id, p.status]));
    expect(st).toMatchObject({ buna: 'selected', aOmului: 'selected', miscata: 'review' });
    // Etichetele curățate de CLIP rămân.
    expect((await db.analyses.get('buna'))?.sceneTags).toEqual([]);
    useStore.setState({ photos: (await db.photos.toArray()).map(p => p).map(p => toView(p, read(p.id, { measured: MEASURE_VERSION }))) });
    expect(await rereadOldPhotos()).toBe(0);
  });
  it('sub jumătate de baterie nu pornește', async () => {
    battery(false, 0.4);
    const analyze = await seed();
    expect(await rereadOldPhotos()).toBe(0);
    expect(analyze).not.toHaveBeenCalled();
  });
});
