import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { analysisPool } from '../core/workerPool';
import { db, type AnalysisRecord, type PhotoRecord } from '../core/db';
import { toView, useStore } from '../state/store';
import { pendingFaces, resumePendingFaces } from './resumeFaces';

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
});
