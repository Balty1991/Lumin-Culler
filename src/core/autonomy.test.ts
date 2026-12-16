// Teste pentru motorul autonomiei (core/autonomy.ts, F2.3) — pe Dexie real
// (fake-indexeddb), ca backupService.test.ts: liniile roșii și frâna de
// acord sunt reguli de siguranță, nu detalii de implementare, deci se
// testează cap-coadă, prin contractul public (isAutonomyOn / setAutonomy /
// applyAutonomousDecisions), nu prin funcții interne.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./nativeMediaLibrary', () => ({
  favoriteNativePhotosChecked: vi.fn(async (_uris: string[]) => [] as string[] | null)
}));

import { db, type AnalysisRecord, type CollectionRecord, type FaceInsight, type PhotoRecord } from './db';
import {
  emptyShadowState, proposalKey, writeShadowState,
  type ShadowCategory, type ShadowProposal, type ShadowState, type ShadowStats
} from './shadowMode';
import { favoriteNativePhotosChecked } from './nativeMediaLibrary';
import {
  applyAutonomousDecisions, isAutonomyOn, setAutonomy,
  type AutoJournalEntry
} from './autonomy';

const DAY = 86_400_000;
const favMock = vi.mocked(favoriteNativePhotosChecked);

function makePhoto(overrides: Partial<PhotoRecord> & { id: string }): PhotoRecord {
  return {
    fileName: 'IMG_0001.jpg', capturedAt: 1000, importedAt: 1000,
    width: 100, height: 100, dHash: '0', status: 'pending',
    ...overrides
  };
}

function makeFace(overrides: Partial<FaceInsight> = {}): FaceInsight {
  return {
    box: [0, 0, 10, 10], faceScore: 0.9, smile: 0.5,
    eyesOpen: { left: 1, right: 1 }, isBlinking: false,
    personId: null, personName: null, similarity: 0,
    ...overrides
  };
}

function makeAnalysis(photoId: string, faces: FaceInsight[]): AnalysisRecord {
  return {
    photoId, faces, faceCount: faces.length, knownFaceCount: 0, strangerCount: 0,
    bestSmile: 0, allEyesOpen: true, sharpness: 1, exposure: 1,
    sceneType: 'portrait', aiScore: 50, analyzedAt: 1000
  };
}

/** Statistici de umbră care trec pragul „ready": 20 de zile, 60 de decizii, acord 100%. */
function readyStats(): ShadowStats {
  return { agreed: 60, disagreed: 0, recent: Array(60).fill(true), firstVerdictAt: Date.now() - 20 * DAY };
}

function seedShadow(partial: Partial<ShadowState>): void {
  writeShadowState({ ...emptyShadowState(), ...partial });
}

function seedReady(category: ShadowCategory, proposals: ShadowProposal[]): void {
  const state = emptyShadowState();
  state.stats[category] = readyStats();
  state.proposals = proposals;
  state.seenKeys = proposals.map(p => p.id);
  writeShadowState(state);
}

function dupProposal(photoIds: string[], keeperId: string): ShadowProposal {
  return {
    id: proposalKey('exactDuplicates', photoIds), category: 'exactDuplicates',
    photoIds, keeperId, wastedBytes: 1234, createdAt: Date.now()
  };
}

async function journalRows(): Promise<AutoJournalEntry[]> {
  return (await db.aiJournal.toArray()) as unknown as AutoJournalEntry[];
}

beforeEach(async () => {
  localStorage.clear();
  favMock.mockReset();
  favMock.mockResolvedValue([]);
  await db.photos.clear();
  await db.analyses.clear();
  await db.collections.clear();
  await db.aiJournal.clear();
});

describe('opt-in', () => {
  it('e oprit implicit pe ambele categorii', () => {
    expect(isAutonomyOn('exactDuplicates')).toBe(false);
    expect(isAutonomyOn('oldScreenshots')).toBe(false);
  });

  it('pornirea e refuzată dacă categoria nu e „ready" în umbră', () => {
    // Fără niciun verdict în umbră, pragul nu e atins: comutatorul nu prinde.
    setAutonomy('exactDuplicates', true);
    expect(isAutonomyOn('exactDuplicates')).toBe(false);
  });

  it('pornirea prinde la „ready" și rămâne salvată; oprirea merge oricând', () => {
    seedReady('exactDuplicates', []);
    setAutonomy('exactDuplicates', true);
    expect(isAutonomyOn('exactDuplicates')).toBe(true);
    setAutonomy('exactDuplicates', false);
    expect(isAutonomyOn('exactDuplicates')).toBe(false);
  });
});

describe('applyAutonomousDecisions', () => {
  it('aplică propunerile categoriei pornite: status rejected, aiDecided, jurnal cu autoUndo, propunerea consumată', async () => {
    await db.photos.bulkPut([
      makePhoto({ id: 'keep', status: 'selected' }),
      makePhoto({ id: 'dup1' }),
      makePhoto({ id: 'dup2' })
    ]);
    seedReady('exactDuplicates', [dupProposal(['dup1', 'dup2'], 'keep')]);
    setAutonomy('exactDuplicates', true);

    const { applied } = await applyAutonomousDecisions();
    expect(applied).toBe(2);

    const dup1 = await db.photos.get('dup1');
    expect(dup1?.status).toBe('rejected');
    expect(dup1?.aiDecided).toBe(true);
    // Copia care rămâne nu e atinsă niciodată.
    expect((await db.photos.get('keep'))?.status).toBe('selected');

    // Propunerea a ieșit din coada umbrei.
    const { readShadowState } = await import('./shadowMode');
    expect(readShadowState().proposals).toHaveLength(0);

    // Jurnalul: un rând 'auto' cu autoUndo = pozele + statusul lor anterior.
    const rows = await journalRows();
    const auto = rows.filter(r => r.kind === 'auto');
    expect(auto).toHaveLength(1);
    expect(auto[0].category).toBe('exactDuplicates');
    expect(auto[0].autoUndo).toEqual([
      { id: 'dup1', prev: 'pending' },
      { id: 'dup2', prev: 'pending' }
    ]);
  });

  it('nu atinge nimic dacă autonomia categoriei e oprită', async () => {
    await db.photos.bulkPut([makePhoto({ id: 'dup1' }), makePhoto({ id: 'dup2' })]);
    seedReady('exactDuplicates', [dupProposal(['dup1', 'dup2'], 'keep')]);
    // Fără setAutonomy(true): categoria rămâne oprită.

    const { applied } = await applyAutonomousDecisions();
    expect(applied).toBe(0);
    expect((await db.photos.get('dup1'))?.status).toBe('pending');
    expect(await journalRows()).toHaveLength(0);
  });

  it('linie roșie: poza favorită în galeria telefonului nu se aplică', async () => {
    favMock.mockResolvedValue(['content://media/fav1']);
    await db.photos.bulkPut([
      makePhoto({ id: 'fav', mediaUri: 'content://media/fav1' }),
      makePhoto({ id: 'libera' })
    ]);
    seedReady('exactDuplicates', [dupProposal(['fav', 'libera'], 'keep')]);
    setAutonomy('exactDuplicates', true);

    const { applied } = await applyAutonomousDecisions();
    expect(applied).toBe(1);
    expect((await db.photos.get('fav'))?.status).toBe('pending');
    expect((await db.photos.get('libera'))?.status).toBe('rejected');
  });

  it('linie roșie: dacă favoritele nu se pot verifica, nicio poză din galerie nu se aplică (cădere închisă)', async () => {
    favMock.mockResolvedValue(null);
    await db.photos.bulkPut([
      makePhoto({ id: 'g1', mediaUri: 'content://media/g1' }),
      makePhoto({ id: 'g2', mediaUri: 'content://media/g2' })
    ]);
    seedReady('exactDuplicates', [dupProposal(['g1', 'g2'], 'keep')]);
    setAutonomy('exactDuplicates', true);

    const { applied } = await applyAutonomousDecisions();
    expect(applied).toBe(0);
    expect((await db.photos.get('g1'))?.status).toBe('pending');
    expect((await db.photos.get('g2'))?.status).toBe('pending');
  });

  it('linie roșie: poza dintr-un album al omului nu se aplică', async () => {
    await db.photos.bulkPut([makePhoto({ id: 'inAlbum' }), makePhoto({ id: 'libera' })]);
    const col: CollectionRecord = { id: 'c1', name: 'Familie', createdAt: 1, memberIds: ['inAlbum'] };
    await db.collections.put(col);
    seedReady('exactDuplicates', [dupProposal(['inAlbum', 'libera'], 'keep')]);
    setAutonomy('exactDuplicates', true);

    const { applied } = await applyAutonomousDecisions();
    expect(applied).toBe(1);
    expect((await db.photos.get('inAlbum'))?.status).toBe('pending');
    expect((await db.photos.get('libera'))?.status).toBe('rejected');
  });

  it('linie roșie: singura poză cu o persoană numită nu se aplică; una din două poze cu aceeași persoană, da', async () => {
    await db.photos.bulkPut([
      makePhoto({ id: 'singura' }),
      makePhoto({ id: 'unaDinDoua' }),
      makePhoto({ id: 'aDoua' })
    ]);
    await db.analyses.bulkPut([
      makeAnalysis('singura', [makeFace({ personId: 'pers-solo', personName: 'Solo' })]),
      makeAnalysis('unaDinDoua', [makeFace({ personId: 'pers-duo', personName: 'Duo' })]),
      makeAnalysis('aDoua', [makeFace({ personId: 'pers-duo', personName: 'Duo' })])
    ]);
    seedReady('exactDuplicates', [dupProposal(['singura', 'unaDinDoua'], 'keep')]);
    setAutonomy('exactDuplicates', true);

    const { applied } = await applyAutonomousDecisions();
    expect(applied).toBe(1);
    expect((await db.photos.get('singura'))?.status).toBe('pending');
    expect((await db.photos.get('unaDinDoua'))?.status).toBe('rejected');
  });

  it('linie roșie: „păstrez" pus de om nu se aplică; „selected" pus de motor, da', async () => {
    await db.photos.bulkPut([
      makePhoto({ id: 'aOmului', status: 'selected' }), // aiDecided absent = decizia omului
      makePhoto({ id: 'aMotorului', status: 'selected', aiDecided: true })
    ]);
    seedReady('exactDuplicates', [dupProposal(['aOmului', 'aMotorului'], 'keep')]);
    setAutonomy('exactDuplicates', true);

    const { applied } = await applyAutonomousDecisions();
    expect(applied).toBe(1);
    expect((await db.photos.get('aOmului'))?.status).toBe('selected');
    expect((await db.photos.get('aMotorului'))?.status).toBe('rejected');
  });

  it('propunerea blocată integral rămâne deschisă, pentru om, fără rând de jurnal', async () => {
    await db.photos.bulkPut([makePhoto({ id: 'inAlbum' })]);
    await db.collections.put({ id: 'c1', name: 'Familie', createdAt: 1, memberIds: ['inAlbum'] });
    seedReady('exactDuplicates', [dupProposal(['inAlbum'], 'keep')]);
    setAutonomy('exactDuplicates', true);

    const { applied } = await applyAutonomousDecisions();
    expect(applied).toBe(0);
    const { readShadowState } = await import('./shadowMode');
    expect(readShadowState().proposals).toHaveLength(1);
    expect(await journalRows()).toHaveLength(0);
  });

  it('frâna: acordul sub 90% oprește singură categoria, scrie în jurnal și nu aplică nimic', async () => {
    await db.photos.bulkPut([makePhoto({ id: 'dup1' })]);
    seedReady('exactDuplicates', [dupProposal(['dup1'], 'keep')]);
    setAutonomy('exactDuplicates', true);
    expect(isAutonomyOn('exactDuplicates')).toBe(true);

    // După pornire, verdictele noi trag acordul la 85% (85 din ultimele 100).
    const state = emptyShadowState();
    state.stats.exactDuplicates = {
      agreed: 85, disagreed: 15,
      recent: [...Array(85).fill(true), ...Array(15).fill(false)],
      firstVerdictAt: Date.now() - 20 * DAY
    };
    state.proposals = [dupProposal(['dup1'], 'keep')];
    state.seenKeys = [dupProposal(['dup1'], 'keep').id];
    writeShadowState(state);

    const { applied } = await applyAutonomousDecisions();
    expect(applied).toBe(0);
    expect(isAutonomyOn('exactDuplicates')).toBe(false);
    expect((await db.photos.get('dup1'))?.status).toBe('pending');
    const rows = await journalRows();
    expect(rows.some(r => r.kind === 'autoOff' && r.category === 'exactDuplicates')).toBe(true);
  });
});
