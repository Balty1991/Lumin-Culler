/**
 * state/photoLifecycle.flows.test.ts (val 4, agent G3)
 * Lanțul complet al unei poze, cap-coadă, pe baza reală (fake-indexeddb):
 * verdictul de la import → sortarea de către om → coș.
 *
 * Ce era acoperit separat și NU se dublează aici:
 *  - decidePhotoStatus ca funcție pură (core/importPipeline.test.ts);
 *  - contabilitatea buclei importFiles, cu baza mock-uită (core/importFiles.test.ts);
 *  - sortarea/ștergerea pe cazuri izolate (state/sortingFlow.test.ts).
 *
 * Ce lipsea și verifică fișierul ăsta: că verdictele REALE ale motorului de
 * import, puse pe înregistrări așa cum le lasă importul (aiDecided: true),
 * trec prin sortare și ajung în starea finală corectă — poza respinsă chiar
 * DISPARE din tabelele bibliotecii și ajunge în „Șterse recent" (db.trashed,
 * coșul din aplicație, restaurabil 30 de zile), iar poza păstrată de motor
 * NU poate fi luată de trashPhotos nici dacă id-ul ei e în listă.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const deleteNativePhotosMock = vi.fn<(uris: string[]) => Promise<{ cancelled: boolean; skippedUris: string[]; favorites?: string[] }>>();
vi.mock('../core/nativeMediaLibrary', async importOriginal => {
  const actual = await importOriginal<typeof import('../core/nativeMediaLibrary')>();
  return { ...actual, isNativeMediaLibraryAvailable: () => true, deleteNativePhotos: (uris: string[]) => deleteNativePhotosMock(uris) };
});

import { useStore, type PhotoView } from './store';
import { db, type AnalysisRecord, type PhotoRecord } from '../core/db';
import { decidePhotoStatus } from '../core/photoVerdict';
import { contextEngine } from '../core/learning/ContextEngine';

function analysis(id: string, o: Partial<AnalysisRecord> = {}): AnalysisRecord {
  return {
    photoId: id, faces: [], faceCount: 0, knownFaceCount: 0, strangerCount: 0,
    bestSmile: 0, allEyesOpen: true, sharpness: 85, exposure: 50,
    sceneType: 'landscape', aiScore: 50, analyzedAt: 1, sceneTags: ['mountain'], ...o
  } as AnalysisRecord;
}

/** Înregistrarea de import, exact cum o lasă processOne: statusul vine din
 *  decidePhotoStatus pe scorul analizei și e decizia MOTORULUI (aiDecided). */
function importedRecord(id: string, a: AnalysisRecord): PhotoRecord {
  return {
    id, fileName: `${id}.jpg`, importedAt: 1, capturedAt: 1_700_000_000_000,
    width: 100, height: 80, dHash: 'f0f0', status: decidePhotoStatus(a.aiScore, a),
    aiDecided: true, groupId: '', mediaUri: `content://${id}`, sizeBytes: 1000
  } as PhotoRecord;
}

function view(rec: PhotoRecord, a: AnalysisRecord): PhotoView {
  return { ...rec, ...a, id: rec.id, personNames: [] } as unknown as PhotoView;
}

beforeEach(async () => {
  await Promise.all([
    db.photos.clear(), db.analyses.clear(), db.history.clear(),
    db.thumbnails.clear(), db.trashed.clear(), db.collections.clear()
  ]);
  deleteNativePhotosMock.mockReset();
  vi.spyOn(contextEngine, 'recordCorrection').mockResolvedValue({ topShift: null } as never);
  try { localStorage.clear(); } catch { /* fără stocare */ }
  useStore.setState({ photos: [], collections: [], history: [], batchHistory: [], fieldBatchHistory: [] });
});

describe('lanțul import → sortare → coș', () => {
  it('o poză parcurge tot lanțul și ajunge în starea finală corectă', async () => {
    // ── Import + analiză: trei poze, trei verdicte ale motorului ──────────
    const goodA = analysis('good', { faceCount: 1, knownFaceCount: 1, aiScore: 92, sceneType: 'portrait', sceneTags: ['child'] });
    const midA = analysis('mid', { faceCount: 1, aiScore: 50, sceneType: 'portrait', sceneTags: ['person'] });
    const badA = analysis('bad', { faceCount: 0, aiScore: 8, sceneTags: [] });
    const records = [importedRecord('good', goodA), importedRecord('mid', midA), importedRecord('bad', badA)];

    // Verdictele reale, nu unele presupuse: portretul bun e păstrat de motor,
    // cel mediu rămâne de decis, poza fără subiect cu scor mic e respinsă.
    expect(records.map(r => r.status)).toEqual(['selected', 'review', 'rejected']);

    await db.photos.bulkPut(records);
    await db.analyses.bulkPut([goodA, midA, badA]);
    useStore.setState({ photos: [view(records[0], goodA), view(records[1], midA), view(records[2], badA)] });

    // Starea de după import, în baza reală: statusurile motorului, aiDecided.
    expect(await db.photos.get('good')).toMatchObject({ status: 'selected', aiDecided: true });
    expect(await db.photos.get('mid')).toMatchObject({ status: 'review', aiDecided: true });
    expect(await db.photos.get('bad')).toMatchObject({ status: 'rejected', aiDecided: true });

    // ── Sortarea: omul respinge poza rămasă „de decis" ────────────────────
    await useStore.getState().setStatus('mid', 'rejected');
    expect(await db.photos.get('mid')).toMatchObject({ status: 'rejected', aiDecided: false });
    expect(useStore.getState().photos.find(p => p.id === 'mid')?.status).toBe('rejected');

    // ── Coșul: pleacă respinsele; păstrata nu pleacă nici chemată nominal ─
    deleteNativePhotosMock.mockResolvedValue({ cancelled: false, skippedUris: [] });
    const r = await useStore.getState().trashPhotos(['good', 'mid', 'bad']);

    expect(r).toEqual({ deleted: 2, cancelled: false });
    const calledUris = deleteNativePhotosMock.mock.calls.flatMap(c => c[0]);
    expect([...calledUris].sort()).toEqual(['content://bad', 'content://mid']);

    // Starea finală în baza reală: respinsele au dispărut din bibliotecă…
    expect(await db.photos.get('mid')).toBeUndefined();
    expect(await db.photos.get('bad')).toBeUndefined();
    expect(await db.analyses.get('mid')).toBeUndefined();
    expect(await db.analyses.get('bad')).toBeUndefined();
    // …și sunt în coșul aplicației („Șterse recent"), cu miniatură de recuperare.
    const trashed = await db.trashed.toArray();
    expect(trashed.map(t => t.uri).sort()).toEqual(['content://bad', 'content://mid']);
    // Păstrata e neatinsă, în bază și pe ecran.
    expect(await db.photos.get('good')).toMatchObject({ status: 'selected' });
    expect(useStore.getState().photos.map(p => p.id)).toEqual(['good']);
  });

  it('dacă mutarea în coș aruncă, pozele revin la statusul de dinainte (R8-1)', async () => {
    const midA = analysis('mid', { faceCount: 1, aiScore: 50, sceneType: 'portrait', sceneTags: ['person'] });
    const rec = importedRecord('mid', midA);
    expect(rec.status).toBe('review');
    await db.photos.bulkPut([rec]);
    await db.analyses.bulkPut([midA]);
    const original = useStore.getState().deleteRejectedPhotos;
    useStore.setState({
      photos: [view(rec, midA)],
      deleteRejectedPhotos: async () => { throw new Error('plugin căzut'); }
    } as never);
    try {
      const r = await useStore.getState().trashPhotos(['mid']);
      expect(r).toEqual({ deleted: 0, cancelled: true });
      expect(await db.photos.get('mid')).toMatchObject({ status: 'review' });
      expect(useStore.getState().photos.find(p => p.id === 'mid')?.status).toBe('review');
      expect(useStore.getState().notice).toBeTruthy();
    } finally {
      useStore.setState({ deleteRejectedPhotos: original } as never);
    }
  });

  it('pâlnia: decizia omului aprinde first_sort, ștergerea aprinde first_cleanup (S10-2, S10-4)', async () => {
    const midA = analysis('mid', { faceCount: 1, aiScore: 50, sceneType: 'portrait', sceneTags: ['person'] });
    const rec = importedRecord('mid', midA);
    await db.photos.bulkPut([rec]);
    await db.analyses.bulkPut([midA]);
    useStore.setState({ photos: [view(rec, midA)] });
    const { readFunnel } = await import('../lumin/paywallMoment');
    expect(readFunnel()).toEqual([]);
    await useStore.getState().setStatus('mid', 'rejected');
    expect(readFunnel().some(w => w.first_sort === 1)).toBe(true);
    deleteNativePhotosMock.mockResolvedValue({ cancelled: false, skippedUris: [] });
    const r = await useStore.getState().deleteRejectedPhotos(['mid'], { anyStatus: true });
    expect(r.deleted).toBe(1);
    expect(readFunnel().some(w => w.first_cleanup === 1)).toBe(true);
  });

  it('oferta de după curățenie se deschide pe orice drum, o singură dată (Muse val 3, T2-4)', async () => {
    const a1 = analysis('x1', { aiScore: 8 }); const a2 = analysis('x2', { aiScore: 8 });
    const r1 = { ...importedRecord('x1', a1), status: 'rejected', sizeBytes: 3_000_000 } as PhotoRecord;
    const r2 = { ...importedRecord('x2', a2), status: 'rejected', sizeBytes: 2_000_000 } as PhotoRecord;
    await db.photos.bulkPut([r1, r2]); await db.analyses.bulkPut([a1, a2]);
    useStore.setState({ photos: [view(r1, a1), view(r2, a2)], premiumLocked: true, premiumOpen: false });
    const { resetPaywallSession } = await import('../lumin/paywallMoment');
    resetPaywallSession();
    deleteNativePhotosMock.mockResolvedValue({ cancelled: false, skippedUris: [] });
    const r = await useStore.getState().deleteRejectedPhotos(['x1', 'x2']);
    expect(r.deleted).toBe(2);
    await new Promise(res => setTimeout(res, 1400));
    expect(useStore.getState().premiumOpen).toBe(true);
    expect(useStore.getState().premiumReason).toBe('cleanup');
    useStore.setState({ premiumOpen: false, premiumLocked: false });
  });
});
