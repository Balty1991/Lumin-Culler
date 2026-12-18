/**
 * Copil care zâmbește, în cadru întreg, cu fața mică (Muse val 16, partea C; raportat de Alin cu video:
 * „copil lângă brad, scor 45, nu are un subiect clar”). Fixture-ul vine de pe muse/val-16-fisiere.
 * Corecția C-1 e la producător (focusul nu se judecă sub MIN_FOCUS_JUDGE_FACE_AREA), deci aici se
 * aplică aceeași regulă semnalelor înainte de lanțul real: ContextEngine.predict → decidePhotoStatus.
 */
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import fixture from './kidsFullFrame.eval.fixture.json';
import { contextEngine } from './learning/ContextEngine';
import { decidePhotoStatus } from './photoVerdict';
import { MIN_FOCUS_JUDGE_FACE_AREA } from './subjectProminence';
import { rejectWhyKey } from '../lumin/reasons';
import type { AnalysisRecord } from './db';

type Case = { id: string; analysis: Record<string, unknown>; expectedAfterFix?: { score?: number; status?: string } };
const data = fixture as unknown as { context: { thresholds: { select: number; reject: number }; enrolledPersonCount: number }; cases: Case[] };

function produced(a: Record<string, unknown>): AnalysisRecord {
  const faces = (a.faces as { box: number[] }[] | undefined) ?? [];
  const out = { photoId: 'x', analyzedAt: 1, aiScore: 0, ...a } as unknown as AnalysisRecord & { subjectInFocus?: boolean };
  if (faces.length && Math.max(...faces.map(f => f.box[2] * f.box[3])) < MIN_FOCUS_JUDGE_FACE_AREA) delete out.subjectInFocus;
  return out;
}

describe('copii în cadru întreg (val 16, C-1/C-2)', () => {
  it('statusul după corecție e cel așteptat de Muse, la fiecare caz', async () => {
    // Contextul declarat cere persoane înrolate: init() le numără din bază, deci se pun acolo
    // (Muse val 19, M-1: altfel suita rula fără firul identității).
    await contextEngine.init();
    contextEngine.setEnrolledPersonCount(data.context.enrolledPersonCount);
    for (const c of data.cases) {
      if (!c.expectedAfterFix?.status) continue;
      const a = produced(c.analysis);
      const pr = await contextEngine.predict(a);
      const status = decidePhotoStatus(pr.score, a, { ...data.context.thresholds, adapted: false });
      expect(status, `${c.id} scor ${pr.score}`).toBe(c.expectedAfterFix.status);
    }
  });
  it('C6: o respinsă cu copil zâmbind nu primește „nici subiect, nici moment”', () => {
    const c1 = data.cases.find(c => c.id === 'C1')!;
    const a = c1.analysis as unknown as Parameters<typeof rejectWhyKey>[0];
    expect(rejectWhyKey(a)).not.toBe('lx.day.why.plain');
    expect(rejectWhyKey({ ...a, faceCount: 0, bestSmile: 0, sceneTags: ['tree'], faces: [] } as never)).toBe('lx.day.why.plain');
  });
});
