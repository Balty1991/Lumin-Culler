import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import fixture from './edgeQuality.eval.fixture.json';
import type { AnalysisRecord } from './db';
import { contextEngine } from './learning/ContextEngine';
import { decidePhotoStatus } from './photoVerdict';
import { steady } from '../lumin/beauty';
import { cameraShake, judgedSharpness, softEdges, unsureEdges, type QualitySignals } from './qualityJudge';

/**
 * Pozele mișcate trecute drept clare: 153 de poze clare și stricări controlate ale lor, prin nota și
 * decizia REALĂ din aplicație, cu și fără marginile măsurate (core/edgeDetail.ts). Tabelul iese în log.
 * Greșeala gravă e o poză bună cu oameni la „Nu păstrez”: trebuie să rămână zero.
 */
const { columns, rows } = fixture as unknown as { columns: string[]; rows: (string | number | boolean | null)[][] };
type Row = Record<string, number> & { set: string; variant: string };
const data = rows.map(r => Object.fromEntries(r.flatMap((v, i) => (v === null ? [] : [[columns[i], v]]))) as Row);

const outcomes: { set: string; variant: string; people: boolean; before: string; after: string }[] = [];
await contextEngine.init();
for (const r of data) {
  const people = r.faceCount > 0;
  const base = {
    ...r, photoId: 'x', knownFaceCount: 0, strangerCount: r.faceCount, bestSmile: people ? 0.5 : 0, allEyesOpen: true,
    faces: Array.from({ length: r.faceCount }, () => ({ box: [0.3, 0.2, 0.25, 0.25], faceScore: 1, smile: 0.5, eyesOpen: { left: 0.9, right: 0.9 }, isBlinking: false })),
    sceneType: people ? 'portrait' : 'landscape', sceneTags: people ? ['child'] : ['food'], cameraMake: 'X', iso: 200,
    compositionScore: 0.5, colorHarmonyScore: 0.7, aiScore: 0, analyzedAt: 1, ...(people ? { groupEyesOpenRatio: 1, groupSmileRatio: 1 } : {})
  } as unknown as AnalysisRecord;
  const decide = async (a: AnalysisRecord) => decidePhotoStatus((await contextEngine.predict(a)).score, a);
  outcomes.push({
    set: r.set, variant: r.variant, people,
    before: await decide({ ...base, faceEdge: undefined, faceEdgeFine: undefined, faceStreak: undefined, frameEdge: undefined, sweepEdge: undefined, sweepStreak: undefined }),
    after: await decide(base)
  });
}
const share = (set: string, variant: string, people: boolean, when: 'before' | 'after', status: string) => {
  const list = outcomes.filter(o => o.set === set && o.variant === variant && o.people === people);
  return list.filter(o => o[when] === status).length / list.length;
};
const CLEAR = ['orig', 'wa', 'fog', 'nightnoise'];
const MOVED = ['submot', 'mot12', 'mot20', 'nightmot', 'def8'];

describe('marginile măsurate, pe poze clare și stricate controlat', () => {
  it('tabelul, ca să se vadă în log', () => {
    const table = ['reglaj', 'proba'].flatMap(set => [...CLEAR, ...MOVED].map(v => ({
      set, varianta: v,
      ...Object.fromEntries((['before', 'after'] as const).flatMap(w => (['selected', 'rejected'] as const).map(s => [`oameni ${w} ${s}`, `${Math.round(share(set, v, true, w, s) * 100)}%`])))
    })));
    console.table(table);
    expect(table).toHaveLength(18);
  });

  it('nicio poză cu oameni nu ajunge la „Nu păstrez”, clară sau nu', () => {
    expect(outcomes.filter(o => o.people && o.after === 'rejected')).toEqual([]);
  });

  it('pozele clare cu oameni rămân păstrate', () => {
    for (const set of ['reglaj', 'proba']) for (const v of ['orig', 'wa']) expect(share(set, v, true, 'after', 'selected'), `${set} ${v}`).toBeGreaterThanOrEqual(0.95);
  });

  it('pozele mișcate cu oameni nu se mai aprobă singure', () => {
    for (const set of ['reglaj', 'proba']) {
      expect(share(set, 'mot20', true, 'before', 'selected')).toBeGreaterThan(0.85);
      for (const v of ['submot', 'mot12', 'mot20', 'def8']) expect(share(set, v, true, 'after', 'selected'), `${set} ${v}`).toBeLessThanOrEqual(0.05);
      expect(share(set, 'nightmot', true, 'after', 'selected')).toBeLessThanOrEqual(0.25);
    }
  });

  it('fără oameni, pozele clare nu sunt respinse mai des decât înainte', () => {
    for (const v of CLEAR) for (const set of ['reglaj', 'proba']) {
      expect(share(set, v, false, 'after', 'rejected'), `${set} ${v}`).toBeLessThanOrEqual(share(set, v, false, 'before', 'rejected'));
    }
  });
});

describe('claritatea pe poze reale, etichetate cu ochiul', () => {
  const of = (set: string, variant: string) => data.filter(r => r.set === set && r.variant === variant && r.faceEdge !== undefined) as unknown as QualitySignals[];
  const blurry = (l: QualitySignals[]) => l.filter(x => softEdges(x) || cameraShake(x)).length;
  it('o poză clară cu un om nu e numită neclară (era 24 din 242)', () => {
    const l = of('real', 'clara');
    expect(l).toHaveLength(242);
    expect(l.filter(softEdges).length).toBeLessThanOrEqual(5);
    expect(blurry(l)).toBeLessThanOrEqual(8);
    expect(l.filter(unsureEdges).length).toBeLessThanOrEqual(25);
  });
  it('stricate controlat, cele chiar mișcate se văd', () => {
    console.table(['reglaj', 'proba', 'real-stricat'].flatMap(s => [...CLEAR, 'mot6', 'def4', ...MOVED].map(v => ({ s, v, neclare: blurry(of(s, v)), nuStiu: of(s, v).filter(unsureEdges).length, din: of(s, v).length }))));
    for (const s of ['reglaj', 'proba', 'real-stricat']) {
      for (const [v, min] of [['mot12', .78], ['mot20', .95], ['def8', .95]] as const) expect(blurry(of(s, v)) / of(s, v).length, `${s} ${v}`).toBeGreaterThanOrEqual(min);
      expect(blurry(of(s, 'orig')) / of(s, 'orig').length, s).toBeLessThanOrEqual(.02);
    }
    console.log('real', ['clara', 'disc', 'moale'].map(v => `${v}: neclare ${blurry(of('real', v))}, nu stiu ${of('real', v).filter(unsureEdges).length}, din ${of('real', v).length}`).join(' | '));
  });
});

it('poza mișcată pe care o vezi pe miniatură nu e păstrată singură; vecinele ei clare rămân clare', () => {
  // Raportat: doi copii pe canapea, mișcați, „Păstrată: toți au ochii deschiși”, mare în galerie. Cifra veche era 59–100.
  const of = (variant: string) => data.filter(r => r.set === 'proba-telefon' && r.variant === variant) as unknown as (QualitySignals & { image: number })[];
  const moved = of('miscata');
  expect(moved).toHaveLength(4);
  for (const m of moved) {
    expect(softEdges(m) || cameraShake(m), String(m.image)).toBe(true);
    expect(steady({ aiScore: 96, ...m, sceneTags: undefined }), String(m.image)).toBe(false);
  }
  expect(of('clara').filter(x => softEdges(x) || cameraShake(x))).toEqual([]);
});

it('cu o față măsurată, cifra veche a cadrului nu mai spune „neclară” (era 20 din 242 de poze reale clare)', () => {
  const l = data.filter(r => r.set === 'real' && r.variant === 'clara') as unknown as QualitySignals[];
  expect(l.filter(x => judgedSharpness(x) < 40 || softEdges(x) || cameraShake(x)).length).toBeLessThanOrEqual(6);
  // Mod portret: fața netedă, hainele ascuțite, fundalul topit.
  const portrait = { faceCount: 2, sharpness: 24, exposure: 45, motionRatio: .45, subjectInFocus: true, faceEdge: .15, faceEdgeFine: .11, faceStreak: .86, frameEdge: .6 };
  expect(softEdges(portrait)).toBe(false);
  expect(judgedSharpness(portrait)).toBeGreaterThanOrEqual(40);
  expect(softEdges({ ...portrait, frameEdge: .2 })).toBe(true);
});
