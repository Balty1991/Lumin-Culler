/** Muse val 19, partea A: somnul, expunerea judecată, omul fără față, ambalajul fotografiat bine. */
import { describe, expect, it } from 'vitest';
import { sleepingSubject } from './sleeping';
import { judgedExposure } from './qualityJudge';
import { decidePhotoStatus, hasNamedDefect } from './photoVerdict';

const base = {
  faceCount: 0, knownFaceCount: 0, sceneTags: [] as string[], textCoverage: 0, sharpness: 80, exposure: 50,
  highlightClipping: 0, shadowClipping: 0, allEyesOpen: false, groupEyesOpenRatio: undefined as number | undefined
};

describe('somnul nu e cusur (D-3)', () => {
  it('bebelușul cu ochii închiși doarme; adultul care clipește nu', () => {
    expect(sleepingSubject({ faceCount: 1, allEyesOpen: false, sceneTags: ['baby'] })).toBe(true);
    expect(sleepingSubject({ faceCount: 1, allEyesOpen: false, sceneTags: ['person'] })).toBe(false);
    expect(sleepingSubject({ faceCount: 1, allEyesOpen: true, sceneTags: ['sleeping'] })).toBe(true);
  });
  it('ochii închiși ai somnului nu sunt defect numit', () => {
    expect(hasNamedDefect({ ...base, faceCount: 1, sceneTags: ['baby'] } as never)).toBe(false);
    expect(hasNamedDefect({ ...base, faceCount: 1, sceneTags: ['person'] } as never)).toBe(true);
  });
});

describe('expunerea judecată cu luminozitatea (D-5)', () => {
  it('orașul noaptea, luminos, nu e subexpus; câmpul aproape negru e cât e de fapt', () => {
    expect(judgedExposure({ exposure: 34, brightLevel: 85, highlightClipping: 0.01 })).toBe(50);
    expect(judgedExposure({ exposure: 22, brightLevel: 8, highlightClipping: 0 })).toBe(8);
    expect(judgedExposure({ exposure: 50 })).toBe(50);
  });
});

describe('poarta de verdict (D-6, D-7)', () => {
  it('omul văzut fără față primește marja de om bun', () => {
    expect(decidePhotoStatus(57, { ...base, sceneTags: ['child', 'winter'] } as never)).toBe('selected');
  });
  it('ambalajul cu text dominant, fotografiat bine, pleacă la „Nu păstrez”', () => {
    expect(decidePhotoStatus(67, { ...base, sceneTags: ['packaging'], textCoverage: 0.3 } as never)).toBe('rejected');
  });
});
