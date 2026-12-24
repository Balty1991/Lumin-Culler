import { describe, expect, it } from 'vitest';
import { sortCount } from './sortCount';

describe('numărul spus înainte = cel din sortare', () => {
  it('cadrele aduse din serie nu cresc totalul', () => {
    const asked = Array.from({ length: 10 }, (_, i) => `p${i}`);
    const queue = ['x0', ...asked.slice(0, 5), 'x1', 'x2', ...asked.slice(5)];
    const seen = queue.map((_, i) => sortCount(asked, queue, i));
    expect(new Set(seen.map(s => s.total))).toEqual(new Set([10]));
    expect(seen[0].at).toBe(1);
    expect(seen[seen.length - 1]).toEqual({ at: 10, total: 10 });
    expect(seen.every((s, i) => i === 0 || s.at >= seen[i - 1].at)).toBe(true);
  });
  it('pachet reluat, doar cu vecini', () => { expect(sortCount(['a'], ['b', 'c'], 1)).toEqual({ at: 2, total: 2 }); });
});
