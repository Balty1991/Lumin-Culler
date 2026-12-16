/** Muse val 6, W1-1: o poză fără om VĂZUT nu e respinsă peste pragul de jos fără un cusur numit. */
import { describe, it, expect } from 'vitest';
import { decidePhotoStatus } from './photoVerdict';
import type { AnalysisRecord } from './db';

const a = (o: Partial<AnalysisRecord>): AnalysisRecord => ({
  photoId: 'x', faces: [], faceCount: 0, knownFaceCount: 0, strangerCount: 0, bestSmile: 0,
  allEyesOpen: true, sharpness: 48, exposure: 45, sceneType: 'other', aiScore: 50, analyzedAt: 1, sceneTags: [], ...o
} as AnalysisRecord);

describe('oamenii nevăzuți de detector (W1-1)', () => {
  it('scanare veche, fără față detectată și fără cusur: „de decis”, nu „Nu păstrez”', () => {
    for (const score of [44, 49, 50, 64]) expect(decidePhotoStatus(score, a({ aiScore: score }))).not.toBe('rejected');
  });
  it('sub pragul de jos, poza fără subiect pleacă în continuare', () => {
    expect(decidePhotoStatus(8, a({ aiScore: 8 }))).toBe('rejected');
  });
  it('cu un cusur numit (mișcată tare), poza fără oameni pleacă', () => {
    expect(decidePhotoStatus(44, a({ aiScore: 44, sharpness: 6 }))).toBe('rejected');
  });
});
