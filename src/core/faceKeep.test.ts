import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, type AnalysisRecord } from './db';
import { keepFaces } from './faceKeep';

type F = Record<string, unknown>;
const box = [.2, .2, .2, .2];
const known = { box, personId: 'a', personName: 'Ana', embedding: [1, 0], embeddingModel: 'sface2', quality: { px: 200, turn: 0, sharp: 90 }, notPersonIds: ['b'] };
const fresh = (b: number[]) => ({ box: b, personId: null, personName: null, similarity: 0 });
const row = (faces: F[]) => ({ photoId: 'p', faces, knownFaceCount: 0, strangerCount: faces.length }) as unknown as AnalysisRecord;
const stored = async () => (await db.analyses.get('p'))!;

describe('o poză recitită își ține fețele', () => {
  beforeEach(async () => { await db.analyses.clear(); });
  it('amprenta și numele trec pe fața măsurată din nou, din același loc', async () => {
    await db.analyses.put(row([known]));
    await db.analyses.put(row([fresh([.7, .1, .1, .1]), fresh([.21, .19, .2, .21])]));
    const a = await stored();
    expect(a.faces[0]).toMatchObject({ personId: null });
    expect((a.faces[0] as unknown as F).embeddingModel).toBeUndefined();
    expect(a.faces[1]).toMatchObject({ personId: 'a', personName: 'Ana', embedding: [1, 0], embeddingModel: 'sface2', notPersonIds: ['b'], box: [.21, .19, .2, .21] });
    expect((a.faces[1] as unknown as F).similarity).toBeUndefined();
    expect([a.knownFaceCount, a.strangerCount]).toEqual([1, 1]);
  });
  it('merge și în lot, și în tranzacție cu alte tabele', async () => {
    await db.analyses.put(row([known]));
    await db.transaction('rw', db.analyses, db.persons, () => db.analyses.bulkPut([row([fresh(box)]), { ...row([fresh(box)]), photoId: 'q' }]));
    expect((await stored()).faces[0].personId).toBe('a');
    expect((await db.analyses.get('q'))!.faces[0].personId).toBeNull();
  });
  it('un nume scos de om rămâne scos', async () => {
    await db.analyses.put(row([known]));
    await db.analyses.put(row([{ ...known, personId: null, personName: null }]));
    expect((await stored()).faces[0].personId).toBeNull();
    expect(keepFaces([{ box, personId: null }], [{ box, personId: 'a' }])[0].personId).toBeNull();
  });
  it('„nu e om” se ține minte', () => expect(keepFaces([fresh(box)], [{ box, notHuman: true, embeddingModel: 'sface2' }])[0]).toMatchObject({ notHuman: true }));
  it('o față veche se dă o singură dată', () => expect(keepFaces([fresh(box), fresh(box)], [known]).map(f => f.personId)).toEqual(['a', null]));
});
