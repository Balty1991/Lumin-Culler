import { describe, expect, it } from 'vitest';
import { firstWeekDue } from './FirstWeekCard';

const DAY = 86_400_000;
describe('prima săptămână (Muse val 18, C3)', () => {
  it('apare abia după 7 zile de la prima poză adusă', () => {
    const now = 100 * DAY;
    expect(firstWeekDue([], now)).toBe(false);
    expect(firstWeekDue([now - 6 * DAY, now - DAY], now)).toBe(false);
    expect(firstWeekDue([now - 7 * DAY, now - DAY], now)).toBe(true);
  });
});
