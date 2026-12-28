import 'fake-indexeddb/auto';
import { appendFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { db, type AnalysisRecord, type PhotoRecord } from '../core/db';
import { contextEngine } from '../core/learning/ContextEngine';
import { readTasteModel } from '../core/learning/personalTaste';
import { recordPersonDecision } from '../core/personTaste';
import { peopleInFrame } from '../core/contentNotes';
import { hasLife } from '../core/life';
import { decidePhotoStatus } from '../core/photoVerdict';
import { PILOT_MIDPOINT } from '../core/pilot';
import { toView, useStore } from '../state/store';
import { blindPool } from './blindTest';
import { trainAndApplyTaste } from './tasteApply';
import { chooses, LIFE, makeGallery, makeWorld, MIX, PEOPLE, rng, type SimPhoto } from './tasteSim';
import { aiWouldKeep } from './lookData';
import { MIN_LESSONS, holdRejectsUntilTrained, holdUntilLearned, keepBestOfDays, protectNamedPeople, redecideIfJustTrained, typicalTrainingSample } from './trainingGate';
import { recordTwinDecision } from './twin';

const env = (k: string, or: string) => process.env[k] ?? or;
const SEEDS = env('SIM_SEEDS', '1').split(',').map(Number);
const WHO = env('SIM_WHO', Object.keys(PEOPLE).join(',')).split(',');
const STEPS = env('SIM_STEPS', '0,60').split(',').map(Number);
Object.assign(MIX, JSON.parse(env('SIM_MIX', '{}')));
const POOL = 300, TEST = 200, DAY0 = Date.UTC(2026, 0, 5);

/** Pozele noi intră ca la citirea galeriei: notă, verdict, apoi plasele și gustul, toate funcțiile reale. */
async function importAll(list: readonly SimPhoto[]): Promise<void> {
  const recs: PhotoRecord[] = [], ans: AnalysisRecord[] = [];
  for (const p of list) {
    const pr = await contextEngine.predict(p.analysis);
    ans.push({ ...p.analysis, aiScore: pr.score, aiFactors: pr.topFactors, aiUncertainty: pr.uncertainty, aiPersonalDelta: pr.personalDelta });
    recs.push({ ...p.record, status: decidePhotoStatus(pr.score, p.analysis), aiDecided: true });
  }
  await db.photos.bulkPut(recs); await db.analyses.bulkPut(ans);
  useStore.setState(s => ({ photos: [...s.photos, ...recs.map((r, i) => toView(r, ans[i]))] }));
  const ids = recs.map(r => r.id);
  await useStore.getState().applyMoments();
  await holdRejectsUntilTrained(ids); await holdUntilLearned(ids);
  await protectNamedPeople(); await keepBestOfDays();
  await trainAndApplyTaste();
}

interface Tally { n: number; hit: number; wrongKeep: number; wrongDrop: number; firm: number; firmHit: number; firmWrongKeep: number; firmWrongDrop: number; lifeDropped: number; lifeUnseen: number; keeps: number; score: number; lifeHit: number; life: number }
function measure(test: readonly SimPhoto[], want: (typeof PEOPLE)[string]): Tally {
  const views = new Map(useStore.getState().photos.map(p => [p.id, p]));
  const lean = new Map(blindPool(test.map(p => views.get(p.record.id)!)).map(x => [x.id, x]));
  const t: Tally = { n: 0, hit: 0, wrongKeep: 0, wrongDrop: 0, firm: 0, firmHit: 0, firmWrongKeep: 0, firmWrongDrop: 0, lifeDropped: 0, lifeUnseen: 0, keeps: 0, score: 0, lifeHit: 0, life: 0 };
  for (const p of test) {
    const v = views.get(p.record.id)!, x = lean.get(p.record.id)!, keep = want(p.truth) > 0, life = LIFE.has(p.truth.kind);
    t.n++; t.keeps += +keep; t.life += +life;
    if (x.aiKeep === keep) { t.hit++; t.lifeHit += +life; } else if (x.aiKeep) t.wrongKeep++; else t.wrongDrop++;
    t.score += +((v.aiScore >= PILOT_MIDPOINT) === keep);
    if (x.firm) { t.firm++; if (x.aiKeep === keep) t.firmHit++; else if (x.aiKeep) t.firmWrongKeep++; else t.firmWrongDrop++; }
    // Văzută de aplicație ca om sau animal (regula sfântă) / viață pe care nici etichetele, nici CLIP n-au văzut-o.
    if (v.status === 'rejected' && (hasLife(v) || peopleInFrame(p.analysis))) t.lifeDropped++;
    else if (v.status === 'rejected' && life) t.lifeUnseen++;
  }
  return t;
}

async function live(who: string, seed: number): Promise<Record<string, unknown>[]> {
  const want = PEOPLE[who], world = makeWorld(seed), r = rng(seed * 31 + 7), out: Record<string, unknown>[] = [];
  vi.spyOn(Math, 'random').mockImplementation(rng(seed * 17 + 3));
  localStorage.clear();
  await Promise.all(db.tables.map(t => t.clear()));
  useStore.setState({ photos: [], collections: [], history: [], locale: 'ro' } as never);
  await contextEngine.reload();
  contextEngine.setEnrolledPersonCount(3);
  const pool = makeGallery(world, seed * 101, POOL, 'a', DAY0), test = makeGallery(world, seed * 101 + 50, TEST, 't', DAY0 + 200 * 86_400_000);
  const truth = new Map(pool.map(p => [p.record.id, p.truth]));
  await importAll(pool);
  let done = 0;
  for (const step of STEPS) {
    while (done < step) {
      // Pachete de câte 10, alese de aplicație (poze tipice), hotărâte de om, apoi ce face aplicația la închiderea pachetului.
      const ids = (await typicalTrainingSample(useStore.getState().photos, 10)).slice(0, step - done);
      if (!ids.length) break;
      for (const id of ids) {
        const p = useStore.getState().photos.find(x => x.id === id)!, keep = chooses(want(truth.get(id)!), r);
        const aiKeep = aiWouldKeep(p);
        await useStore.getState().setStatus(id, keep ? 'selected' : 'rejected');
        recordPersonDecision(p.personNames, keep);
        recordTwinDecision(aiKeep, keep, { id, score: p.aiScore });
        done++;
      }
      if (done >= MIN_LESSONS) await redecideIfJustTrained();
      await trainAndApplyTaste();
    }
    const before = useStore.getState().photos, saved = await db.photos.toArray();
    await importAll(test);
    const model = readTasteModel();
    out.push({ who, seed, step, done, ...measure(test, want), cv: model?.accuracy, mn: model?.n });
    // Pozele de probă dispar cu tot cu ce au mișcat ele: omul nu le-a văzut.
    await db.photos.clear(); await db.photos.bulkPut(saved); await db.analyses.bulkDelete(test.map(p => p.record.id));
    useStore.setState({ photos: before });
  }
  return out;
}

afterEach(() => vi.restoreAllMocks());

/**
 * Rulare mare: SIM_SEEDS=101,102 SIM_STEPS=0,10,30,60,120 SIM_OUT=/cale/rezultate.jsonl npx vitest run --dir src tasteSim
 * (SIM_WHO = doar unii oameni, SIM_MIX = alt amestec de vectori). Implicit: o galerie, la 0 și la 60 de alegeri.
 */
it('cât de repede alege ca oameni cu gusturi diferite', async () => {
  const all: Record<string, unknown>[] = [];
  for (const seed of SEEDS) for (const who of WHO) all.push(...await live(who, seed));
  if (process.env.SIM_OUT) appendFileSync(process.env.SIM_OUT, all.map(x => JSON.stringify(x)).join('\n') + '\n');
  // Regula sfântă: pozele cu oameni sau animale nu sunt scoase niciodată singure.
  expect(all.reduce((s, x) => s + (x.lifeDropped as number), 0)).toBe(0);
  if (process.env.SIM_SEEDS || process.env.SIM_WHO || process.env.SIM_STEPS) return;
  const agreed = (step: number) => { const l = all.filter(x => x.step === step); return l.reduce((s, x) => s + (x.hit as number), 0) / l.reduce((s, x) => s + (x.n as number), 0); };
  console.log(`acord pe poze nevăzute: ${(100 * agreed(0)).toFixed(1)}% la început, ${(100 * agreed(60)).toFixed(1)}% după 60 de alegeri`);
  expect(agreed(60)).toBeGreaterThan(agreed(0) + 0.1);
  expect(agreed(60)).toBeGreaterThan(0.7);
}, 3_600_000);
