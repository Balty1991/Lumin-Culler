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
    // Bebelușul care plânge are ochii strânși și gura deschisă: nu doarme (raportat, 24 dec.).
    expect(sleepingSubject({ faceCount: 2, allEyesOpen: false, sceneTags: ['baby'], groupAwkwardRatio: 0.5 })).toBe(false);
    expect(sleepingSubject({ faceCount: 2, allEyesOpen: false, sceneTags: ['baby', 'nap'], faces: [{ isBlinking: false, mouthOpen: true, smile: .9 }, { isBlinking: true, mouthOpen: true, smile: 0 }] })).toBe(false);
    expect(sleepingSubject({ faceCount: 1, allEyesOpen: false, sceneTags: ['baby', 'crying'] })).toBe(false);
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

import { contentNotesOf } from './contentNotes';
import { isMoment } from './momentKind';

describe('fetița cu pisica (raportat cu capturi)', () => {
  const face = { box: [0.45, 0.35, 0.3, 0.35] as [number, number, number, number], smile: 0.05, eyesOpen: { left: 0.9, right: 0.9 }, isBlinking: false };
  it('zâmbetul cu gura închisă, văzut de bucurie sau de eticheta „zâmbet”, nu e „nu zâmbește”', () => {
    expect(contentNotesOf({ faces: [face], faceCount: 1, bestSmile: 0.05 })).toContain('noSmile');
    expect(contentNotesOf({ faces: [face], faceCount: 1, bestSmile: 0.05, joy: 0.6 })).not.toContain('noSmile');
    expect(contentNotesOf({ faces: [face], faceCount: 1, bestSmile: 0.05, sceneTags: ['Smile'] })).not.toContain('noSmile');
  });
  it('un om cu animalul lui e un moment, un animal singur nu', () => {
    expect(isMoment({ faceCount: 1, sceneTags: ['cat'], bestSmile: 0.05 })).toBe(true);
    expect(isMoment({ faceCount: 0, sceneTags: ['cat'] })).toBe(false);
  });
  it('cu marja de moment, scorul 45 fără cusur ajunge la păstrate', () => {
    expect(decidePhotoStatus(45, { ...base, faceCount: 1, allEyesOpen: true, groupEyesOpenRatio: 1, sceneTags: ['cat'] } as never)).toBe('selected');
  });
});
