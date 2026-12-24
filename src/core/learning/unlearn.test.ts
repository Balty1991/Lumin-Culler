import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ContextEngine } from './ContextEngine';
import { db, type AnalysisRecord } from '../db';

/** „Înapoi” dezvață și decizia: scorurile celorlalte poze revin exact unde erau. */
const photo = (id: string, o: Partial<AnalysisRecord> = {}): AnalysisRecord => ({
  photoId: id, faces: [], faceCount: 0, knownFaceCount: 0, strangerCount: 0, bestSmile: 0, allEyesOpen: true,
  sharpness: 80, exposure: 50, sceneType: 'landscape', aiScore: 90, analyzedAt: 1, sceneTags: ['beach', 'sea'],
  imageEmbedding: [0.1, 0.5, 0.2], ...o
});
const others = [photo('x'), photo('y', { sharpness: 40, exposure: 30, sceneTags: ['food'] })];
const no = (engine: ContextEngine, a: AnalysisRecord, userDecision = false) => engine.recordCorrection({ photoId: a.photoId, analysis: a, aiDecision: true, userDecision });
const dump = async () => JSON.stringify([
  (await db.contextModels.toArray()).map(m => ({ ...m, updatedAt: 0 })), await db.corrections.count(),
  (await db.embeddingMemory.toArray()).map(m => ({ ...m, updatedAt: 0 })), (await db.tagMemory.toArray()).map(m => ({ ...m, updatedAt: 0 }))
]);

describe('ContextEngine.unlearn', () => {
  beforeEach(async () => { await Promise.all([db.contextModels.clear(), db.corrections.clear(), db.embeddingMemory.clear(), db.tagMemory.clear()]); });

  it('decizia anulată nu lasă urme: nici în scoruri, nici în bază', async () => {
    const engine = new ContextEngine();
    for (let i = 0; i < 4; i++) await no(engine, photo(`p${i}`), i % 2 === 0);
    const scores = await Promise.all(others.map(o => engine.predict(o)));
    const before = await dump();
    await no(engine, photo('gresita'));
    expect(await dump()).not.toBe(before);
    expect(await engine.unlearn(['gresita'])).toBe(true);
    expect(await dump()).toBe(before);
    expect((await Promise.all(others.map(o => engine.predict(o)))).map(p => p.probability)).toEqual(scores.map(p => p.probability));
  });

  it('prima decizie din viața aplicației se poate și ea dezvăța', async () => {
    const engine = new ContextEngine();
    await no(engine, photo('a'));
    expect(await engine.unlearn(['a'])).toBe(true);
    expect(await dump()).toBe('[[],0,[],[]]');
  });

  it('mai multe „Înapoi” la rând, și când deciziile au venit repede una după alta', async () => {
    const engine = new ContextEngine();
    await engine.init();
    const before = await dump();
    await Promise.all([no(engine, photo('a')), no(engine, photo('b')), no(engine, photo('c'))]);
    for (const id of ['c', 'b', 'a']) expect(await engine.unlearn([id])).toBe(true);
    expect(await dump()).toBe(before);
  });

  it('nu șterge o decizie mai nouă și nu atinge altă poză', async () => {
    const engine = new ContextEngine();
    await no(engine, photo('a'));
    await no(engine, photo('b'));
    const now = await dump();
    expect(await engine.unlearn(['a'])).toBe(false);
    expect(await dump()).toBe(now);
  });

  it('o acțiune pe mai multe poze se dezvață dintr-o dată; la fel, alegerea din serie', async () => {
    const engine = new ContextEngine();
    await no(engine, photo('z'));
    const before = await dump();
    await engine.learnTogether(async () => { await no(engine, photo('a')); await no(engine, photo('b')); });
    expect(await engine.unlearn(['a', 'b'])).toBe(true);
    expect(await dump()).toBe(before);
    await engine.recordPreference({ winner: { photoId: 'w', analysis: photo('w') }, losers: [{ photoId: 'l', analysis: photo('l', { sharpness: 30 }) }] });
    expect(await engine.unlearn(['l'])).toBe(false);
    expect(await engine.unlearn(['w', 'l'])).toBe(true);
    expect(await dump()).toBe(before);
  });
});
