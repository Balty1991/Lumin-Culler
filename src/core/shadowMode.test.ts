import { describe, expect, it } from 'vitest';
import {
  computeShadowProposals, emptyShadowState, pruneShadowProposals, recordShadowVerdict, shadowProgress,
  type ShadowPhotoInput
} from './shadowMode';

const DAY = 86_400_000;
const NOW = 1_700_000_000_000;

const photo = (id: string, over: Partial<ShadowPhotoInput> = {}): ShadowPhotoInput => ({
  id, dHash: 'h', sizeBytes: 1000, fileName: `${id}.jpg`, importedAt: NOW - 10 * DAY,
  status: 'pending', ...over
});

describe('computeShadowProposals — duplicate exacte', () => {
  it('propune copiile în plus, cu păstratul și locul eliberat', () => {
    const photos = [photo('a'), photo('b'), photo('c', { dHash: 'alt' })];
    const s = computeShadowProposals(emptyShadowState(), photos, NOW);
    expect(s.proposals).toHaveLength(1);
    expect(s.proposals[0].category).toBe('exactDuplicates');
    expect(s.proposals[0].photoIds).toEqual(['b']);
    expect(s.proposals[0].keeperId).toBe('a');
    expect(s.proposals[0].wastedBytes).toBe(1000);
  });

  it('aceeași propunere nu se regenerează la recalculare, nici după verdict', () => {
    const photos = [photo('a'), photo('b')];
    let s = computeShadowProposals(emptyShadowState(), photos, NOW);
    s = computeShadowProposals(s, photos, NOW + DAY);
    expect(s.proposals).toHaveLength(1);
    s = recordShadowVerdict(s, s.proposals[0].id, true, NOW + DAY);
    expect(s.proposals).toHaveLength(0);
    s = computeShadowProposals(s, photos, NOW + 2 * DAY);
    expect(s.proposals).toHaveLength(0);
  });

  it('copiile deja respinse de om nu intră în propunere', () => {
    const photos = [photo('a'), photo('b', { status: 'rejected' })];
    const s = computeShadowProposals(emptyShadowState(), photos, NOW);
    expect(s.proposals).toHaveLength(0);
  });
});

describe('computeShadowProposals — capturi vechi', () => {
  it('propune capturile nedecise mai vechi de 90 de zile, într-un singur lot', () => {
    const photos = [
      photo('s1', { aside: 'screenshot', dHash: 'x1', capturedAt: NOW - 100 * DAY }),
      photo('s2', { aside: 'screenshot', dHash: 'x2', capturedAt: NOW - 200 * DAY }),
      photo('s3', { aside: 'screenshot', dHash: 'x3', capturedAt: NOW - 10 * DAY }),
      photo('s4', { aside: 'screenshot', dHash: 'x4', capturedAt: NOW - 100 * DAY, status: 'selected' })
    ];
    const s = computeShadowProposals(emptyShadowState(), photos, NOW);
    const shot = s.proposals.find(p => p.category === 'oldScreenshots');
    expect(shot?.photoIds).toEqual(['s1', 's2']);
  });
});

describe('capturi vechi — loturi fără repetare', () => {
  it('o captură care trece de 90 de zile vine singură, nu cu lotul deja arătat (răspuns sau nu)', () => {
    const shot = (id: string, age: number) => photo(id, { aside: 'screenshot', dHash: `x${id}`, capturedAt: NOW - age * DAY });
    let s = computeShadowProposals(emptyShadowState(), [shot('s1', 100), shot('s2', 89)], NOW);
    const first = s.proposals.find(p => p.category === 'oldScreenshots')!;
    expect(first.photoIds).toEqual(['s1']);
    s = recordShadowVerdict(s, first.id, false, NOW);
    // a doua zi, s2 a trecut de 90 de zile: lotul nou are doar s2
    s = computeShadowProposals(s, [shot('s1', 101), shot('s2', 91)], NOW + 2 * DAY);
    const lots = s.proposals.filter(p => p.category === 'oldScreenshots');
    expect(lots.map(l => l.photoIds)).toEqual([['s2']]);
  });
});

describe('pruneShadowProposals', () => {
  it('scoate fără verdict propunerile cu poze șterse între timp', () => {
    let s = computeShadowProposals(emptyShadowState(), [photo('a'), photo('b')], NOW);
    expect(pruneShadowProposals(s, new Set(['a', 'b'])).proposals).toHaveLength(1);
    s = pruneShadowProposals(s, new Set(['a']));
    expect(s.proposals).toHaveLength(0);
    expect(s.stats.exactDuplicates.agreed + s.stats.exactDuplicates.disagreed).toBe(0);
  });
});

describe('recordShadowVerdict + shadowProgress', () => {
  it('verdictul crește statistica categoriei și acordul se calculează din ultimele verdicte', () => {
    let s = computeShadowProposals(emptyShadowState(), [photo('a'), photo('b')], NOW);
    s = recordShadowVerdict(s, s.proposals[0].id, false, NOW);
    expect(s.stats.exactDuplicates.disagreed).toBe(1);
    const p = shadowProgress(s.stats.exactDuplicates, NOW + 20 * DAY);
    expect(p.decisions).toBe(1);
    expect(p.days).toBe(20);
    expect(p.agreement).toBeNull(); // sub 10 verdicte, procentul ar minți
    expect(p.ready).toBe(false);
  });

  it('pragul umbrei: 14 zile, 50 de decizii, acord ≥95%', () => {
    let stats = { agreed: 0, disagreed: 0, recent: [] as boolean[], firstVerdictAt: NOW };
    for (let i = 0; i < 49; i++) stats = { ...stats, agreed: stats.agreed + 1, recent: [...stats.recent, true] };
    expect(shadowProgress(stats, NOW + 14 * DAY).ready).toBe(false); // 49 < 50
    stats = { ...stats, agreed: stats.agreed + 1, recent: [...stats.recent, true] };
    expect(shadowProgress(stats, NOW + 14 * DAY).ready).toBe(true);
    const worse = { ...stats, recent: [...stats.recent.slice(1), false, false, false] };
    expect(shadowProgress(worse, NOW + 14 * DAY).agreement).toBe(94);
    expect(shadowProgress(worse, NOW + 14 * DAY).ready).toBe(false);
  });
});

import { shadowProgress as sp2, recordAutoUndone, RECENT_AGREEMENT_FLOOR } from './shadowMode';
describe('frânele pilotului (Muse val 6, W7-1/W7-2)', () => {
  it('10 dezacorduri la rând după 95 de acorduri: coada cade sub 80%', () => {
    const recent = [...Array(85).fill(true), ...Array(10).fill(false)] as boolean[];
    const p = sp2({ agreed: 85, disagreed: 10, recent, firstVerdictAt: 0 }, 30 * 86_400_000);
    expect(p.agreement).toBeGreaterThanOrEqual(89);
    expect(p.recentAgreement!).toBeLessThan(RECENT_AGREEMENT_FLOOR);
  });
  it('anularea unei fapte a pilotului se numără ca dezacord', () => {
    const state = { proposals: [], stats: { series: { agreed: 50, disagreed: 0, recent: Array(50).fill(true), firstVerdictAt: 1 } }, lastRunAt: 0 } as never;
    const next = recordAutoUndone(state, 'series' as never, 2) as unknown as { stats: Record<string, { disagreed: number; recent: boolean[] }> };
    expect(next.stats.series.disagreed).toBe(1);
    expect(next.stats.series.recent[next.stats.series.recent.length - 1]).toBe(false);
  });
});
