import { describe, it, expect } from 'vitest';
import { freeCleanupStatus, freeCleanupMonthKey, firstOfNextMonth } from './freeCleanupStatus';

describe('freeCleanupMonthKey — formatul din store.ts (luna fără zero în față)', () => {
  it('decembrie 2026 → „2026-12", ianuarie 2026 → „2026-1"', () => {
    expect(freeCleanupMonthKey(new Date(2026, 11, 12))).toBe('2026-12');
    expect(freeCleanupMonthKey(new Date(2026, 0, 5))).toBe('2026-1');
  });
});

describe('freeCleanupStatus', () => {
  const now = new Date(2026, 11, 12, 15, 30); // 12 decembrie 2026, după-amiaza

  it('folosită luna aceasta → folosită, se reface pe 1 ale lunii viitoare', () => {
    const s = freeCleanupStatus('2026-12', now);
    expect(s.state).toBe('used');
    if (s.state !== 'used') throw new Error('stare greșită');
    expect(s.refreshOn.getFullYear()).toBe(2027);
    expect(s.refreshOn.getMonth()).toBe(0);
    expect(s.refreshOn.getDate()).toBe(1);
    expect(s.refreshOn.getHours()).toBe(0);
  });

  it('nefolosită vreodată (nimic stocat) → disponibilă', () => {
    expect(freeCleanupStatus(null, now)).toEqual({ state: 'available' });
  });

  it('folosită luna trecută → disponibilă din nou', () => {
    expect(freeCleanupStatus('2026-11', now)).toEqual({ state: 'available' });
  });

  it('folosită într-o lună veche sau valoare străină → disponibilă (poarta compară doar luna curentă)', () => {
    expect(freeCleanupStatus('2025-3', now)).toEqual({ state: 'available' });
    expect(freeCleanupStatus('orice-altceva', now)).toEqual({ state: 'available' });
  });

  it('folosită în decembrie → refacerea trece în anul următor, pe 1 ianuarie', () => {
    const s = freeCleanupStatus('2026-12', new Date(2026, 11, 31, 23, 59));
    if (s.state !== 'used') throw new Error('stare greșită');
    expect(s.refreshOn).toEqual(new Date(2027, 0, 1));
  });
});

describe('firstOfNextMonth', () => {
  it('din orice zi a lunii → 1 ale lunii următoare, miezul nopții locale', () => {
    expect(firstOfNextMonth(new Date(2026, 4, 1))).toEqual(new Date(2026, 5, 1));
    expect(firstOfNextMonth(new Date(2026, 4, 31, 23, 59))).toEqual(new Date(2026, 5, 1));
  });
});
