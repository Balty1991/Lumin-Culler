import { describe, expect, it } from 'vitest';
import { ownVerdict, redecideLibrary, type RedecideItem } from './redecide';
import { FIXED_THRESHOLDS } from './scoreThresholds';
import { previewStrictness } from './strictnessPreview';
import { safeSeriesExtra } from './trustGuard';
import { buildWeeklyReport } from '../lumin/weeklyReport';
import type { AnalysisRecord } from './db';
import type { PhotoView } from '../state/store';

const a = (o: Partial<AnalysisRecord> = {}): AnalysisRecord => ({
  photoId: 'x', faces: [], faceCount: 0, knownFaceCount: 0, strangerCount: 0, bestSmile: 0, allEyesOpen: true,
  sharpness: 85, exposure: 50, sceneType: 'landscape', aiScore: 90, analyzedAt: 1, sceneTags: ['mountain'], ...o
} as AnalysisRecord);

const item = (id: string, o: Partial<RedecideItem['record']> = {}, an: Partial<AnalysisRecord> = {}, locked = false): RedecideItem =>
  ({ record: { id, status: 'review', aiDecided: true, groupId: '', dHash: 'f0f0f0f0f0f0f0f0', ...o }, analysis: a(an), locked });

describe('redecideLibrary', () => {
  it('lasă documentele și capturile „de decis”, oricât de mic e scorul', () => {
    const out = redecideLibrary([item('doc', { aside: 'document' }, { aiScore: 3, sceneTags: [], textCoverage: 0.5 })], FIXED_THRESHOLDS);
    expect(out.size).toBe(0);
  });

  it('dintr-o serie rămâne un singur cadru păstrat', () => {
    const out = redecideLibrary(['a', 'b', 'c'].map((id, i) => item(id, { groupId: 'g', status: 'selected' }, { aiScore: 95 - i })), FIXED_THRESHOLDS);
    expect(out.get('a')).toBeUndefined();
    expect(out.get('b')).toBe('rejected');
    expect(out.get('c')).toBe('rejected');
  });

  it('cadrul cu mai mulți oameni decât cel păstrat nu e scos, ci întrebat', () => {
    const out = redecideLibrary([
      item('a', { groupId: 'g' }, { aiScore: 95, faceCount: 1 }),
      item('b', { groupId: 'g' }, { aiScore: 72, faceCount: 2 })
    ], FIXED_THRESHOLDS);
    expect(out.get('a')).toBe('selected');
    expect(out.get('b') ?? 'review').toBe('review');
  });

  it('la scoruri apropiate câștigă cadrul cu mai mulți oameni (aceeași alegere ca gruparea)', () => {
    const out = redecideLibrary([
      item('a', { groupId: 'g' }, { aiScore: 95, faceCount: 1 }),
      item('b', { groupId: 'g' }, { aiScore: 90, faceCount: 2 })
    ], FIXED_THRESHOLDS);
    expect(out.get('b')).toBe('selected');
    expect(out.get('a')).not.toBe('selected');
  });

  it('o serie în care omul a păstrat deja un cadru nu se mai atinge', () => {
    const out = redecideLibrary([
      item('a', { groupId: 'g', status: 'selected', aiDecided: false }, { aiScore: 40 }, true),
      item('b', { groupId: 'g', status: 'rejected' }, { aiScore: 99 })
    ], FIXED_THRESHOLDS);
    expect(out.size).toBe(0);
  });
});

describe('propunerile de ștergere din serii (trustGuard.safeSeriesExtra)', () => {
  const v = (id: string, o: Partial<PhotoView>): PhotoView => ({
    id, fileName: id, importedAt: 0, capturedAt: Date.now() - 3_600_000, status: 'review', aiScore: 50, groupId: 'g',
    mediaUri: 'content://' + id, dHash: 'f0f0f0f0f0f0f0f0', faceCount: 1, personNames: [], sizeBytes: 10, ...o
  } as unknown as PhotoView);

  it('nu propune cadrul cu alt om, lăsat „de decis” de regula seriei', () => {
    const best = v('best', { status: 'selected', aiScore: 90 });
    const other = v('other', { faceCount: 2 });
    const dupe = v('dupe', {});
    expect(safeSeriesExtra(other, best)).toBe(false);
    expect(safeSeriesExtra(dupe, best)).toBe(true);
    const report = buildWeeklyReport([best, other, dupe]);
    expect(report.photos.map(p => p.id)).toEqual(['dupe']);
  });

  it('nu propune cadrul cu o persoană numită care lipsește din cel păstrat', () => {
    const best = v('best', { status: 'selected', personNames: ['Ana'] });
    expect(safeSeriesExtra(v('mia', { personNames: ['Mia'] }), best)).toBe(false);
  });
});

describe('verdictul pozei singure, calculat pe felii', () => {
  it('dă exact aceleași schimbări ca dintr-o bucată, fără analiza întreagă la pozele fără serie', () => {
    const list = [
      item('x', { status: 'selected' }, { aiScore: 5, sharpness: 4 }), item('y', {}, { aiScore: 92 }), item('doc', { aside: 'document' }, { aiScore: 3 }),
      item('om', { status: 'rejected', aiDecided: false }, { aiScore: 95 }, true), item('necitit', { status: 'selected' }, { aiScore: 5, facesPending: true }),
      item('a', { groupId: 'g', status: 'selected' }, { aiScore: 95 }), item('b', { groupId: 'g', status: 'selected' }, { aiScore: 91 })
    ];
    const sliced = list.map(it => ({ ...it, own: ownVerdict(it, FIXED_THRESHOLDS), analysis: it.record.groupId ? it.analysis : a({ aiScore: 0 }) }));
    const whole = redecideLibrary(list, FIXED_THRESHOLDS);
    expect(whole.size).toBeGreaterThan(1);
    expect([...redecideLibrary(sliced, FIXED_THRESHOLDS)]).toEqual([...whole]);
  });
});

describe('nota ținută în bază și ce a spus omul la „Ce păstrezi de obicei?”', () => {
  const blurred = { sharpness: 20, peakSharpness: 20, sceneTags: ['food'] };
  const status = (said: number) => redecideLibrary([item('masa', {}, { ...blurred, aiScore: 9, aiFactors: said ? [{ feature: 'said', contribution: said }] : [] })], FIXED_THRESHOLDS).get('masa') ?? 'review';

  it('scăderea din bifă se scoate cu cât a fost atunci, nu cu cât ar fi acum', () => {
    // Bifele s-au uitat ori au pălit de atunci: nota mică a rămas, deci și motivul ei.
    localStorage.clear();
    expect(status(-2.5)).toBe('review');
    expect(status(0)).toBe('rejected');
  });

  it('previzualizarea severității numără la fel', () => {
    localStorage.clear();
    const p = { ...a({ ...blurred, aiScore: 9, aiFactors: [{ feature: 'said', contribution: -2.5 }] }), id: 'masa', status: 'review', aiDecided: true } as unknown as PhotoView;
    expect(previewStrictness([p], FIXED_THRESHOLDS, 'balanced')).toMatchObject({ rejected: 0, review: 1 });
  });
});
