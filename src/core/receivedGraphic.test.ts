import { describe, expect, it } from 'vitest';
import type { AnalysisRecord } from './db';
import { decidePhotoStatus, receivedGraphic } from './photoVerdict';
import { clipPaper } from './singletonVerdict';

/** Gluma cu o față în ea se aprobă singură? Nu: te întreb. Poza familiei de pe WhatsApp rămâne. */
const base = {
  photoId: 'm', faces: [], faceCount: 1, knownFaceCount: 0, strangerCount: 1, bestSmile: 0.6, allEyesOpen: true, groupEyesOpenRatio: 1,
  sharpness: 99, exposure: 54, sceneType: 'portrait', aiScore: 0, analyzedAt: 1, sceneTags: ['Cat', 'meme']
} as unknown as AnalysisRecord;

describe('glume și felicitări', () => {
  it('cu o față în ea: „de decis”, la orice scor, niciodată scoasă', () => {
    for (const score of [97, 60, 5]) expect(decidePhotoStatus(score, base)).toBe('review');
    expect(decidePhotoStatus(5, { ...base, faceCount: 0 })).toBe('review');
  });

  it('nu atinge pozele familiei: fără etichetă, cu cineva cunoscut sau făcute cu aparatul', () => {
    expect(decidePhotoStatus(97, { ...base, sceneTags: ['Child'] })).toBe('selected');
    expect(receivedGraphic({ ...base, knownFaceCount: 1 })).toBe(false);
    expect(receivedGraphic({ ...base, cameraMake: 'Xiaomi' })).toBe(false);
  });

  it('bonul văzut de CLIP merge la Deoparte doar cu un al doilea martor și fără oameni', () => {
    const receipt = { faceCount: 0, sceneTags: ['receipt'] };
    expect(clipPaper(receipt, [])).toBe(false);
    expect(clipPaper(receipt, ['Paper'])).toBe(true);
    expect(clipPaper({ ...receipt, textCoverage: 0.08 }, [])).toBe(true);
    expect(clipPaper({ ...receipt, faceCount: 1, textCoverage: 0.2 }, ['Paper'])).toBe(false);
  });
});
