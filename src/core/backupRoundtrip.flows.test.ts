/**
 * core/backupRoundtrip.flows.test.ts (val 4, agent G3)
 * Restaurarea cap-coadă: build → ștergere totală → reimport cu alte id-uri →
 * restore, pe baza reală (fake-indexeddb).
 *
 * backupService.test.ts acoperă separat jumătățile (ce pune buildBackup în
 * fișier; ce face restoreBackup cu un backup scris de mână). Ce lipsea: lanțul
 * întreg — o copie făcută de buildBackup din starea reală a unui „telefon
 * vechi", restaurată pe un „telefon nou" unde aceleași poze au ALTE id-uri,
 * readuce TOTUL împreună: persoana, decizia pe poză, corecțiile de fețe (o
 * față numită + una respinsă prin „Nu e X"), colecția, jurnalul și coșul.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db, type PhotoRecord } from './db';
import { buildBackup, restoreBackup } from './backupService';

function makePhoto(overrides: Partial<PhotoRecord> & { id: string }): PhotoRecord {
  return {
    fileName: 'IMG_0001.jpg', capturedAt: 1000, importedAt: 1000,
    width: 100, height: 100, dHash: '0', status: 'pending',
    ...overrides
  };
}

const face = (over: Record<string, unknown> = {}) => ({
  box: [0.1, 0.1, 0.2, 0.2], smile: 0.5, eyesOpen: { left: 1, right: 1 }, isBlinking: false,
  personId: null, personName: null, similarity: 0, ...over
}) as never;

const analysis = (photoId: string, faces: unknown[]) => ({
  photoId, faces, faceCount: (faces as unknown[]).length, knownFaceCount: 1, strangerCount: 1,
  bestSmile: 0.5, allEyesOpen: true, sharpness: 0.5, exposure: 0.5,
  sceneType: 'group', aiScore: 0.5, analyzedAt: 1
}) as never;

async function wipeAll() {
  await Promise.all([
    db.photos.clear(), db.persons.clear(), db.contextModels.clear(), db.analyses.clear(),
    db.collections.clear(), db.aiJournal.clear(), db.trashed.clear()
  ]);
}

describe('backup v3 — dus-întors complet (telefon vechi → telefon nou)', () => {
  beforeEach(wipeAll);
  afterEach(wipeAll);

  it('readuce persoanele, deciziile, corecțiile de fețe, colecția, jurnalul și coșul', async () => {
    // ── Telefonul vechi: starea reală din care se face copia ──────────────
    await db.persons.put({ id: 'a1', name: 'Ami', embeddings: [[1, 2, 3]], updatedAt: 1 });
    await db.photos.put(makePhoto({ id: 'VECHI-1', fileName: 'IMG_0001.jpg', capturedAt: 1000, status: 'selected', rating: 4 }));
    await db.photos.put(makePhoto({ id: 'VECHI-2', fileName: 'IMG_0002.jpg', capturedAt: 2000, status: 'pending' }));
    await db.analyses.put(analysis('VECHI-1', [
      face({ personId: 'a1', personName: 'Ami' }),   // fața numită Ami
      face({ notPersonIds: ['a1'] })                  // fața respinsă: „Nu e Ami"
    ]));
    await db.analyses.put(analysis('VECHI-2', []));
    await db.collections.put({ id: 'c1', name: 'Vacanță', createdAt: 500, memberIds: ['VECHI-1'] });
    await db.aiJournal.add({ at: 700, kind: 'series', count: 5, changed: 4 });
    await db.trashed.put({ uri: 'file:///stearsa.jpg', at: 800, capturedAt: 900 });

    const backup = await buildBackup();
    expect(backup.version).toBe(3);

    // ── Telefonul nou: gol, apoi aceleași poze reimportate cu alte id-uri ─
    await wipeAll();
    expect(await db.persons.count()).toBe(0);
    await db.photos.put(makePhoto({ id: 'NOU-1', fileName: 'IMG_0001.jpg', capturedAt: 1000, status: 'pending' }));
    await db.photos.put(makePhoto({ id: 'NOU-2', fileName: 'IMG_0002.jpg', capturedAt: 2000, status: 'pending' }));
    // Analiza proaspătă nu știe încă nimic despre fețe: ambele neutre.
    await db.analyses.put(analysis('NOU-1', [face(), face()]));
    await db.analyses.put(analysis('NOU-2', []));

    const result = await restoreBackup(backup);
    expect(result.personsRestored).toBe(1);
    expect(result.decisionsMatched).toBe(1);
    // Contorul numără POZELE atinse (o poză cu două fețe corectate = 1);
    // că AMÂNDOUĂ corecțiile au aterizat se verifică pe fețe, mai jos.
    expect(result.correctionsApplied).toBe(1);
    expect(result.collectionsRestored).toBe(1);
    expect(result.journalRestored).toBe(1);
    expect(result.trashedRestored).toBe(1);

    // Persoana a revenit, cu numele ei.
    const persons = await db.persons.toArray();
    expect(persons).toHaveLength(1);
    expect(persons[0]).toMatchObject({ id: 'a1', name: 'Ami' });

    // Decizia omului a revenit pe poza cu același nume+dată, sub noul id.
    expect(await db.photos.get('NOU-1')).toMatchObject({ status: 'selected', rating: 4 });
    expect(await db.photos.get('NOU-2')).toMatchObject({ status: 'pending' });

    // Corecțiile de fețe au revenit pe fețele cu aceiași indici.
    const restored = await db.analyses.get('NOU-1');
    expect(restored?.faces[0]).toMatchObject({ personId: 'a1', personName: 'Ami' });
    expect(restored?.faces[1].notPersonIds).toEqual(['a1']);

    // Colecția a revenit, cu membrul arătând spre NOUL id al pozei.
    const cols = await db.collections.toArray();
    expect(cols).toHaveLength(1);
    expect(cols[0].name).toBe('Vacanță');
    expect(cols[0].memberIds).toEqual(['NOU-1']);

    // Jurnalul AI și coșul au revenit.
    expect(await db.aiJournal.count()).toBe(1);
    const trashed = await db.trashed.toArray();
    expect(trashed).toHaveLength(1);
    expect(trashed[0].uri).toBe('file:///stearsa.jpg');
  });
});
