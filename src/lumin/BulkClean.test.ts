import { describe, it, expect } from 'vitest';
import { matchClean, parseCleanCommand } from './BulkClean';
import type { PhotoView } from '../state/store';

describe('parseCleanCommand', () => {
  it('capturi mai vechi de o lună', () => {
    expect(parseCleanCommand('Șterge capturile mai vechi de o lună')).toEqual({ kinds: ['screenshot'], months: 1 });
  });
  it('mișcate și întunecate de anul trecut', () => {
    const r = parseCleanCommand('pozele mișcate și întunecate de anul trecut');
    expect(r.kinds).toEqual(['blurry', 'dark']);
    expect(r.months).toBe(12);
  });
  it('documente mai vechi de 6 luni', () => {
    expect(parseCleanCommand('bonurile și documentele mai vechi de 6 luni')).toEqual({ kinds: ['document'], months: 6 });
  });
  it('fără nimic recunoscut', () => {
    expect(parseCleanCommand('fă ceva').kinds).toEqual([]);
  });
});

describe('matchClean: ce ajunge la coș ca „neclară” / „întunecată”', () => {
  const now = Date.UTC(2026, 10, 1);
  const photo = (o: Partial<PhotoView>): PhotoView => ({
    id: 'p', fileName: 'p.jpg', importedAt: 0, status: 'review', rating: 0, aiScore: 30, sceneType: 'landscape', contextKey: 'x',
    faceCount: 0, knownFaceCount: 0, strangerCount: 0, bestSmile: 0, allEyesOpen: true, sharpness: 50, exposure: 50,
    ruleOfThirds: 0.5, headroom: 0.5, aiFactors: [], personNames: [], personMatches: [], mediaUri: 'content://p', capturedAt: now - 400 * 86_400_000,
    ...o
  }) as PhotoView;

  it('un peisaj neted (cer, ceață) nu e „neclar”; unul chiar neclar, da', () => {
    expect(matchClean(photo({ sharpness: 32 }), 'blurry', 0, now)).toBe(false);
    expect(matchClean(photo({ sharpness: 8 }), 'blurry', 0, now)).toBe(true);
  });

  it('noaptea nu e „neclară” și nici „întunecată” cât luminile sunt aprinse', () => {
    const night = { sharpness: 18, exposure: 12, brightLevel: 100, highlightClipping: 0.01, peakSharpness: 70, motionRatio: 0.4 };
    expect(matchClean(photo(night), 'blurry', 0, now)).toBe(false);
    expect(matchClean(photo(night), 'dark', 0, now)).toBe(false);
    // un cadru negru (din buzunar) rămâne „întunecat”
    expect(matchClean(photo({ sharpness: 3, exposure: 2, brightLevel: 3 }), 'dark', 0, now)).toBe(true);
  });

  it('subiectul clar pe fundal topit nu e „neclar”', () => {
    expect(matchClean(photo({ sharpness: 12, peakSharpness: 70, motionRatio: 0.35 }), 'blurry', 0, now)).toBe(false);
    expect(matchClean(photo({ sharpness: 20, subjectInFocus: true }), 'blurry', 0, now)).toBe(false);
  });

  it('aparatul tremurat ajunge la „neclare”, deși muchiile pe o direcție par clare', () => {
    expect(matchClean(photo({ sharpness: 38, peakSharpness: 80, motionRatio: 0.06 }), 'blurry', 0, now)).toBe(true);
  });
});
