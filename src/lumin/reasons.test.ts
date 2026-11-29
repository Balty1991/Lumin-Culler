import { describe, it, expect } from 'vitest';
import { reasonsFor } from './reasons';

describe('reasonsFor', () => {
  it('names the defects first', () => {
    const r = reasonsFor({ sharpness: 20, exposure: 50, faceCount: 1, allEyesOpen: false, bestSmile: 0.9 });
    expect(r.map(x => x.key)).toEqual(['lx.reason.eyesClosed', 'lx.reason.blurry', 'lx.reason.moment']);
  });

  it('praises a clean portrait', () => {
    const r = reasonsFor({ sharpness: 85, exposure: 50, faceCount: 2, allEyesOpen: true, bestSmile: 0.2 });
    expect(r.every(x => x.tone === 'good')).toBe(true);
  });

  it('noaptea cu lumini nu e „întunecată”, iar fundalul topit nu e „mișcată”', () => {
    const night = reasonsFor({ sharpness: 30, exposure: 14, faceCount: 0, allEyesOpen: true, bestSmile: 0, brightLevel: 100, peakSharpness: 80, motionRatio: 0.4 });
    expect(night.map(x => x.key)).not.toContain('lx.reason.dark');
    expect(night.map(x => x.key)).not.toContain('lx.reason.blurry');
    const flat = reasonsFor({ sharpness: 30, exposure: 14, faceCount: 0, allEyesOpen: true, bestSmile: 0, brightLevel: 30 });
    expect(flat.map(x => x.key)).toContain('lx.reason.dark');
  });

  it('aparatul tremurat e „mișcată”', () => {
    const r = reasonsFor({ sharpness: 45, exposure: 50, faceCount: 0, allEyesOpen: true, bestSmile: 0, peakSharpness: 85, motionRatio: 0.05 });
    expect(r.map(x => x.key)).toContain('lx.reason.blurry');
  });
});
