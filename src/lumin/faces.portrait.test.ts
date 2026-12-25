import { describe, expect, it } from 'vitest';
import { portraitScore } from './faces';

const face = (over = {}) => ({ box: [0.4, 0.2, 0.15, 0.15] as [number, number, number, number], smile: 0.1, isBlinking: false, eyeContact: 0.6, mouthOpen: false, eyesOpen: { left: 1, right: 1 }, ...over });

describe('portretul unui om', () => {
  it('nu e poza în care plânge sau are ochii închiși, chiar dacă fața e mai mare acolo', () => {
    const calm = portraitScore(face());
    expect(portraitScore(face({ box: [0, 0, 0.4, 0.4], isBlinking: true }))).toBeLessThan(calm);
    expect(portraitScore(face({ isBlinking: true, mouthOpen: true, emotion: { surprise: 0, negative: 0.6 } }))).toBeLessThan(calm);
    expect(portraitScore(face({ smile: 0.9 }))).toBeGreaterThan(calm);
  });
});
