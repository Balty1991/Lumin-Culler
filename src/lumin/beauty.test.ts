import { describe, expect, it } from 'vitest';
import { beautyScore, blurry, byShow, eyesShut, frameOf } from './beauty';

describe('beautyScore', () => {
  it('fără model de gust: scorul estetic', () => {
    expect(beautyScore({ aesthetic: 6, aiScore: 50 })).toBe(6);
    expect(beautyScore({ aiScore: 60 })).toBe(5);
  });
  it('gustul omului mută ordinea', () => {
    const liked = beautyScore({ aesthetic: 5.5, aiScore: 0, tasteP: 0.95 });
    const pretty = beautyScore({ aesthetic: 6.2, aiScore: 0, tasteP: 0.2 });
    expect(liked).toBeGreaterThan(pretty);
  });
});

describe('cusururile coboară poza peste tot unde se alege o copertă', () => {
  const eyes = (closedMain: number) => ({ closed: closedMain, closedMain, openSure: true, closedSure: true, facing: 0, smiling: 0, crying: 0, gaping: 0, mouthShut: false });
  it('mișcata cu nota cea mai mare pierde în fața celei clare', () => {
    const cake = { aiScore: 78, sharpness: 100, faceCount: 1, faceEdge: 0.22, frameEdge: 0.22 }, moved = { aiScore: 92, sharpness: 100, faceCount: 1, faceEdge: 0.08, frameEdge: 0.09 };
    expect(blurry(moved)).toBe(true);
    expect(beautyScore(cake)).toBeGreaterThan(beautyScore(moved));
    expect([moved, cake].sort(byShow)[0]).toBe(cake);
  });
  it('în grup, un singur om cu ochii închiși ajunge ca să câștige celălalt cadru al seriei', () => {
    const good = { aiScore: 81, aesthetic: 5.6, faceCount: 4, allEyesOpen: true, reading: eyes(0), status: 'selected' };
    const dad = { ...good, aiScore: 88, aesthetic: 6.4, reading: eyes(1) };
    expect(beautyScore(good)).toBeGreaterThan(beautyScore(dad));
    expect(frameOf([dad, good])).toBe(good);
    expect(frameOf([dad, { ...good, status: 'review' }])).toBe(dad);
  });
  it('un bebeluș care doarme nu e o greșeală', () => {
    expect(eyesShut({ aiScore: 60, faceCount: 1, allEyesOpen: false, reading: eyes(1), sceneTags: ['Baby', 'Crib'] })).toBe(false);
  });
});
