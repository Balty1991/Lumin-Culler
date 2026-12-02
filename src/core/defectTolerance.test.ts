import { describe, expect, it } from 'vitest';
import { MAX_TOLERANCE, toleranceFor } from './defectTolerance';

describe('învățarea din salvări', () => {
  it('o salvare-două nu mișcă pragul', () => {
    expect(toleranceFor({ rescued: 3, confirmed: 0 })).toBe(0);
  });
  it('salvări dese → mai îngăduitor, dar plafonat', () => {
    expect(toleranceFor({ rescued: 10, confirmed: 0 })).toBe(MAX_TOLERANCE);
  });
  it('dacă ștergi mult mai multe decât salvezi, aproape nu se mișcă', () => {
    expect(toleranceFor({ rescued: 4, confirmed: 96 })).toBe(0.02);
  });
});
