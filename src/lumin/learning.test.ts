import { describe, expect, it } from 'vitest';
import { learningFrom, learningLine } from './learning';
import { ro } from '../i18n/ro';

const tr = (k: string, v: Record<string, string | number> = {}) => String((ro as Record<string, string>)[k] ?? `!${k}!`).replace(/\{(\w+)\}/g, (_, n) => String(v[n === 'countDe' ? 'count' : n] ?? ''));

describe('o singură progresie', () => {
  it('numărul scade mereu, iar procentul apare doar la capăt', () => {
    let last = 99;
    for (let n = 0; n <= 45; n++) {
      // Întâi alegeri la sortare, apoi verificări la poze nesigure: fiecare e o alegere.
      const l = learningFrom({ lessons: n, pilotMissing: Math.max(0, 15 - Math.max(0, n - 30)), percent: 83 });
      expect(l.left).toBeLessThanOrEqual(last); last = l.left;
      expect(l.done + l.left).toBe(l.need);
      expect(l.percent === null).toBe(l.left > 0);
    }
    expect(last).toBe(0);
  });
  it('fără Pilot, doar cele 30; cu el, lipsa mai mare, nu suma', () => {
    expect(learningFrom({ lessons: 23, pilotMissing: 0, percent: 83 })).toMatchObject({ goal: 'sort', left: 7 });
    expect(learningFrom({ lessons: 23, pilotMissing: 4, percent: 83 }).left).toBe(7);
    expect(learningFrom({ lessons: 40, pilotMissing: 4, percent: 83 })).toMatchObject({ goal: 'unsure', left: 4 });
  });
  it('spus la fel', () => {
    expect(learningLine(learningFrom({ lessons: 23, pilotMissing: 4, percent: 83 }), tr)).toBe('Încă 7 alegeri de-ale tale și sortez singur.');
    expect(learningLine(learningFrom({ lessons: 40, pilotMissing: 0, percent: 83 }), tr)).toBe('Aleg ca tine în 83% din cazuri');
  });
});
