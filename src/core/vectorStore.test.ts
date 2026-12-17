import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, type AnalysisRecord } from './db';
import { analysisIdsWithoutClip, clipVectorsOf, eachAnalysis, filterAnalyses, markVectorMigrationDone, readLean, scanClipVectors } from './photoVectors';
import { migrateVectors } from './vectorMigration';
import { VECTOR_MODEL_CLIP } from './vectorStore';

/** Valori reprezentabile exact în float32 (cum ies din modele): drumul dus-întors nu le schimbă. */
const vec = (n: number, seed: number) => Array.from({ length: n }, (_, i) => Math.fround(Math.sin(seed * 31 + i) * 0.5));
const cos = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let d = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] ** 2; y += b[i] ** 2; }
  return d / Math.sqrt(x * y);
};

function face(seed: number, withEmb = true) {
  return {
    box: [0.1, 0.1, 0.2, 0.2] as [number, number, number, number], faceScore: 0.9, smile: 0.5, eyesOpen: { left: 1, right: 1 },
    isBlinking: false, personId: null, personName: null, similarity: 0,
    ...(withEmb ? { embedding: vec(128, seed), embeddingModel: 'sface' } : {})
  };
}

function analysis(id: string, seed: number, opts: { faces?: number; pet?: boolean; image?: boolean; clip?: boolean } = {}): AnalysisRecord {
  const faces = Array.from({ length: opts.faces ?? 0 }, (_, k) => face(seed * 10 + k));
  return {
    photoId: id, faces, faceCount: faces.length, aiScore: 50 + seed, sceneType: 'detail', sharpness: 60, exposure: 0,
    ...(opts.clip === false ? {} : { clipEmbedding: vec(512, seed) }),
    ...(opts.image ? { imageEmbedding: vec(1024, seed + 1) } : {}),
    ...(opts.pet ? { petEmbedding: vec(576, seed + 2), petName: 'Tom' } : {})
  } as unknown as AnalysisRecord;
}

/** Scrie un rând VECHI, cu vectorii înăuntru, ocolind stratul (cum arată bazele de dinainte). */
async function putLegacy(rows: AnalysisRecord[]): Promise<void> {
  const idb = db.backendDB();
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction('analyses', 'readwrite');
    for (const r of rows) tx.objectStore('analyses').put(r);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
async function rawRow(id: string): Promise<Record<string, unknown> | undefined> {
  const idb = db.backendDB();
  return new Promise((resolve, reject) => {
    const req = idb.transaction('analyses', 'readonly').objectStore('analyses').get(id);
    req.onsuccess = () => resolve(req.result as Record<string, unknown> | undefined);
    req.onerror = () => reject(req.error);
  });
}
const hasInline = (r: Record<string, unknown> | undefined) => !!r && ('clipEmbedding' in r || 'imageEmbedding' in r || 'petEmbedding' in r
  || ((r.faces as { embedding?: unknown }[] | undefined) ?? []).some(f => 'embedding' in f));

beforeEach(async () => {
  await db.open();
  await db.analyses.clear();
  await db.clipEmbeddings.clear();
  markVectorMigrationDone(false);
});

describe('stratul vectorilor (S9-1)', () => {
  it('scrie rândul fără vectori și îi pune la loc la citire, identici', async () => {
    const a = analysis('p1', 1, { faces: 2, pet: true, image: true });
    await db.analyses.put(a);
    expect(hasInline(await rawRow('p1'))).toBe(false);
    const back = await db.analyses.get('p1');
    expect(back!.clipEmbedding).toEqual(a.clipEmbedding);
    expect(back!.imageEmbedding).toEqual(a.imageEmbedding);
    expect(back!.petEmbedding).toEqual(a.petEmbedding);
    expect(back!.faces.map(f => f.embedding)).toEqual(a.faces.map(f => f.embedding));
    expect(back!.aiScore).toBe(a.aiScore);
    const [viaBulk] = await db.analyses.bulkGet(['p1']);
    expect(viaBulk!.clipEmbedding).toEqual(a.clipEmbedding);
    const [viaQuery] = await db.analyses.where('photoId').equals('p1').toArray();
    expect(viaQuery.faces[1].embedding).toEqual(a.faces[1].embedding);
  });

  it('citirea ușoară nu aduce vectori, iar rândul citit așa și scris înapoi îi păstrează', async () => {
    await db.analyses.put(analysis('p1', 1, { faces: 1, pet: true }));
    const lean = await readLean(() => db.analyses.toArray());
    expect(lean[0].clipEmbedding).toBeUndefined();
    expect(lean[0].faces[0].embedding).toBeUndefined();
    await db.analyses.put({ ...lean[0], aiScore: 99 });
    const back = await db.analyses.get('p1');
    expect(back!.aiScore).toBe(99);
    expect(back!.clipEmbedding).toEqual(vec(512, 1));
    expect(back!.petEmbedding).toEqual(vec(576, 3));
    expect(back!.faces[0].embedding).toEqual(vec(128, 10));
  });

  it('update păstrează vectorii; ștergerea explicită a unui câmp îl scoate', async () => {
    await db.analyses.put(analysis('p1', 1, { image: true }));
    await db.analyses.update('p1', { aiScore: 12 });
    expect((await db.analyses.get('p1'))!.clipEmbedding).toEqual(vec(512, 1));
    await db.analyses.update('p1', { imageEmbedding: undefined });
    const back = await db.analyses.get('p1');
    expect(back!.imageEmbedding).toBeUndefined();
    expect(back!.clipEmbedding).toEqual(vec(512, 1));
  });

  it('ștergerea rândului sau golirea tabelei șterge și vectorii', async () => {
    await db.analyses.bulkPut([analysis('p1', 1), analysis('p2', 2)]);
    await db.analyses.delete('p1');
    expect(await db.clipEmbeddings.get('p1')).toBeUndefined();
    expect(await db.clipEmbeddings.get('p2')).toBeDefined();
    await db.analyses.clear();
    expect(await db.clipEmbeddings.count()).toBe(0);
  });

  it('o tranzacție anulată nu lasă nici rândul, nici vectorii', async () => {
    await expect(db.transaction('rw', db.analyses, async () => {
      await db.analyses.put(analysis('p1', 1));
      throw new Error('stop');
    })).rejects.toThrow('stop');
    expect(await rawRow('p1')).toBeUndefined();
    expect(await db.clipEmbeddings.get('p1')).toBeUndefined();
  });

  it('ajutoarele: each/filter cu vectori, căutarea CLIP, lista fără CLIP', async () => {
    await db.analyses.bulkPut([analysis('a', 1), analysis('b', 2, { clip: false, faces: 1 }), analysis('c', 3, { pet: true })]);
    const seen: string[] = [];
    await eachAnalysis(a => { if (a.clipEmbedding?.length === 512) seen.push(a.photoId); }, { page: 2 });
    expect(seen).toEqual(['a', 'c']);
    expect((await filterAnalyses(a => !!a.petEmbedding?.length, { scalar: a => !!a.petName })).map(a => a.photoId)).toEqual(['c']);
    const scanned: string[] = [];
    await scanClipVectors(id => scanned.push(id));
    expect(scanned.sort()).toEqual(['a', 'c']);
    expect(await analysisIdsWithoutClip()).toEqual(['b']);
    expect([...(await clipVectorsOf(['a', 'b'])).keys()]).toEqual(['a']);
    expect((await db.clipEmbeddings.get('b'))!.modelId).not.toBe(VECTOR_MODEL_CLIP);
  });
});

describe('migrarea rândurilor vechi', () => {
  async function legacyLibrary(n: number) {
    const rows = Array.from({ length: n }, (_, i) => analysis(`p${String(i).padStart(4, '0')}`, i, { faces: i % 3, pet: i % 7 === 0, image: i % 3 === 0 }));
    await putLegacy(rows);
    return rows;
  }

  it('rândurile vechi se citesc corect înainte de migrare', async () => {
    const [r] = await legacyLibrary(1);
    expect((await db.analyses.get(r.photoId))!.clipEmbedding).toEqual(r.clipEmbedding);
    const ids: string[] = [];
    await scanClipVectors(id => ids.push(id));
    expect(ids).toEqual([r.photoId]);
  });

  it('mută tot, păstrează numărul și valorile vectorilor (derivă < 1e-4), rândurile rămân fără vectori', async () => {
    const rows = await legacyLibrary(450);
    const count = (list: AnalysisRecord[]) => ({
      clip: list.filter(a => a.clipEmbedding?.length).length,
      image: list.filter(a => a.imageEmbedding?.length).length,
      pet: list.filter(a => a.petEmbedding?.length).length,
      faces: list.reduce((s, a) => s + a.faces.filter(f => f.embedding?.length).length, 0)
    });
    const before = count(rows);
    const moved = await migrateVectors({ batch: 100 });
    expect(moved).toBe(450);
    const after = await db.analyses.toArray();
    expect(count(after)).toEqual(before);
    for (const id of ['p0000', 'p0003', 'p0449']) expect(hasInline(await rawRow(id))).toBe(false);
    for (let i = 0; i < 40; i++) {
      const x = after[i], y = after[i + 1];
      expect(Math.abs(cos(x.clipEmbedding!, y.clipEmbedding!) - cos(rows[i].clipEmbedding!, rows[i + 1].clipEmbedding!))).toBeLessThan(1e-4);
    }
    expect(after.map(a => a.aiScore)).toEqual(rows.map(a => a.aiScore));
  });

  it('oprită la jumătate și repornită ajunge la aceeași stare', async () => {
    const rows = await legacyLibrary(300);
    await expect(migrateVectors({ batch: 50, failAfter: 150 })).rejects.toThrow();
    await migrateVectors({ batch: 50 });
    const after = await db.analyses.toArray();
    expect(after.length).toBe(300);
    expect(after.map(a => a.clipEmbedding)).toEqual(rows.map(a => a.clipEmbedding));
    expect(after.map(a => a.faces.map(f => f.embedding))).toEqual(rows.map(a => a.faces.map(f => f.embedding)));
    for (const r of rows.slice(0, 300)) expect(hasInline(await rawRow(r.photoId))).toBe(false);
  });
});
