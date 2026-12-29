import { describe, it, expect } from 'vitest';
import { keepHabit, momentChanges, splitMoments, keepPerMoment } from './moments';
import type { MomentPhoto } from './moments';

const t0 = new Date(2026, 9, 28, 12, 0).getTime();
/** Aceeași amprentă: cadre aproape identice, dacă testul nu spune altfel. */
const LOOK = '1100'.repeat(16);
const photo = (id: string, minute: number, aiScore: number, status = 'selected', locked = false) =>
  ({ id, capturedAt: t0 + minute * 60_000, aiScore, status, locked, hash: LOOK });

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
    id: `m${n}-${i}`, capturedAt: n * 3_600_000 + i * 10_000, status: i < kept ? 'selected' : 'rejected', aiScore: 60, locked: true, hash: LOOK, ...o
  }));
  const history = (kept: number, o?: Partial<MomentPhoto>) => Array.from({ length: 5 }, (_, n) => chosen(n, 10, kept, o)).flat();
  const fresh = Array.from({ length: 10 }, (_, i): MomentPhoto => ({ id: `n${i}`, capturedAt: 99 * 3_600_000 + i * 10_000, status: 'selected', aiScore: 90 - i, locked: false, hash: LOOK }));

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

describe('același moment, dar altceva în poză', () => {
  /** Un vector pe o direcție: `cos` = cât seamănă cu direcția 0. */
  const clip = (cos: number, axis = 1) => Object.assign(new Array<number>(9).fill(0), { 0: cos, [axis]: Math.sqrt(1 - cos * cos) });
  const far = '0011'.repeat(16);
  const gone = (list: MomentPhoto[], strictness: 'lax' | 'balanced' | 'strict' = 'balanced', o = {}) => [...momentChanges(list, strictness, o).keys()].sort();

  it('peisajul, mâncarea și clădirea din aceleași trei minute rămân toate cum erau', () => {
    const list = [
      { ...photo('munte', 0, 90), clip: clip(1) }, { ...photo('placinta', 1, 80), clip: clip(.6, 2), hash: far },
      { ...photo('castel', 2, 70), clip: clip(.65, 3), hash: far }, { ...photo('cana', 3, 40, 'review'), clip: clip(.55, 4), hash: far }
    ];
    expect(gone(list)).toEqual([]);
    expect(gone(list, 'strict')).toEqual([]);
  });

  it('același munte: cea slabă iese, cea bună doar dacă e aproape copie', () => {
    const list = [
      { ...photo('munte', 0, 90), clip: clip(1) },
      { ...photo('copie', .2, 85), clip: clip(.97) },
      { ...photo('altUnghi', 1, 80), clip: clip(.85), hash: far },
      { ...photo('slaba', 1.5, 45, 'review'), clip: clip(.85), hash: far }
    ];
    expect(gone(list)).toEqual(['copie', 'slaba']);
  });

  it('cine a cerut puține sau a arătat câte păstrează primește tot atâtea din aceeași scenă', () => {
    const list = Array.from({ length: 6 }, (_, i) => ({ ...photo(`m${i}`, i * .5, 90 - i), clip: clip(i ? .85 : 1, i + 1), hash: i % 2 ? far : LOOK }));
    expect(gone(list)).toEqual([]);
    expect(gone(list, 'strict')).toHaveLength(5);
    // Până la 30 de alegeri, nota nu e încă gustul omului: rămâne plafonul, dar tot numai pentru aceeași scenă.
    expect(gone(list, 'balanced', { lessons: 29 })).toHaveLength(4);
    expect(gone(list, 'balanced', { lessons: 30 })).toEqual([]);
    expect(gone(list, 'balanced', { maxPerMoment: 1 })).toHaveLength(5);
    expect(gone(list, 'balanced', { habit: { other: .5 } })).toHaveLength(3);
  });

  it('portretele Miei nu ocupă locul peisajului de lângă ele', () => {
    const mia = [0, .3, .6].map((m, i) => ({ ...photo(`mia${i}`, m, 95 - i), faceCount: 1, priority: true, clip: clip(1) }));
    expect(gone([...mia, { ...photo('plaja', 1, 70), clip: clip(.6, 2), hash: far }])).toEqual([]);
  });

  it('fără vectori încă: eticheta comună ajunge pentru cea slabă, nu și pentru cea bună; fără nicio dovadă, nimic nu iese', () => {
    const LOOKS: Record<string, string> = { a: LOOK, b: far, c: '1010'.repeat(16), d: '0110'.repeat(16) };
    const tagged = (id: string, m: number, score: number, status: string, sceneTags: string[]) => ({ ...photo(id, m, score, status), hash: LOOKS[id], sceneTags });
    expect(gone([tagged('a', 0, 90, 'selected', ['Mountain', 'Sky']), tagged('b', 1, 80, 'selected', ['mountain']), tagged('c', 2, 45, 'review', ['mountain']), tagged('d', 2.5, 44, 'review', ['cake'])])).toEqual(['c']);
    expect(gone([0, 1, 2, 3].map(i => ({ ...photo(`x${i}`, i, 80 - i), hash: undefined })))).toEqual([]);
  });

  it('30.000 de poze și un moment de 3.000: sub două secunde', () => {
    const v = Array.from({ length: 40 }, (_, k) => Array.from({ length: 512 }, (_, j) => Math.sin(j * (k + 1))));
    const list = Array.from({ length: 30_000 }, (_, i): MomentPhoto => ({
      id: `p${i}`, capturedAt: i < 3000 ? i * 5_000 : 1e9 + Math.floor(i / 6) * 3_600_000 + (i % 6) * 20_000, status: i % 3 ? 'selected' : 'review', aiScore: i % 100, locked: false, hash: i % 2 ? far : LOOK, clip: v[i % 40]
    }));
    const from = performance.now();
    momentChanges(list, 'balanced');
    expect(performance.now() - from).toBeLessThan(2000);
  });
});
