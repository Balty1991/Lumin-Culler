import { describe, expect, it } from 'vitest';
import { pickStory, shotOf, STORY_MAX, storyRhythm } from './storyMotion';
import { flightFrames } from './viewTransition';

const p = (id: string, at: number, o: object = {}) => ({ id, capturedAt: at, importedAt: 0, aiScore: 60, faceCount: 0, personNames: [], ...o }) as never as Parameters<typeof pickStory>[0][number] & { id: string };

describe('regia poveștii', () => {
  it('începe cu poza atinsă, apoi merge în ordinea zilei; o serie apare o dată', () => {
    const list = [p('a', 1), p('b', 2, { groupId: 'g', aiScore: 90 }), p('c', 3, { groupId: 'g' }), p('d', 4), p('e', 0, { aside: 'document' })];
    expect(pickStory(list, 'd').map(x => x.id)).toEqual(['d', 'a', 'b']);
    expect(pickStory(list, 'c').map(x => x.id)).toEqual(['c', 'a', 'd']);
  });

  it('nu trece de plafon și ritmul rămâne privibil', () => {
    expect(pickStory(Array.from({ length: 40 }, (_, i) => p(`x${i}`, i))).length).toBe(STORY_MAX);
    for (const n of [1, 3, 8, STORY_MAX]) {
      const r = storyRhythm(n);
      expect(r).toHaveLength(n);
      expect(Math.min(...r)).toBeGreaterThanOrEqual(2000);
      expect(r.reduce((a, b) => a + b, 0)).toBeLessThan(45_000);
    }
  });

  it('portretul umple ecranul și se apropie de față', () => {
    const s = shotOf({ aspect: 3 / 4, faces: [[.6, .2, .2, .15]] }, 412, 892);
    expect(s.height).toBe(1);
    expect(s.ox).toBeGreaterThan(50);
    expect(s.oy).toBeLessThan(40);
  });

  it('când oamenii nu încap pe tot ecranul, banda se micșorează în loc să taie pe cineva', () => {
    const s = shotOf({ aspect: 4 / 3, faces: [[.05, .3, .12, .2], [.85, .3, .12, .2]] }, 412, 892);
    expect(s.height).toBeCloseTo(412 / (4 / 3) / 892, 2);
    expect(shotOf({ aspect: 4 / 3, faces: [[.4, .3, .12, .2]] }, 412, 892).height).toBeGreaterThan(s.height);
  });
});

describe('drumul pozei', () => {
  it('pleacă din dală și ajunge la mărimea ei, fără turtire pe drum', () => {
    const from = { box: { x: 10, y: 100, w: 100, h: 100 }, img: { x: 10, y: 80, w: 100, h: 140 }, radius: 14 };
    const full = { x: 0, y: 50, w: 400, h: 560 };
    const { frame, inner } = flightFrames(from, { box: full, img: full, radius: 0 }, 400, 560);
    const nums = (k: Keyframe) => String(k.transform).match(/-?[\d.]+(?:e-?\d+)?/g)!.map(Number);
    expect(nums(frame[0])).toEqual([10, 100, 100 / 400, 100 / 560]);
    expect(nums(frame[frame.length - 1])).toEqual([0, 50, 1, 1]);
    for (let i = 0; i < frame.length; i++) {
      const [, , ax, ay] = nums(frame[i]), [, , kx, ky] = nums(inner[i]);
      expect(ax * kx).toBeCloseTo(ay * ky, 6);
    }
  });
});
