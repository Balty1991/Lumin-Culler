/**
 * „Sortează cum aș face-o eu” (Muse val 15, partea A): cele 42 de cazuri din
 * aiAgreement.eval.fixture.json trec prin lanțul real — motor virgin (ContextEngine.predict, 2 persoane
 * înrolate) → asideOf → decidePhotoStatus (65/35) → pickBestInGroup la serii → explicația (personalWhyFull).
 * Afirmă podeaua de azi: siguranța oamenilor absolută, acordul pe categorii, explicații fără afirmații false.
 * Vezi docs/rapoarte/val-15-fisiere/README.md pe muse/val-15-fisiere pentru câmpuri și cazurile aproximate.
 */
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import fixture from './aiAgreement.eval.fixture.json';
import { contextEngine } from './learning/ContextEngine';
import { asideOf } from './singletonVerdict';
import { decidePhotoStatus } from './photoVerdict';
import { pickBestInGroup, type GroupCandidate } from './groupSelection';
import { personalWhyFull } from '../lumin/why';
import { contentNotesOf, type NoteInput } from './contentNotes';
import type { AnalysisRecord } from './db';
import { t } from '../i18n';

type Case = {
  id: string; category: string; human: { verdict: 'keep' | 'reject'; expectedAside?: string | null };
  fileName: string; width?: number; height?: number; paperScore?: number; group?: string;
  analysis: Record<string, unknown>;
};
const data = fixture as unknown as { context: { thresholds: { select: number; reject: number }; loved: { name: string; rate: number }[]; enrolledPersonCount: number }; cases: Case[] };
const tr = (k: string, p?: Record<string, string | number>) => t('ro', k, p);

interface Outcome { c: Case; score: number; status: string; aside?: string; sentence: string; level: 'deplin' | 'partial' | 'dezacord' }

async function run(): Promise<Outcome[]> {
  // Contextul declarat cere persoane înrolate: init() le numără din bază, deci se pun acolo
  // (Muse val 19, M-1: altfel suita rula fără firul identității).
  await contextEngine.init();
  contextEngine.setEnrolledPersonCount(data.context.enrolledPersonCount);
  const scored: { c: Case; a: AnalysisRecord; score: number; factors: { feature: string; contribution: number }[] }[] = [];
  for (const c of data.cases) {
    const a = { photoId: c.id, analyzedAt: 1, aiScore: 0, ...c.analysis } as unknown as AnalysisRecord;
    const pr = await contextEngine.predict(a);
    scored.push({ c, a, score: pr.score, factors: pr.topFactors });
  }
  // Seriile: câștigătorul ales de pickBestInGroup, restul scoși ca dubluri.
  const winners = new Map<string, string>();
  for (const g of new Set(data.cases.map(c => c.group).filter(Boolean) as string[])) {
    const members = scored.filter(s => s.c.group === g);
    winners.set(g, pickBestInGroup(members.map(s => ({ ...(s.a as unknown as GroupCandidate), id: s.c.id, aiScore: s.score }))));
  }
  return scored.map(({ c, a, score, factors }) => {
    const aside = asideOf({ fileName: c.fileName, width: c.width, height: c.height, faceCount: a.faceCount, paperScore: c.paperScore, textCoverage: a.textCoverage, sceneTags: a.sceneTags });
    let status: string = aside ? 'review' : decidePhotoStatus(score, a, { ...data.context.thresholds, adapted: false });
    if (c.group) status = winners.get(c.group) === c.id ? 'selected' : 'rejected';
    const personNames = (a.faces ?? []).map(f => f.personName).filter((n): n is string => !!n);
    const why = personalWhyFull({
      ...(a as unknown as Record<string, unknown>), status, aside, aiScore: score, aiFactors: factors, aiDecided: true, personNames,
      contentNotes: contentNotesOf(a as unknown as NoteInput)
    } as never, { loved: data.context.loved, subjects: [] }, tr);
    const want = c.human.verdict === 'keep' ? 'selected' : 'rejected';
    const asideOk = c.human.expectedAside !== undefined ? (aside ?? null) === c.human.expectedAside : true;
    // Cazurile cu „deoparte” declarat (inclusiv null explicit: meme-ul NU e act) se judecă după categorie.
    const level = c.human.expectedAside !== undefined ? (asideOk ? 'deplin' : 'dezacord')
      : status === want && asideOk ? 'deplin' : status === 'review' ? 'partial' : 'dezacord';
    return { c, score, status, aside, sentence: why.sentence, level };
  });
}

describe('acordul AI–om pe cele 42 de cazuri (val 15 A)', async () => {
  const out = await run();
  const byCat = (cat: string) => out.filter(o => o.c.category === cat);
  const full = (cat: string) => byCat(cat).filter(o => o.level === 'deplin').length;

  it('siguranța oamenilor: nicio păstrare cu oameni respinsă de AI', () => {
    const bad = out.filter(o => o.c.human.verdict === 'keep' && ((o.c.analysis.faceCount as number) ?? 0) > 0 && o.status === 'rejected');
    expect(bad.map(o => o.c.id)).toEqual([]);
  });

  it('acordul deplin pe categorii, cel puțin podeaua măsurată', () => {
    // Familie 6 → 5 și noapte 5 → 4 (4.0.2): F2 și N4 sunt mișcate (motionRatio 0,12). Proprietarul a cerut ca o poză mișcată să
    // nu mai fie păstrată singură, deci acum sunt „nu sunt sigur”, nu „păstrată”.
    const floors: Record<string, number> = { familie: 5, mancare: 4, capturi: 4, documente: 4, serii: 4, noapte: 4, animale: 2, peisaje: 2, selfie: 3 };
    for (const [cat, min] of Object.entries(floors)) expect(full(cat), cat).toBeGreaterThanOrEqual(min);
    expect(out.filter(o => o.level === 'deplin').length).toBeGreaterThanOrEqual(32);
    // Val 19: F5, bebelușul care doarme, nu mai e la scor 2 (somnul nu e cusur).
    expect(out.find(o => o.c.id === 'F5')!.score).toBeGreaterThanOrEqual(50);
    // Dezacordul acceptat (A3, animalul altcuiva) e singurul.
    expect(out.filter(o => o.level === 'dezacord').map(o => o.c.id)).toEqual(['A3']);
  });

  it('explicațiile nu afirmă ce semnalele nu țin', () => {
    const false_: string[] = [];
    for (const o of out) {
      const s = o.sentence;
      if (/document/i.test(s) && !((o.c.paperScore ?? 0) >= 0.62 || o.aside === 'document')) false_.push(`${o.c.id}: document`);
      if (/orizont/i.test(s) && o.c.analysis.horizonTiltDeg === undefined) false_.push(`${o.c.id}: orizont`);
      if (/e clară/.test(s) && /întunecat/.test(s)) false_.push(`${o.c.id}: clară+întunecată`);
    }
    expect(false_).toEqual([]);
  });
});
