/** R3-2 (raport Muse val 1): o plată PENDING finalizată în afara aplicației
 *  aprinde Pro la revenirea în prim-plan, fără repornire la rece. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const statusMock = vi.fn();
vi.mock('./billing', () => ({
  isBillingAvailable: () => true,
  queryPremiumStatusAnswer: () => statusMock(),
  queryPremiumPriceAnswer: async () => ({ answered: true, price: '9,99 lei' })
}));

import { isPremium, refreshEntitlementOnResume, watchEntitlementOnResume } from './entitlement';

describe('reîntrebarea la revenire', () => {
  beforeEach(() => { localStorage.clear(); statusMock.mockReset(); });

  it('plata finalizată între timp aprinde Pro la revenire', async () => {
    statusMock.mockResolvedValue({ answered: true, active: true });
    expect(isPremium()).toBe(false);
    expect(await refreshEntitlementOnResume(1_000_000)).toBe(true);
    expect(isPremium()).toBe(true);
  });

  it('nu întreabă Play de mai multe ori în 30 de secunde', async () => {
    statusMock.mockResolvedValue({ answered: true, active: false });
    expect(await refreshEntitlementOnResume(5_000_000)).toBe(true);
    expect(await refreshEntitlementOnResume(5_010_000)).toBe(false);
    expect(await refreshEntitlementOnResume(5_031_000)).toBe(true);
  });

  it('ascultă revenirea în prim-plan', async () => {
    statusMock.mockResolvedValue({ answered: true, active: true });
    watchEntitlementOnResume();
    vi.useFakeTimers({ now: 9_000_000, toFake: ['Date'] });
    try {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.waitFor(() => expect(statusMock).toHaveBeenCalled());
    } finally { vi.useRealTimers(); }
  });
});

import { markPaymentPending, paymentPending, takePendingResolved, refreshEntitlement } from './entitlement';
describe('plata PENDING încheiată în afara aplicației (Muse val 3, T6-2)', () => {
  it('se ține minte, iar la aprinderea Pro anunțul vine o singură dată', async () => {
    localStorage.clear(); statusMock.mockReset();
    markPaymentPending();
    expect(paymentPending()).toBe(true);
    statusMock.mockResolvedValue({ answered: true, active: true });
    await refreshEntitlement();
    expect(paymentPending()).toBe(false);
    expect(takePendingResolved()).toBe(true);
    expect(takePendingResolved()).toBe(false);
  });
});

import { scheduleTrialReminder } from '../lumin/trialReminder';
describe('proba anulată de om (Muse val 5, V2-2)', () => {
  it('nu se mai reînnoiește: mementoul „începe plata” nu se mai programează', async () => {
    localStorage.clear(); statusMock.mockReset();
    statusMock.mockResolvedValue({ answered: true, active: true, autoRenewing: false });
    await refreshEntitlement();
    const now = Date.now();
    expect(scheduleTrialReminder({ title: 't', body: 'b' }, now, [{ at: now, event: 'trial_started', source: 'x', days: 7 }])).toBeNull();
    statusMock.mockResolvedValue({ answered: true, active: true, autoRenewing: true });
    await refreshEntitlement();
    expect(scheduleTrialReminder({ title: 't', body: 'b' }, now, [{ at: now, event: 'trial_started', source: 'x', days: 7 }])).not.toBeNull();
  });
});

import { premiumLostAt } from './entitlement';
describe('pierderea accesului: anulare vs plată picată (Muse val 5, V5-2)', () => {
  it('o anulare ajunsă la capăt nu arată cardul de plată', async () => {
    localStorage.clear(); statusMock.mockReset();
    statusMock.mockResolvedValue({ answered: true, active: true, autoRenewing: false });
    await refreshEntitlement();
    statusMock.mockResolvedValue({ answered: true, active: false });
    await refreshEntitlement();
    expect(premiumLostAt()).toBeNull();
  });
  it('un abonament care se reînnoia și cade: cardul apare', async () => {
    localStorage.clear(); statusMock.mockReset();
    statusMock.mockResolvedValue({ answered: true, active: true, autoRenewing: true });
    await refreshEntitlement();
    statusMock.mockResolvedValue({ answered: true, active: false });
    await refreshEntitlement();
    expect(premiumLostAt()).not.toBeNull();
  });
});
