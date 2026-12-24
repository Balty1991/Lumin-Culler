// Bug real gasit de auditul QA: acest fisier nu avea niciun test dedicat,
// desi detine tocmai logica de potrivire/atomicitate a restaurarii unui
// backup — golul care a lasat cele doua bug-uri de mai jos nedetectate.
// fake-indexeddb polyfilleaza IndexedDB in Node, ca `db` (Dexie) sa
// functioneze real (nu mockat) in acest fisier de test.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, type PhotoRecord } from './db';
import { backupInventory, buildBackup, restoreBackup, type BackupData } from './backupService';
import { readStoredTheme } from '../state/theme';
import { readStoredPalette } from '../state/palette';
import { readCullingStrictness } from '../state/cullingStrictness';

function makePhoto(overrides: Partial<PhotoRecord> & { id: string }): PhotoRecord {
  return {
    fileName: 'IMG_0001.jpg', capturedAt: 1000, importedAt: 1000,
    width: 100, height: 100, dHash: '0', status: 'pending',
    ...overrides
  };
}

function makeBackup(overrides: Partial<BackupData> = {}): BackupData {
  return {
    version: 2, exportedAt: Date.now(),
    persons: [], contextModels: [], photoDecisions: [],
    ...overrides
  };
}

describe('restoreBackup', () => {
  beforeEach(async () => {
    await db.photos.clear();
    await db.persons.clear();
    await db.contextModels.clear();
  });

  afterEach(async () => {
    await db.photos.clear();
    await db.persons.clear();
    await db.contextModels.clear();
  });

  it('restores persons, contextModels and matches a decision by fingerprint', async () => {
    await db.photos.put(makePhoto({ id: 'p1', fileName: 'IMG_0001.jpg', capturedAt: 1000, status: 'pending' }));
    const backup = makeBackup({
      persons: [{ id: 'a1', name: 'Ami', embeddings: [[1, 2, 3]], updatedAt: 1 }],
      contextModels: [{ contextKey: 'portrait:known', weights: {}, bias: 0, featureStats: {}, sampleCount: 5, updatedAt: 1 }],
      photoDecisions: [{ fileName: 'IMG_0001.jpg', capturedAt: 1000, status: 'selected', rating: 4 }]
    });

    const result = await restoreBackup(backup);

    expect(result).toEqual({
      personsRestored: 1, modelsRestored: 1, decisionsMatched: 1, decisionsTotal: 1, settingsRestored: false,
      // un backup curat nu sare nimic — vezi validatoarele din backupService.ts
      personsSkipped: 0, modelsSkipped: 0, decisionsSkipped: 0
    });
    const persons = await db.persons.toArray();
    expect(persons).toHaveLength(1);
    expect(persons[0].name).toBe('Ami');
    const photo = await db.photos.get('p1');
    expect(photo?.status).toBe('selected');
    expect(photo?.rating).toBe(4);
  });

  it('leaves an unmatched decision alone (no photo with that fingerprint)', async () => {
    const backup = makeBackup({ photoDecisions: [{ fileName: 'nu-exista.jpg', capturedAt: 1, status: 'selected' }] });
    const result = await restoreBackup(backup);
    expect(result.decisionsMatched).toBe(0);
    expect(result.decisionsTotal).toBe(1);
  });

  // Bug real gasit de auditul QA: doua poze CURENTE cu acelasi nume+data
  // capturii (carduri de memorie diferite, burst suprapus) — inainte de fix,
  // un Map cheie unica pastra doar ULTIMA, iar cealalta nu primea niciodata
  // decizia restaurata, silentios.
  it('applies a restored decision to every current photo sharing the same fingerprint, not just the last one', async () => {
    await db.photos.put(makePhoto({ id: 'p1', fileName: 'IMG_0001.jpg', capturedAt: 1000, status: 'pending' }));
    await db.photos.put(makePhoto({ id: 'p2', fileName: 'IMG_0001.jpg', capturedAt: 1000, status: 'pending' }));
    const backup = makeBackup({ photoDecisions: [{ fileName: 'IMG_0001.jpg', capturedAt: 1000, status: 'rejected' }] });

    const result = await restoreBackup(backup);

    expect(result.decisionsMatched).toBe(2);
    expect((await db.photos.get('p1'))?.status).toBe('rejected');
    expect((await db.photos.get('p2'))?.status).toBe('rejected');
  });

  it('skips a photo whose status/rating already match (no redundant write, not counted as matched)', async () => {
    await db.photos.put(makePhoto({ id: 'p1', fileName: 'IMG_0001.jpg', capturedAt: 1000, status: 'selected', rating: 5 }));
    const backup = makeBackup({ photoDecisions: [{ fileName: 'IMG_0001.jpg', capturedAt: 1000, status: 'selected', rating: 5 }] });
    const result = await restoreBackup(backup);
    expect(result.decisionsMatched).toBe(0);
  });

  // Bug real gasit de auditul QA: scrierile (persons + contextModels + bucla
  // de decizii) rulau in afara oricarei tranzactii Dexie — o eroare la
  // mijlocul restaurarii lasa o stare partiala (unele scrise, altele nu).
  // Fortam o eroare in interiorul buclei de decizii (dupa ce persons/
  // contextModels s-ar fi scris deja in varianta veche) si verificam ca
  // ABSOLUT NIMIC nu a fost efectiv persistat.
  it('rolls back everything (persons, contextModels, decisions) when a write fails partway through', async () => {
    await db.photos.put(makePhoto({ id: 'p1', fileName: 'IMG_0001.jpg', capturedAt: 1000, status: 'pending' }));
    // Scrierea deciziilor e grupată (val 15, C-8: where().anyOf().modify()); eroarea se simulează acolo.
    const updateSpy = vi.spyOn(db.photos, 'where').mockImplementation(() => { throw new Error('eroare simulata la mijlocul restaurarii'); });

    const backup = makeBackup({
      persons: [{ id: 'a1', name: 'Ami', embeddings: [[1]], updatedAt: 1 }],
      contextModels: [{ contextKey: 'portrait:known', weights: {}, bias: 0, featureStats: {}, sampleCount: 5, updatedAt: 1 }],
      photoDecisions: [{ fileName: 'IMG_0001.jpg', capturedAt: 1000, status: 'selected' }]
    });

    try {
      await expect(restoreBackup(backup)).rejects.toThrow();
      expect(updateSpy).toHaveBeenCalled(); // confirma ca eroarea chiar a fost declansata din interiorul tranzactiei
      expect(await db.persons.toArray()).toEqual([]);       // NU a supravietuit rollback-ului
      expect(await db.contextModels.toArray()).toEqual([]); // NU a supravietuit rollback-ului
      expect((await db.photos.get('p1'))?.status).toBe('pending'); // decizia nu s-a aplicat
    } finally {
      updateSpy.mockRestore();
    }
  });
});

/**
 * Bug real gasit de auditul QA — vezi validatoarele din backupService.ts.
 * Cel mai grav din fisier: pana la acest fix, singura verificare pe continutul
 * unui backup era `Array.isArray` pe cele trei liste, iar inregistrarile
 * ajungeau NEVALIDATE in IndexedDB. Un fisier trunchiat la descarcare (cazul
 * banal) ajungea sa OMOARE PERMANENT scorarea AI, fiindca inregistrarea
 * stricata e persistata: niciun reload si niciun reimport n-o mai repara.
 */
describe('restoreBackup — inregistrari corupte in fisierul de backup', () => {
  beforeEach(async () => {
    await db.photos.clear();
    await db.persons.clear();
    await db.contextModels.clear();
  });

  it('nu mai scrie un contextModel fara `weights` (inainte: predict() arunca TypeError pentru totdeauna)', async () => {
    const broken = { contextKey: 'landscape' } as unknown as BackupData['contextModels'][number];
    const result = await restoreBackup(makeBackup({ contextModels: [broken] }));

    expect(await db.contextModels.toArray()).toEqual([]);
    expect(result.modelsRestored).toBe(0);
    expect(result.modelsSkipped).toBe(1);
  });

  it('respinge un contextModel cu ponderi ne-numerice sau statistici stricate', async () => {
    const models = [
      { contextKey: 'a', weights: { sharpness: 'multa' }, featureStats: {}, bias: 0, sampleCount: 1 },
      { contextKey: 'b', weights: { sharpness: NaN }, featureStats: {}, bias: 0, sampleCount: 1 },
      { contextKey: 'c', weights: {}, featureStats: { sharpness: { mean: 1 } }, bias: 0, sampleCount: 1 },
      { contextKey: 'd', weights: {}, featureStats: {}, bias: 'zero', sampleCount: 1 }
    ] as unknown as BackupData['contextModels'];
    const result = await restoreBackup(makeBackup({ contextModels: models }));

    expect(await db.contextModels.toArray()).toEqual([]);
    expect(result.modelsSkipped).toBe(4);
  });

  it('pastreaza modelele VALIDE si le sare doar pe cele stricate din acelasi fisier', async () => {
    const good = {
      contextKey: 'portrait:known', weights: { sharpness: 0.9 },
      featureStats: { sharpness: { mean: 0.6, m2: 0.1, n: 5 } },
      bias: 0.2, sampleCount: 12, updatedAt: 1000
    };
    const result = await restoreBackup(makeBackup({
      contextModels: [good, { contextKey: 'rupt' }] as unknown as BackupData['contextModels']
    }));

    expect((await db.contextModels.toArray()).map(m => m.contextKey)).toEqual(['portrait:known']);
    expect(result.modelsRestored).toBe(1);
    expect(result.modelsSkipped).toBe(1);
  });

  it('nu mai scrie o persoana fara embeddings (ar ajunge asa in worker-ul de recunoastere)', async () => {
    const result = await restoreBackup(makeBackup({
      persons: [
        { id: 'x', name: 'Ana' },
        { id: 'y', name: 'Bob', embeddings: [] },
        { id: 'z', name: 'Cip', embeddings: [[1, 2, 3]], updatedAt: 1 }
      ] as unknown as BackupData['persons']
    }));

    expect((await db.persons.toArray()).map(p => p.id)).toEqual(['z']);
    expect(result.personsRestored).toBe(1);
    expect(result.personsSkipped).toBe(2);
  });

  it('nu mai scrie un status inventat pe PhotoRecord (inainte: poza disparea din toate filtrele)', async () => {
    await db.photos.put(makePhoto({ id: 'p1', fileName: 'a.jpg', capturedAt: 1000, status: 'pending' }));
    const result = await restoreBackup(makeBackup({
      photoDecisions: [{ fileName: 'a.jpg', capturedAt: 1000, status: 'GUNOI', rating: 'x' }] as unknown as BackupData['photoDecisions']
    }));

    expect((await db.photos.get('p1'))?.status).toBe('pending');
    expect(result.decisionsMatched).toBe(0);
    expect(result.decisionsSkipped).toBe(1);
  });

  it('aplica in continuare deciziile valide din acelasi fisier', async () => {
    await db.photos.put(makePhoto({ id: 'p1', fileName: 'a.jpg', capturedAt: 1000, status: 'pending' }));
    await db.photos.put(makePhoto({ id: 'p2', fileName: 'b.jpg', capturedAt: 2000, status: 'pending' }));
    const result = await restoreBackup(makeBackup({
      photoDecisions: [
        { fileName: 'a.jpg', capturedAt: 1000, status: 'GUNOI' },
        { fileName: 'b.jpg', capturedAt: 2000, status: 'selected', rating: 4 }
      ] as unknown as BackupData['photoDecisions']
    }));

    expect((await db.photos.get('p1'))?.status).toBe('pending');
    expect((await db.photos.get('p2'))?.status).toBe('selected');
    expect(result.decisionsMatched).toBe(1);
    expect(result.decisionsSkipped).toBe(1);
  });
});

describe('backup — setările Lumin (valul „prudentul")', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { localStorage.clear(); });

  it('buildBackup include tema, paleta si strictețea alese de om', async () => {
    localStorage.setItem('lumin-theme', 'light');
    localStorage.setItem('lumin-palette', 'aurora');
    localStorage.setItem('lumin-culling-strictness', 'strict');
    const data = await buildBackup();
    expect(data.settings?.theme).toBe('light');
    expect(data.settings?.palette).toBe('aurora');
    expect(data.settings?.cullingStrictness).toBe('strict');
  });

  it('restoreBackup le aplica: pe un „telefon nou" setările revin din copie', async () => {
    const result = await restoreBackup(makeBackup({
      settings: { theme: 'light', palette: 'aurora', cullingStrictness: 'lax' }
    }));
    expect(result.settingsRestored).toBe(true);
    expect(readStoredTheme()).toBe('light');
    expect(readStoredPalette()).toBe('aurora');
    expect(readCullingStrictness()).toBe('lax');
  });

  it('valori stricate din fișier (editate de om) sunt ignorate, restul restaurării merge', async () => {
    localStorage.setItem('lumin-theme', 'dark');
    const result = await restoreBackup(makeBackup({
      settings: { theme: 'neon', palette: 'curcubeu', cullingStrictness: 'extrem' } as unknown as BackupData['settings']
    }));
    expect(result.settingsRestored).toBe(true);
    expect(readStoredTheme()).toBe('dark');
    expect(readStoredPalette()).toBe('cherry');
    expect(readCullingStrictness()).toBe('balanced');
  });

  it('un backup vechi, fără setările Lumin, nu le atinge pe cele curente', async () => {
    localStorage.setItem('lumin-theme', 'light');
    localStorage.setItem('lumin-culling-strictness', 'strict');
    await restoreBackup(makeBackup({ settings: {} }));
    expect(readStoredTheme()).toBe('light');
    expect(readCullingStrictness()).toBe('strict');
  });
});

describe('backup v3 — corecții de fețe, colecții, jurnal, coș', () => {
  beforeEach(async () => {
    await Promise.all([db.photos.clear(), db.persons.clear(), db.contextModels.clear(),
      db.analyses.clear(), db.collections.clear(), db.aiJournal.clear(), db.trashed.clear()]);
  });
  afterEach(async () => {
    await Promise.all([db.photos.clear(), db.analyses.clear(), db.collections.clear(),
      db.aiJournal.clear(), db.trashed.clear()]);
  });

  const face = (over: Record<string, unknown> = {}) => ({
    box: [0.1, 0.1, 0.2, 0.2], smile: 0.5, eyesOpen: { left: 1, right: 1 }, isBlinking: false,
    personId: null, personName: null, similarity: 0, ...over
  }) as never;

  it('buildBackup le include, legate prin amprenta pozei', async () => {
    await db.photos.put(makePhoto({ id: 'p1', fileName: 'IMG_0001.jpg', capturedAt: 1000 }));
    await db.analyses.put({
      photoId: 'p1', faces: [face({ personId: 'a1', personName: 'Ami' }), face({ notPersonIds: ['a1'] }), face()],
      faceCount: 3, knownFaceCount: 1, strangerCount: 2, bestSmile: 0.5, allEyesOpen: true,
      sharpness: 0.5, exposure: 0.5, sceneType: 'group', aiScore: 0.5, analyzedAt: 1
    });
    await db.collections.put({ id: 'c1', name: 'Vacanță', createdAt: 500, memberIds: ['p1'] });
    await db.aiJournal.add({ at: 700, kind: 'series', count: 5, changed: 4 });
    await db.trashed.put({ uri: 'file:///x.jpg', at: 800, capturedAt: 900 });

    const data = await buildBackup();
    expect(data.version).toBe(3);
    // doar fețele cu decizia omului (numită sau respinsă), nu și fața neutră
    expect(data.faceCorrections).toEqual([{
      fileName: 'IMG_0001.jpg', capturedAt: 1000,
      faces: [
        { faceIndex: 0, personId: 'a1', personName: 'Ami', notPersonIds: undefined },
        { faceIndex: 1, personId: null, personName: null, notPersonIds: ['a1'] }
      ]
    }]);
    expect(data.collections).toEqual([{ name: 'Vacanță', createdAt: 500, members: [{ fileName: 'IMG_0001.jpg', capturedAt: 1000 }] }]);
    expect(data.aiJournal).toEqual([{ at: 700, kind: 'series', count: 5, changed: 4 }]);
    expect(data.trashed).toEqual([{ uri: 'file:///x.jpg', at: 800, capturedAt: 900 }]);
  });

  it('restoreBackup le aplică pe un „telefon nou" (alte id-uri, aceeași amprentă)', async () => {
    // Poza reimportată are alt UUID, dar același nume + aceeași dată a capturii.
    await db.photos.put(makePhoto({ id: 'NOU', fileName: 'IMG_0001.jpg', capturedAt: 1000 }));
    await db.analyses.put({
      photoId: 'NOU', faces: [face(), face()], faceCount: 2, knownFaceCount: 0, strangerCount: 2,
      bestSmile: 0, allEyesOpen: true, sharpness: 0.5, exposure: 0.5, sceneType: 'group', aiScore: 0.5, analyzedAt: 2
    });
    const backup = makeBackup({
      version: 3,
      faceCorrections: [{ fileName: 'IMG_0001.jpg', capturedAt: 1000, faces: [{ faceIndex: 1, notPersonIds: ['a1'] }] }],
      collections: [{ name: 'Vacanță', createdAt: 500, members: [{ fileName: 'IMG_0001.jpg', capturedAt: 1000 }] }],
      aiJournal: [{ at: 700, kind: 'series', count: 5, changed: 4 }],
      trashed: [{ uri: 'file:///x.jpg', at: 800 }]
    });

    const result = await restoreBackup(backup);
    expect(result.correctionsApplied).toBe(1);
    expect(result.collectionsRestored).toBe(1);
    expect(result.journalRestored).toBe(1);
    expect(result.trashedRestored).toBe(1);
    const analysis = await db.analyses.get('NOU');
    expect(analysis?.faces[1].notPersonIds).toEqual(['a1']);
    const cols = await db.collections.toArray();
    expect(cols).toHaveLength(1);
    expect(cols[0].memberIds).toEqual(['NOU']);
    expect(await db.aiJournal.count()).toBe(1);
    expect(await db.trashed.count()).toBe(1);

    // Restaurarea repetată nu dublează jurnalul și nu dublează colecția.
    const again = await restoreBackup(backup);
    expect(again.journalRestored).toBe(0);
    expect(again.collectionsRestored).toBe(0);
    expect(await db.aiJournal.count()).toBe(1);
    expect(await db.collections.count()).toBe(1);
  });

  it('backupInventory numără exact un backup v3 complet (forma parsată, ca la restaurare)', () => {
    const data = makeBackup({
      version: 3,
      photoDecisions: [
        { fileName: 'a.jpg', capturedAt: 1, status: 'selected' },
        { fileName: 'b.jpg', capturedAt: 2, status: 'rejected' },
        { fileName: 'c.jpg', capturedAt: 3, status: 'review' }
      ],
      // fețele se numără individual: 2 + 1 = 3, nu 2 intrări
      faceCorrections: [
        { fileName: 'a.jpg', capturedAt: 1, faces: [{ faceIndex: 0, personId: 'a1' }, { faceIndex: 1, notPersonIds: ['a1'] }] },
        { fileName: 'b.jpg', capturedAt: 2, faces: [{ faceIndex: 0, personName: 'Ami' }] }
      ],
      collections: [
        { name: 'Vacanță', createdAt: 500, members: [{ fileName: 'a.jpg', capturedAt: 1 }] },
        { name: 'Familie', createdAt: 600, members: [] }
      ],
      aiJournal: [
        { at: 700, kind: 'series', count: 5, changed: 4 },
        { at: 701, kind: 'redecide' },
        { at: 702, kind: 'series', count: 2, changed: 1 },
        { at: 703, kind: 'redecide' }
      ],
      trashed: [{ uri: 'file:///x.jpg', at: 800 }]
    });
    expect(backupInventory(data)).toEqual({
      photos: 3, faceCorrections: 3, collections: 2, aiJournal: 4, trashed: 1
    });
  });

  it('backupInventory dă aceleași numere pe obiectul construit la export (buildBackup + drum JSON)', async () => {
    await db.photos.put(makePhoto({ id: 'p1', fileName: 'IMG_0001.jpg', capturedAt: 1000, status: 'selected' }));
    await db.analyses.put({
      photoId: 'p1', faces: [face({ personId: 'a1', personName: 'Ami' }), face({ notPersonIds: ['a1'] }), face()],
      faceCount: 3, knownFaceCount: 1, strangerCount: 2, bestSmile: 0.5, allEyesOpen: true,
      sharpness: 0.5, exposure: 0.5, sceneType: 'group', aiScore: 0.5, analyzedAt: 1
    });
    await db.collections.put({ id: 'c1', name: 'Vacanță', createdAt: 500, memberIds: ['p1'] });
    await db.aiJournal.add({ at: 700, kind: 'series', count: 5, changed: 4 });
    await db.trashed.put({ uri: 'file:///x.jpg', at: 800, capturedAt: 900 });

    const built = await buildBackup();
    // forma de la export și forma parsată la restaurare trebuie să numere la fel
    const parsed = JSON.parse(JSON.stringify(built)) as BackupData;
    const expected = { photos: 1, faceCorrections: 2, collections: 1, aiJournal: 1, trashed: 1 };
    expect(backupInventory(built)).toEqual(expected);
    expect(backupInventory(parsed)).toEqual(expected);
  });

  it('backupInventory pe un backup v1 (fără secțiunile noi): zerouri pe ele, fără eroare', () => {
    const v1 = {
      version: 1, exportedAt: 100,
      persons: [{ id: 'a1', name: 'Ami', embeddings: [[1]], updatedAt: 1 }],
      contextModels: [],
      photoDecisions: [{ fileName: 'a.jpg', capturedAt: 1, status: 'selected' }]
    } as BackupData;
    expect(backupInventory(v1)).toEqual({
      photos: 1, faceCorrections: 0, collections: 0, aiJournal: 0, trashed: 0
    });
  });

  it('backupInventory pe obiect gol/stricat: nu aruncă, numără 0 pe partea stricată', () => {
    const zero = { photos: 0, faceCorrections: 0, collections: 0, aiJournal: 0, trashed: 0 };
    expect(backupInventory(null)).toEqual(zero);
    expect(backupInventory(undefined)).toEqual(zero);
    expect(backupInventory(42)).toEqual(zero);
    expect(backupInventory('nu e backup')).toEqual(zero);
    expect(backupInventory({})).toEqual(zero);
    // secțiuni cu tip greșit (fișier editat de om, ocolind parseBackupFile): 0, nu excepție
    expect(backupInventory({ photoDecisions: 'trei', collections: 7, aiJournal: null, trashed: {} })).toEqual(zero);
    // intrări de corecții fără lista de fețe: contribuie 0; cea validă numără
    expect(backupInventory({
      faceCorrections: [{ fileName: 'a.jpg', faces: 'nu' }, null, { fileName: 'b.jpg', faces: [{ faceIndex: 0 }] }]
    })).toEqual({ ...zero, faceCorrections: 1 });
  });

  it('înregistrările v3 stricate sunt sărite, restul se restaurează', async () => {
    const backup = makeBackup({
      version: 3,
      faceCorrections: [{ fileName: 5, faces: 'nu' }, { fileName: 'a.jpg', faces: [] }] as never,
      collections: [{ name: '', createdAt: 1, members: [] }, { name: 'Bună', createdAt: 2, members: [] }] as never,
      aiJournal: [{ at: 'ieri', kind: 'series' }, { at: 5, kind: 'redecide' }] as never,
      trashed: [{ uri: '', at: 1 }, { uri: 'file:///ok.jpg', at: 2 }] as never
    });
    const result = await restoreBackup(backup);
    expect(result.collectionsRestored).toBe(1);
    expect(result.journalRestored).toBe(1);
    expect(result.trashedRestored).toBe(1);
    expect((await db.collections.toArray()).map(c => c.name)).toEqual(['Bună']);
  });
});

describe('albumele în copia de siguranță', () => {
  beforeEach(async () => { await db.photos.clear(); await db.albums.clear(); });

  it('rândurile scrise și dreptul la album trec pe alt telefon, cu alte id-uri de poze', async () => {
    await db.photos.bulkPut([makePhoto({ id: 'a', fileName: 'a.jpg', capturedAt: 1 }), makePhoto({ id: 'b', fileName: 'b.jpg', capturedAt: 2 })]);
    await db.albums.bulkPut([
      { id: '2026-12', kind: 'month', title: 'Iarna noastră', pages: [{ photoIds: ['a'], line: 'Mia a cântat.' }], removed: ['b'], edited: true, unlocked: true, updatedAt: 5 },
      { id: '2026-11', kind: 'month', title: 'Noiembrie', pages: [{ photoIds: ['b'] }], removed: [], updatedAt: 5 }
    ]);
    const data = JSON.parse(JSON.stringify(await buildBackup())) as BackupData;
    expect(data.albums?.map(x => x.id)).toEqual(['2026-12']);
    await db.photos.clear(); await db.albums.clear();
    await db.photos.bulkPut([makePhoto({ id: 'x', fileName: 'a.jpg', capturedAt: 1 }), makePhoto({ id: 'y', fileName: 'b.jpg', capturedAt: 2 })]);
    await restoreBackup(data);
    const got = await db.albums.get('2026-12');
    expect(got).toMatchObject({ title: 'Iarna noastră', pages: [{ photoIds: ['x'], line: 'Mia a cântat.' }], removed: ['y'], edited: true, unlocked: true });
  });

  it('ce a schimbat omul între timp pe telefonul ăsta nu se rescrie, dar dreptul la album rămâne', async () => {
    await db.photos.put(makePhoto({ id: 'x', fileName: 'a.jpg', capturedAt: 1 }));
    await db.albums.put({ id: '2026-12', kind: 'month', title: 'Nou', pages: [{ photoIds: ['x'] }], removed: [], edited: true, updatedAt: 9 });
    await restoreBackup(makeBackup({ version: 3, albums: [{ id: '2026-12', kind: 'month', title: 'Vechi', pages: [{ photos: [{ fileName: 'a.jpg', capturedAt: 1 }] }], edited: true, unlocked: true, updatedAt: 5 }] }));
    expect(await db.albums.get('2026-12')).toMatchObject({ title: 'Nou', unlocked: true });
  });
});
