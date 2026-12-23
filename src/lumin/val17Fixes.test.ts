import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../core/entitlement', async orig => ({ ...(await orig<typeof import('../core/entitlement')>()), isPremiumFeatureLocked: () => true }));
import { minuteBatch } from './minuteBatch';
import { markPostponed, postponedToday, unmarkPostponed } from './postponed';
import { useStore, sampleOnlyLibrary, settleFreeCleanup, takeFreeMonthlyCleanup } from '../state/store';
import type { PhotoView } from '../state/store';

const DAY = 86_400_000;
const now = new Date(2026, 11, 17, 12).getTime();
const photo = (id: string, daysAgo: number, status = 'review'): PhotoView =>
  ({ id, status, capturedAt: now - daysAgo * DAY, importedAt: 1 } as unknown as PhotoView);

beforeEach(() => { localStorage.clear(); });

describe('„Revin mâine” ține ce spune (Muse val 17, C-3)', () => {
  it('poza amânată azi nu intră iar în lotul minutului din aceeași zi; mâine da', () => {
    const photos = [photo('a', 3), photo('b', 4, 'candidate'), photo('c', 5)];
    markPostponed('b', now);
    expect(minuteBatch(photos, now).ids).toEqual(['a', 'c']);
    expect(minuteBatch(photos, now + DAY).ids).toEqual(['a', 'b', 'c']);
  });
  it('„Înapoi” anulează amânarea', () => {
    markPostponed('b', now);
    unmarkPostponed('b', now);
    expect(postponedToday(now).has('b')).toBe(false);
  });
});

describe('curățenia de probă pe eșantion (Muse val 17, D1)', () => {
  it('pe eșantion, o ștergere reușită nu consumă luna gratuită', () => {
    localStorage.setItem('cp.sample.done', '1');
    expect(sampleOnlyLibrary()).toBe(true);
    expect(useStore.getState().gatePremium('cleanup')).toBe(false); // gratuită, armată
    settleFreeCleanup(40);
    expect(takeFreeMonthlyCleanup()).toBe(true);
  });
  it('fără eșantion, aceeași ștergere consumă luna (comportamentul de azi)', () => {
    expect(useStore.getState().gatePremium('cleanup')).toBe(false);
    settleFreeCleanup(40);
    expect(takeFreeMonthlyCleanup()).toBe(false);
  });
  it('o curățenie mică (sub 20) sau anulată nu consumă luna', () => {
    for (const n of [0, 1, 19]) {
      expect(useStore.getState().gatePremium('cleanup')).toBe(false);
      settleFreeCleanup(n);
      expect(takeFreeMonthlyCleanup()).toBe(true);
    }
    expect(useStore.getState().gatePremium('cleanup')).toBe(false);
    settleFreeCleanup(20);
    expect(takeFreeMonthlyCleanup()).toBe(false);
  });
  it('după citirea întreagă, consumul lunii rămâne cel de azi', () => {
    localStorage.setItem('cp.sample.done', '1');
    localStorage.setItem('cp.sample.full', '1');
    expect(sampleOnlyLibrary()).toBe(false);
  });
});
