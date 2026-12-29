/**
 * state/sortingFlow.test.ts
 * Testele de integrare pentru sortare, pe baza reală (fake-indexeddb): găsite la QA-ul
 * fluxului (docs/CUM_SORTEAZA.md). Fiecare caz e o greșeală reprodusă înainte de reparație.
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
import { contextEngine } from '../core/learning/ContextEngine';
import { setMonthClosed } from '../core/closedMonths';

const HASH = 'f0f0f0f0f0f0f0f0';

function record(id: string, o: Partial<PhotoRecord> = {}): PhotoRecord {
  return {
    id, fileName: `${id}.jpg`, importedAt: 1, capturedAt: Date.UTC(2026, 10, 20, 10, 0, Number(id.replace(/\D/g, '') || 0)),
    capturedAtExact: true, width: 100, height: 80, dHash: HASH, lqip: '', status: 'review', aiDecided: true,
    groupId: '', mediaUri: `content://${id}`, sizeBytes: 1000, ...o
  } as PhotoRecord;
}

function analysis(id: string, o: Partial<AnalysisRecord> = {}): AnalysisRecord {
  return {
    photoId: id, faces: [], faceCount: 0, knownFaceCount: 0, strangerCount: 0, bestSmile: 0, allEyesOpen: true,
    sharpness: 85, exposure: 50, sceneType: 'landscape', aiScore: 80, analyzedAt: 1, sceneTags: ['mountain'], ...o
  } as AnalysisRecord;
}

function view(rec: PhotoRecord, a: AnalysisRecord): PhotoView {
  return { ...rec, ...a, id: rec.id, personNames: a.faces.map(f => f.personName).filter(Boolean) } as unknown as PhotoView;
}

async function seed(rows: [PhotoRecord, AnalysisRecord][]): Promise<void> {
  await db.photos.bulkPut(rows.map(r => r[0]));
  await db.analyses.bulkPut(rows.map(r => r[1]));
  useStore.setState({ photos: rows.map(([r, a]) => view(r, a)), history: [], batchHistory: [], fieldBatchHistory: [], collections: [] });
}

beforeEach(async () => {
  await Promise.all([db.photos.clear(), db.analyses.clear(), db.history.clear()]);
  deleteNativePhotosMock.mockReset();
  vi.spyOn(contextEngine, 'recordCorrection').mockResolvedValue({ topShift: null } as never);
  try { localStorage.clear(); } catch { /* fără stocare */ }
});

describe('severitatea și re-scorarea reiau etichetele cu regulile importului', () => {
  it('nu scot capturile și documentele de la „Deoparte” și păstrează un singur cadru pe serie', async () => {
    await seed([
      [record('s1', { aside: 'screenshot', fileName: 'Screenshot_1.png' }), analysis('s1', { aiScore: 10, sceneTags: [], textCoverage: 0.4 })],
      [record('b1', { groupId: 'g1', status: 'selected' }), analysis('b1', { aiScore: 90 })],
      [record('b2', { groupId: 'g1', status: 'rejected' }), analysis('b2', { aiScore: 88 })],
      [record('b3', { groupId: 'g1', status: 'rejected' }), analysis('b3', { aiScore: 86 })]
    ]);
    await useStore.getState().setCullingStrictness('lax', true);
    const rows = new Map((await db.photos.toArray()).map(r => [r.id, r.status]));
    // Înainte: captura ieșea „Nu păstrez” (deci la ștergere), iar rafala avea iar trei păstrate.
    expect(rows.get('s1')).toBe('review');
    expect([rows.get('b1'), rows.get('b2'), rows.get('b3')].filter(s => s === 'selected')).toHaveLength(1);
  });

  it('nu atinge ce a hotărât omul', async () => {
    await seed([[record('u1', { status: 'rejected', aiDecided: false }), analysis('u1', { aiScore: 99 })]]);
    await useStore.getState().setCullingStrictness('lax', true);
    expect((await db.photos.get('u1'))?.status).toBe('rejected');
  });
});

describe('alegerile omului rămân ale lui', () => {
  it('„Păstrează doar asta” dintr-o serie devine decizia omului, iar anularea pune totul la loc exact', async () => {
    await seed([
      [record('k1', { groupId: 'g', status: 'selected' }), analysis('k1')],
      [record('k2', { groupId: 'g', status: 'rejected' }), analysis('k2')]
    ]);
    await useStore.getState().keepOnlyInGroup('g', 'k2');
    expect((await db.photos.get('k2'))).toMatchObject({ status: 'selected', aiDecided: false });
    expect((await db.photos.get('k1'))).toMatchObject({ status: 'rejected', aiDecided: false });
    await useStore.getState().undo();
    expect((await db.photos.get('k1'))).toMatchObject({ status: 'selected', aiDecided: true });
    expect((await db.photos.get('k2'))).toMatchObject({ status: 'rejected', aiDecided: true });
  });

  it('anularea unei alegeri pune înapoi și cine o pusese (motorul)', async () => {
    await seed([[record('a1', { status: 'review' }), analysis('a1')]]);
    await useStore.getState().setStatus('a1', 'selected');
    expect((await db.photos.get('a1'))?.aiDecided).toBe(false);
    await useStore.getState().undo();
    expect(await db.photos.get('a1')).toMatchObject({ status: 'review', aiDecided: true });
  });

  it('„Înapoi” din sortare desface exact pasul dat, nu ultimul eveniment din istoric', async () => {
    await seed([
      [record('x1', { status: 'review' }), analysis('x1')],
      [record('x2', { status: 'selected' }), analysis('x2')]
    ]);
    await useStore.getState().setStatus('x1', 'rejected');
    // x2 era deja păstrată: alegerea nu lasă nimic în istoric.
    await useStore.getState().setStatus('x2', 'selected');
    await useStore.getState().restoreDecisions([{ id: 'x2', status: 'selected', aiDecided: true }]);
    expect(await db.photos.get('x1')).toMatchObject({ status: 'rejected', aiDecided: false });
    expect(await db.photos.get('x2')).toMatchObject({ status: 'selected', aiDecided: true });
    expect(useStore.getState().history.map(h => h.photoId)).toEqual(['x1']);
  });

  it('„Înapoi” dezvață și alegerea care n-a schimbat statusul („Păstrez” la una deja păstrată de AI)', async () => {
    vi.mocked(contextEngine.recordCorrection).mockRestore();
    await db.corrections.clear();
    await seed([
      [record('y1', { status: 'review' }), analysis('y1')],
      [record('y2', { status: 'selected' }), analysis('y2')]
    ]);
    await useStore.getState().setStatus('y1', 'rejected');
    await useStore.getState().setStatus('y2', 'selected');
    expect(await db.corrections.count()).toBe(2);
    await useStore.getState().restoreDecisions([{ id: 'y2', status: 'selected', aiDecided: true }]);
    expect((await db.corrections.toArray()).map(c => c.photoId)).toEqual(['y1']);
  });
});

describe('ce scoate AI-ul singur', () => {
  it('nu atinge o poză dintr-un album al omului', async () => {
    await seed([[record('a1'), analysis('a1')], [record('a2'), analysis('a2')]]);
    await db.collections.put({ id: 'c', name: 'Bunica', createdAt: 1, memberIds: ['a1'] } as never);
    expect(await useStore.getState().demoteAutoPicks(['a1', 'a2'])).toBe(1);
    expect((await db.photos.bulkGet(['a1', 'a2'])).map(p => p?.status)).toEqual(['review', 'rejected']);
    await db.collections.clear();
  });
});

describe('ștergerea (Curățenie, Deoparte)', () => {
  it('capturile alese pe ecran chiar pleacă; familia numită nu', async () => {
    const named = analysis('f1', { faceCount: 1, faces: [{ personName: 'Ana', personId: 'p', box: [0, 0, 1, 1] } as never] });
    await seed([
      [record('c1', { aside: 'screenshot' }), analysis('c1')],
      [record('c2', { aside: 'screenshot' }), analysis('c2')],
      [record('f1'), named]
    ]);
    // Scris înainte de fereastra Android: aplicația închisă sub ea nu pierde ce a plecat (core/trashIntent.ts).
    let written: string | null = null;
    deleteNativePhotosMock.mockImplementation(async () => { written = localStorage.getItem('cp.trash.pending'); return { cancelled: false, skippedUris: [] }; });
    const r = await useStore.getState().trashPhotos(['c1', 'c2', 'f1']);
    expect(deleteNativePhotosMock).toHaveBeenCalledWith(['content://c1', 'content://c2']);
    expect(written).toContain('content://c1');
    expect(localStorage.getItem('cp.trash.pending')).toBeNull();
    expect(r.deleted).toBe(2);
    // Poza cu Ana n-a plecat și nici nu rămâne la „Nu păstrez”, gata de următoarea ștergere.
    expect(await db.photos.get('f1')).toMatchObject({ status: 'review', aiDecided: true });
  });

  it('fereastra Android închisă: pozele se întorc exact unde erau', async () => {
    await seed([
      [record('w1', { status: 'review' }), analysis('w1')],
      [record('w2', { status: 'review', aiDecided: false }), analysis('w2')]
    ]);
    deleteNativePhotosMock.mockResolvedValue({ cancelled: true, skippedUris: [] });
    const r = await useStore.getState().trashPhotos(['w1', 'w2']);
    expect(r.cancelled).toBe(true);
    expect(await db.photos.get('w1')).toMatchObject({ status: 'review', aiDecided: true });
    expect(await db.photos.get('w2')).toMatchObject({ status: 'review', aiDecided: false });
    expect(useStore.getState().photos.every(p => p.status === 'review')).toBe(true);
  });
});

describe('momentele și seriile după import (applyMoments)', () => {
  it('cadrul cu mai mulți oameni e cel păstrat, nu cel cu nota puțin mai mare', async () => {
    await seed([
      [record('m1', { groupId: 'g', status: 'selected' }), analysis('m1', { faceCount: 1, aiScore: 95 })],
      [record('m2', { groupId: 'g', status: 'selected' }), analysis('m2', { faceCount: 2, aiScore: 90 })]
    ]);
    await useStore.getState().applyMoments();
    expect((await db.photos.get('m2'))?.status).toBe('selected');
    expect((await db.photos.get('m1'))?.status).not.toBe('selected');
  });

  it('dublura adevărată (aceiași oameni, amprentă aproape identică) e scoasă', async () => {
    await seed([
      [record('d1', { groupId: 'g', status: 'selected' }), analysis('d1', { faceCount: 1, aiScore: 95 })],
      [record('d2', { groupId: 'g', status: 'selected' }), analysis('d2', { faceCount: 1, aiScore: 90 })]
    ]);
    await useStore.getState().applyMoments();
    expect((await db.photos.get('d2'))?.status).toBe('rejected');
  });

  const at = (n: number) => Date.UTC(2026, 10, 20, 12, 0, n * 40);
  const axis = (k: number, cos = 1) => Object.assign(new Array<number>(512).fill(0), { 0: cos, [k]: Math.sqrt(1 - cos * cos) });
  const FAR = '0f0f0f0f0f0f0f0f';

  it('trei subiecte în trei minute: rămân toate; al doilea cadru slab al aceluiași munte iese', async () => {
    await seed([
      [record('o1', { status: 'selected', capturedAt: at(0) }), analysis('o1', { aiScore: 92, clipEmbedding: axis(1) })],
      [record('o2', { status: 'selected', capturedAt: at(1), dHash: FAR }), analysis('o2', { aiScore: 80, sceneTags: ['food'], clipEmbedding: axis(2, .6) })],
      [record('o3', { status: 'selected', capturedAt: at(2), dHash: FAR }), analysis('o3', { aiScore: 75, sceneTags: ['building'], clipEmbedding: axis(3, .6) })],
      [record('o4', { status: 'review', capturedAt: at(3), dHash: FAR }), analysis('o4', { aiScore: 45, clipEmbedding: axis(4, .9) })]
    ]);
    await useStore.getState().applyMoments();
    const now = await db.photos.bulkGet(['o1', 'o2', 'o3', 'o4']);
    expect(now.map(p => p?.status)).toEqual(['selected', 'selected', 'selected', 'rejected']);
  });

  const valley = (from: number, n: number, o: Partial<PhotoRecord> = {}) => Array.from({ length: n }, (_, i): [PhotoRecord, AnalysisRecord] =>
    [record(`p${from + i}`, { status: 'selected', capturedAt: at(from + i), ...o }), analysis(`p${from + i}`, { aiScore: 90 - i, clipEmbedding: axis(1) })]);
  const statuses = async () => (await db.photos.toArray()).map(p => p.status);

  it('o lună închisă de om („Păstrează și restul”) nu pierde poze la următorul import', async () => {
    await seed(valley(0, 5));
    setMonthClosed(at(0), true);
    await useStore.getState().applyMoments();
    expect(await statuses()).toEqual(Array(5).fill('selected'));
  });

  it('actualizarea de la 4.0.3: obiceiul învățat acum nu scoate din momentele vechi; din cele noi, da', async () => {
    // Zece munți diferiți ca unghi, câte 5 în fiecare moment; omul a păstrat mereu unul din cinci.
    const chosen = Array.from({ length: 5 }, (_, m) => Array.from({ length: 5 }, (_, i): [PhotoRecord, AnalysisRecord] =>
      [record(`u${m}${i}`, { status: i ? 'rejected' : 'selected', aiDecided: false, capturedAt: at(0) - (m + 1) * 3_600_000 + i * 20_000 }), analysis(`u${m}${i}`)])).flat();
    const other = (id: string, i: number, importedAt: number, hour: number): [PhotoRecord, AnalysisRecord] =>
      [record(`${id}${i}`, { status: i < 2 ? 'selected' : 'rejected', importedAt, capturedAt: at(0) + hour * 3_600_000 + i * 20_000, dHash: i ? FAR : HASH }), analysis(`${id}${i}`, { aiScore: 90 - i, clipEmbedding: axis(i + 1, i ? .9 : 1) })];
    localStorage.setItem('cp.v41.from', '1000');
    await seed([...chosen, ...[0, 1, 2, 3, 4].flatMap(i => [other('vechi', i, 1, 2), other('nou', i, 2000, 5)])]);
    await useStore.getState().applyMoments();
    const s = Object.fromEntries((await db.photos.toArray()).map(p => [p.id, p.status]));
    expect([s.vechi0, s.vechi1, s.nou0, s.nou1]).toEqual(['selected', 'selected', 'selected', 'rejected']);
  });

  it('ce hotărăște omul cât se compară pozele rămâne hotărârea lui', async () => {
    await seed([0, 1, 2].map(i => [record(`h${i}`, { status: 'selected', capturedAt: at(i) }), analysis(`h${i}`, { aiScore: 90 - i, clipEmbedding: axis(1) })]));
    const read = vi.spyOn(db.clipEmbeddings, 'bulkGet').mockImplementationOnce((async () => {
      useStore.setState(s => ({ photos: s.photos.map(p => (p.id === 'h2' ? { ...p, aiDecided: false } : p)) }));
      await db.photos.update('h2', { aiDecided: false });
      return [];
    }) as never);
    await useStore.getState().applyMoments();
    read.mockRestore();
    expect((await db.photos.bulkGet(['h0', 'h1', 'h2'])).map(p => p?.status)).toEqual(['selected', 'rejected', 'selected']);
  });
});
