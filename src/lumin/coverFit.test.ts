import { describe, expect, it } from 'vitest';
import { coverHeight } from './coverFit';

describe('coperta lunii lasă loc scării de timp', () => {
  it('se termină deasupra ei (măsurile telefonului din filmare)', () => {
    const top = 257, pill = 679, h = coverHeight(top, pill)!;
    expect(top + h).toBeLessThan(pill);
    expect(coverHeight(202, 602)).toBe(386);
  });
  it('textul mare: înălțimea e în px măriți; fără loc, rămâne cum e', () => {
    expect(268 + coverHeight(268, 562, 1.3)! * 1.3).toBeLessThan(562);
    expect(coverHeight(520, 602)).toBeNull();
    expect(coverHeight(100, 900)).toBe(520);
  });
});
