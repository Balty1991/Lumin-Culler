import { describe, it, expect } from 'vitest';
import { keepHabit, momentChanges, splitMoments, keepPerMoment } from './moments';
import type { MomentPhoto } from './moments';

const t0 = new Date(2026, 9, 28, 12, 0).getTime();
const photo = (id: string, minute: number, aiScore: number, status = 'selected', locked = false) =>
  ({ id, capturedAt: t0 + minute * 60_000, aiScore, status, locked });

describe('moments', () => {
  it('keeps the best 2 of 9 near shots on balanced', () => {
    const nine = Array.from({ length: 9 }, (_, i) => photo(`p${i}`, i * 0.2, 90 - i));
    const changes = momentChanges(nine, 'balanced');
    expect(changes.size).toBe(7);
    expect(changes.has('p0')).toBe(false);
    expect(changes.has('p1')).toBe(false);
  });

  it('splits moments on a gap and leaves small moments alone', () => {
    const list = [photo('a', 0, 80), photo('b', 1, 70), photo('c', 30, 60)];
    expect(splitMoments(list).map(m => m.length)).toEqual([2, 1]);
    expect(momentChanges(list, 'strict').size).toBe(0);
  });

  it('never touches user decisions and counts user keeps first', () => {
    const list = [photo('u', 0, 50, 'selected', true), photo('a', 0.5, 95), photo('b', 1, 90), photo('r', 1.2, 40, 'review')];
    const changes = momentChanges(list, 'strict');
    expect(changes.has('u')).toBe(false);
    expect([...changes.keys()].sort()).toEqual(['a', 'b', 'r']);
  });

  it('scales the quota with strictness', () => {
    expect(keepPerMoment(9, 'strict')).toBe(1);
    expect(keepPerMoment(9, 'balanced')).toBe(2);
    expect(keepPerMoment(9, 'lax')).toBe(3);
  });

  it('keeps one more frame and puts favourite people first', () => {
    const nine = Array.from({ length: 9 }, (_, i) => ({ ...photo(`p${i}`, i * 0.2, 90 - i), priority: i === 8 }));
    const changes = momentChanges(nine, 'balanced', { priorityBonus: 1 });
    expect(changes.size).toBe(6);
    expect(changes.has('p8')).toBe(false);
  });

  it('seller mode keeps only the sharpest frame', () => {
    const list = [
      { ...photo('a', 0, 95), sharpness: 40 },
      { ...photo('b', 0.5, 80), sharpness: 90 },
      { ...photo('c', 1, 70), sharpness: 60 }
    ];
    const changes = momentChanges(list, 'lax', { maxPerMoment: 1, rankBy: 'sharpness' });
    expect([...changes.keys()].sort()).toEqual(['a', 'c']);
  });

  it('never throws out photos with people by time alone, not even with closed eyes', () => {
    // Același moment nu înseamnă aceiași oameni: dublurile cu ochii închiși le scoate regula
    // seriilor (core/seriesVerdict.ts), cu plasa de siguranță din core/trustGuard.ts.
    const list = [
      { ...photo('a', 0, 95), faceCount: 4, allEyesOpen: false },
      { ...photo('b', 0.3, 82), faceCount: 4, allEyesOpen: true },
      { ...photo('c', 0.6, 90), faceCount: 4, allEyesOpen: false }
    ];
    expect(momentChanges(list, 'strict').size).toBe(0);
  });

  it('never throws out photos with an animal by time alone', () => {
    const list = [0, 0.5, 1, 1.5].map((m, i) => ({ ...photo('d' + i, m, 90 - i), pet: true }));
    expect(momentChanges(list, 'strict').size).toBe(0);
  });

  it('nu aruncă după oră nici oamenii fără față găsită (copilul din spate, cu glugă)', () => {
    const list = [0, 0.5, 1, 1.5].map((m, i) => ({ ...photo('o' + i, m, 90 - i, 'review'), faceCount: 0, people: true }));
    expect(momentChanges(list, 'strict').size).toBe(0);
  });
});

describe('câte păstrează omul', () => {
  /** Un moment ales de om: `size` poze, primele `kept` păstrate. */
  const chosen = (n: number, size: number, kept: number, o: Partial<MomentPhoto> = {}): MomentPhoto[] => Array.from({ length: size }, (_, i) => ({
    id: `m${n}-${i}`, capturedAt: n * 3_600_000 + i * 10_000, status: i < kept ? 'selected' : 'rejected', aiScore: 60, locked: true, ...o
  }));
  const history = (kept: number, o?: Partial<MomentPhoto>) => Array.from({ length: 5 }, (_, n) => chosen(n, 10, kept, o)).flat();
  const fresh = Array.from({ length: 10 }, (_, i): MomentPhoto => ({ id: `n${i}`, capturedAt: 99 * 3_600_000 + i * 10_000, status: 'selected', aiScore: 90 - i, locked: false }));

  it('cine păstrează 5 din 10 rămâne cu 5, nu cu 2', () => {
    const all = [...history(5), ...fresh];
    const habit = keepHabit(all, 'balanced');
    expect(habit).toEqual({ other: .5 });
    expect(momentChanges(all, 'balanced').size).toBe(8);
    expect(momentChanges(all, 'balanced', { habit }).size).toBe(5);
  });
  it('mai strict decât regula: cel mult o poză în minus, niciodată zero', () => {
    const habit = keepHabit(history(1), 'balanced');
    expect(momentChanges([...history(1), ...fresh], 'balanced', { habit }).size).toBe(9);
  });
  it('fără destule momente, sau dacă regula nimerește la fel, nu schimbă nimic', () => {
    expect(keepHabit(history(5).slice(0, 40), 'balanced')).toEqual({});
    expect(keepHabit(history(2), 'balanced')).toEqual({});
    // Un moment lăsat pe jumătate la AI nu spune câte vrea omul.
    expect(keepHabit(history(5).map((p, i) => (i % 10 ? p : { ...p, locked: false })), 'balanced')).toEqual({});
  });
  it('cei dragi și restul se învață separat', () => {
    expect(keepHabit([...history(5, { faceCount: 1 }), ...fresh], 'balanced')).toEqual({ life: .5 });
  });
});
