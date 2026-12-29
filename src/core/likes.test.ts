import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, type AnalysisRecord } from './db';
import { forgetLikes, hideLikesRow, LIKE_KINDS, likeKindsOf, likeSeenFrom, likesRowHidden, likesShift, readLikes, writeLikes, type LikeKind, type Likes } from './likes';
import { ContextEngine } from './learning/ContextEngine';
import { momentChanges } from './moments';
import { decidePhotoStatus } from './photoVerdict';

const food = { faceCount: 0, sceneTags: ['food'] }, sea = { faceCount: 0, sceneTags: ['beach'] };
const mia = { faceCount: 1, personNames: ['Mia'], sceneTags: ['cake'] };
const said = (...kinds: LikeKind[]): Likes => ({ kinds, seen: {} });
const photo = (id: string, o: Partial<AnalysisRecord> = {}): AnalysisRecord => ({
  photoId: id, faces: [], faceCount: 0, knownFaceCount: 0, strangerCount: 0, bestSmile: 0, allEyesOpen: true,
  sharpness: 80, exposure: 50, sceneType: 'landscape', aiScore: 60, analyzedAt: 1, sceneTags: ['food'], ...o
});

beforeEach(async () => { localStorage.clear(); await Promise.all([db.contextModels.clear(), db.corrections.clear(), db.embeddingMemory.clear(), db.tagMemory.clear()]); });

describe('ce fel de poză e', () => {
  it('oamenii și animalele întâi, restul un singur fel', () => {
    expect(likeKindsOf(mia)).toEqual(['people']);
    expect(likeKindsOf({ faceCount: 1, sceneTags: ['cat', 'food'] })).toEqual(['people', 'pets']);
    expect(likeKindsOf({ contentNotes: ['peopleFar'], sceneTags: ['garden'] })).toEqual(['people']);
    expect([food, sea, { sceneTags: ['furniture'] }, {}].map(p => likeKindsOf(p)[0])).toEqual(['food', 'places', 'things', 'things']);
  });
});

describe('ce a spus omul mută nota', () => {
  it('bifat urcă, nebifat coboară; nimic sau totul bifat nu spune nimic', () => {
    expect(likesShift(food, said('food')).z).toBeGreaterThan(1);
    expect(likesShift(mia, said('food')).z).toBeLessThan(-1);
    for (const l of [null, said(), said(...LIKE_KINDS)]) expect(likesShift(food, l)).toEqual({ z: 0, blurOk: false });
  });

  it('cine bifează aproape tot spune mai puțin despre rest', () => {
    expect(likesShift(food, said('people', 'pets', 'places', 'things')).z).toBeGreaterThan(likesShift(food, said('people')).z);
  });

  it('pălește cu alegerile, iar cele pe dos îl sting mult mai repede', () => {
    const z = (kept: number, dropped: number) => likesShift(food, { kinds: ['food'], seen: { food: [kept, dropped] } }).z;
    expect(z(4, 0)).toBeLessThan(z(0, 0));
    expect(z(0, 4)).toBeLessThan(z(4, 0) / 3);
    expect(z(0, 4)).toBeLessThan(0.35);
  });

  it('neclaritatea e iertată doar la ce a bifat; fără niciun fel, la oameni și animale', () => {
    expect(likesShift(mia, { ...said('people'), blurry: true }).blurOk).toBe(true);
    expect(likesShift(sea, { ...said('people'), blurry: true }).blurOk).toBe(false);
    expect([mia, sea].map(p => likesShift(p, { ...said(), blurry: true }).blurOk)).toEqual([true, false]);
  });
});

describe('ținut minte', () => {
  it('se scrie, se citește și se uită; un text stricat e ca și cum n-ar fi răspuns', () => {
    writeLikes({ kinds: ['pets'], blurry: true, seen: { pets: [2, 1] } });
    expect(readLikes()).toEqual({ kinds: ['pets'], blurry: true, seen: { pets: [2, 1] } });
    hideLikesRow();
    forgetLikes();
    expect([readLikes(), likesRowHidden()]).toEqual([null, false]);
    localStorage.setItem('cp.likes.v1', '{"kinds":"tot"');
    expect(readLikes()).toBeNull();
    localStorage.setItem('cp.likes.v1', '{"kinds":["food","altceva"],"seen":{"food":["x",1]}}');
    expect(readLikes()).toEqual({ kinds: ['food'], seen: {} });
  });

  it('cine răspunde târziu pornește cu alegerile făcute deja, ale lui, nu ale AI-ului', () => {
    const p = (o: object, status: string, aiDecided: boolean) => ({ ...o, status, aiDecided });
    expect(likeSeenFrom([p(food, 'rejected', false), p(food, 'selected', true), p(mia, 'selected', false), p(sea, 'review', false)])).toEqual({ food: [0, 1], people: [1, 0] });
  });
});

describe('în motor', () => {
  it('fără răspuns, nota e exact cea dinainte; cu răspuns, urcă sau coboară și motivul se vede', async () => {
    const engine = new ContextEngine(), a = photo('a');
    const plain = await engine.predict(a);
    expect(plain.topFactors.some(f => f.feature === 'said')).toBe(false);
    writeLikes(said('food'));
    const up = await engine.predict(a);
    writeLikes(said('people'));
    const down = await engine.predict(a);
    expect(up.score).toBeGreaterThan(plain.score);
    expect(down.score).toBeLessThan(plain.score);
    expect(down.topFactors[down.topFactors.length - 1]).toMatchObject({ feature: 'said' });
    // „Din deciziile tale” rămâne despre decizii.
    expect([up.personalDelta, down.personalDelta]).toEqual([0, 0]);
  });

  it('alegerile se numără la felul lor, iar „Înapoi” le scoate din socoteală', async () => {
    const engine = new ContextEngine();
    writeLikes(said('food'));
    for (const [id, keep] of [['a', false], ['b', false], ['c', true]] as const) await engine.recordCorrection({ photoId: id, analysis: photo(id), aiDecision: true, userDecision: keep });
    expect(readLikes()!.seen).toEqual({ food: [1, 2] });
    await engine.unlearn(['c']);
    expect(readLikes()!.seen).toEqual({ food: [0, 2] });
  });

  it('câteva alegeri pe dos bat bifa: mâncarea bifată, dar scoasă mereu, ajunge sub mijloc', async () => {
    const engine = new ContextEngine();
    writeLikes(said('food'));
    const before = (await engine.predict(photo('x'))).score;
    for (let i = 0; i < 8; i++) await engine.recordCorrection({ photoId: `n${i}`, analysis: photo(`n${i}`), aiDecision: true, userDecision: false });
    expect(before).toBeGreaterThan(65);
    expect((await engine.predict(photo('x'))).score).toBeLessThan(50);
  });
});

describe('vorbele nu scot nicio poză', () => {
  it('oamenii și animalele nebifate nu ajung la „Nu păstrez”, nici la nota zero', () => {
    writeLikes(said('food'));
    for (const a of [photo('mia', { faceCount: 1, sceneTags: ['person'], sharpness: 10 }), photo('luca-din-spate', { sceneTags: ['child'], sharpness: 10 }), photo('pisica', { sceneTags: ['cat'], sharpness: 10 })]) {
      expect(decidePhotoStatus(0, a)).toBe('review');
    }
  });

  it('o poză fără nimeni, cu un cusur, pe care doar bifa a coborât-o, e întrebată; una slabă oricum pleacă', () => {
    const blurred = photo('masa', { sharpness: 20, peakSharpness: 20 });
    expect(decidePhotoStatus(40, blurred)).toBe('rejected');
    writeLikes(said('people'));
    expect(decidePhotoStatus(40, blurred)).toBe('review');
    expect(decidePhotoStatus(4, blurred)).toBe('rejected');
    writeLikes(said('food'));
    expect(decidePhotoStatus(40, blurred)).toBe('rejected');
  });

  it('dintr-un moment nu ies pozele de felul bifat', () => {
    const at = new Date(2026, 9, 28, 12).getTime();
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, capturedAt: at + i * 9_000, aiScore: 90 - i, status: 'selected', locked: false, hash: '1100'.repeat(16) }));
    expect(momentChanges(six, 'balanced').size).toBeGreaterThan(0);
    expect(momentChanges(six.map(p => ({ ...p, said: true })), 'balanced').size).toBe(0);
  });
});
