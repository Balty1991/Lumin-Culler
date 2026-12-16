import { describe, it, expect } from 'vitest';
import { faceCropRect } from './FaceCropThumb';

describe('decupajul feței (raportat: la selfie-ul în doi se vedeau ambele fețe)', () => {
  it('selfie în doi: pătratul rămâne pe fața din dreapta, nu cuprinde fața din stânga', () => {
    // Două fețe mari, una lângă alta; cea din dreapta: x 0,52..0,92.
    const r = faceCropRect([0.52, 0.2, 0.4, 0.5], 1000, 750);
    const faceCenter = (0.52 + 0.2) * 1000;
    expect(r.x + r.side / 2).toBeCloseTo(faceCenter, -1);
    expect(r.x).toBeGreaterThan(0.45 * 1000); // fața din stânga se termină pe la 0,48
  });
  it('pătratul nu iese din poză', () => {
    const r = faceCropRect([0.9, 0.9, 0.2, 0.2], 400, 300);
    expect(r.x + r.side).toBeLessThanOrEqual(400);
    expect(r.y + r.side).toBeLessThanOrEqual(300);
    expect(r.x).toBeGreaterThanOrEqual(0);
  });
});
