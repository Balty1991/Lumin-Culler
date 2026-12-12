/**
 * lumin/notPerson.flows.test.ts (val 4, agent G3)
 * „Nu e X" cap-coadă, pe baza reală (fake-indexeddb) și store-ul real:
 * respingerea se scrie în Dexie și recunoașterea automată o respectă după.
 *
 * faceIdentity.test.ts acoperă markNotPerson pe o bază MOCK-uită (scrierea în
 * memorie, deduplicarea, fețele deja numite) și scoreFace ca funcție pură. Ce
 * nu verifica nimeni — exact regresia descrisă în comentariul lui
 * markNotPerson: omul spune „Nu e Ami" unei fețe fără nume; respingerea
 * rămâne doar pe ecran; mai târziu, cu repere noi, aceeași față primește
 * automat numele respins. Aici drumul trece prin baza reală și prin
 * autoNameFaces, consumatorul real al respingerii.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, type AnalysisRecord } from '../core/db';
import { useStore } from '../state/store';
import { autoNameFaces, markNotPerson } from './faceIdentity';

const box = [0.1, 0.1, 0.3, 0.3] as [number, number, number, number];

function analysis(photoId: string, face: Record<string, unknown>): AnalysisRecord {
  return {
    photoId, faces: [face], faceCount: 1, knownFaceCount: 0, strangerCount: 1,
    bestSmile: 0, allEyesOpen: true, sharpness: 80, exposure: 50,
    sceneType: 'portrait', aiScore: 80, analyzedAt: 1
  } as unknown as AnalysisRecord;
}

/** Fața numită de OM: reperul lui Ami (fără autoNamed/similarity, aliniată). */
const reper = { box, personId: 'ami', personName: 'Ami', embedding: [1, 0], embeddingModel: 'sface2' };
/** Față fără nume, aproape identică cu reperul: scorul ei trece pragul de numire automată. */
const candidat = { box, personId: null, personName: null, embedding: [0.995, 0.0998], embeddingModel: 'sface2' };

beforeEach(async () => {
  await Promise.all([db.analyses.clear(), db.photos.clear(), db.persons.clear()]);
  useStore.setState({
    persons: [{ id: 'ami', name: 'Ami', embeddings: [[1, 0]], updatedAt: 1 }],
    photos: []
  });
  await db.analyses.put(analysis('reper', { ...reper }));
  await db.analyses.put(analysis('candidat-a', { ...candidat }));
  await db.analyses.put(analysis('candidat-b', { ...candidat }));
});

describe('„Nu e Ami" — persistă și e respectat de recunoașterea automată', () => {
  it('respingerea se scrie în baza reală, pe față', async () => {
    await markNotPerson('candidat-b', 0, 'Ami');
    const saved = await db.analyses.get('candidat-b');
    expect(saved?.faces[0].notPersonIds).toEqual(['ami']);
    expect(saved?.faces[0].personId).toBeNull();
  });

  it('după respingere, numirea automată sare fața respinsă, dar o numește pe cealaltă', async () => {
    await markNotPerson('candidat-b', 0, 'Ami');

    const named = await autoNameFaces();

    // Controlul: mecanismul de numire chiar funcționează în aranjamentul ăsta —
    // candidatul nerespins, cu aceeași amprentă, primește numele.
    expect(named).toBe(1);
    const a = await db.analyses.get('candidat-a');
    expect(a?.faces[0].personId).toBe('ami');
    // Fața respinsă: fără nume, cu respingerea încă pe ea.
    const b = await db.analyses.get('candidat-b');
    expect(b?.faces[0].personId).toBeNull();
    expect(b?.faces[0].notPersonIds).toEqual(['ami']);
  });
});
