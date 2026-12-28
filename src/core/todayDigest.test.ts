import { describe, expect, it } from 'vitest';
import { dayKeyFor, dayStats, parseLaunchAction, startOfDay } from './todayDigest';

describe('dayStats', () => {
  const now = new Date(2026, 9, 27, 21, 0, 0).getTime();
  const today = startOfDay(now) + 3_600_000;
  const yesterday = startOfDay(now) - 3_600_000;

  it('numără doar pozele de azi, fără documente', () => {
    const s = dayStats([
      { id: 'a', capturedAt: today, status: 'selected' },
      { id: 'b', capturedAt: today, status: 'rejected' },
      { id: 'c', capturedAt: today, status: 'review' },
      { id: 'd', capturedAt: today, status: 'review', aside: 'document' },
      { id: 'e', capturedAt: yesterday, status: 'selected' },
      { id: 'f', status: 'selected' }
    ], now);
    expect(s).toEqual({ total: 3, kept: 1, rejected: 1, reviewIds: ['c'], keptIds: ['a'] });
  });
});

describe('dayKeyFor — ziua pozei in fusul ei', () => {
  it('fara decalaj cunoscut: ziua locala, ca startOfDay', () => {
    const at = new Date(2024, 6, 15, 23, 30).getTime();
    expect(dayKeyFor(at)).toBe(startOfDay(at));
    expect(dayKeyFor(at, undefined)).toBe(startOfDay(at));
  });

  it('o poza de la 23:30 (Tokyo, +09:00) ramane pe 15 iulie, nu sare pe 16 in fusul telefonului', () => {
    // Momentul adevarat: 15 iulie 23:30 la Tokyo = 15 iulie 14:30 UTC.
    const at = Date.UTC(2024, 6, 15, 14, 30);
    const key = dayKeyFor(at, 540);
    const d = new Date(key);
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2024, 6, 15]);
  });

  it('o poza de la 00:30 (New York, -05:00) ramane pe 1 ianuarie, nu cade pe 31 decembrie', () => {
    // 1 ianuarie 00:30 la -05:00 = 1 ianuarie 05:30 UTC.
    const at = Date.UTC(2024, 0, 1, 5, 30);
    const key = dayKeyFor(at, -300);
    const d = new Date(key);
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2024, 0, 1]);
  });
});

describe('parseLaunchAction', () => {
  it('desparte albumul de acțiune și ignoră ce nu cunoaște', () => {
    expect(parseLaunchAction('month_album:2026-12')).toEqual({ action: 'month_album', arg: '2026-12' });
    expect(parseLaunchAction('today')).toEqual({ action: 'today' });
    // Mesajul de duminică: fără ea, atingerea notificării deschidea aplicația și nu făcea nimic.
    expect(parseLaunchAction('review_week')).toEqual({ action: 'review_week' });
    expect(parseLaunchAction('altceva:1')).toBeNull();
    expect(parseLaunchAction(undefined)).toBeNull();
  });
});
