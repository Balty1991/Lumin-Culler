import { beforeEach, describe, expect, it, vi } from 'vitest';
import { claimPaywall, logPaywall, purchaseEvent, readPaywallLog, resetPaywallSession } from './paywallMoment';

describe('paywall contextual', () => {
  beforeEach(() => {
    localStorage.clear();
    resetPaywallSession();
  });

  it('permite o singură ofertă pe zi și pe sesiune', () => {
    const now = Date.parse('2026-11-09T12:00:00Z');
    expect(claimPaywall(now)).toBe(true);
    expect(claimPaywall(now + 1000)).toBe(false);
    resetPaywallSession();
    expect(claimPaywall(now + 2000)).toBe(false);
    expect(claimPaywall(now + 26 * 60 * 60 * 1000)).toBe(true);
  });

  it('jurnalul rămâne pe telefon și recunoaște doar produsele reale', () => {
    logPaywall('paywall_shown', 'cleanup_done', 1);
    logPaywall('paywall_dismissed', 'cleanup_done', 2);
    expect(readPaywallLog().map(e => e.event)).toEqual(['paywall_dismissed', 'paywall_shown']);
    expect(purchaseEvent('lumin_premium_yearly')).toBe('purchase_yearly');
    expect(purchaseEvent('lumin_premium_monthly')).toBe('purchase_monthly');
    expect(purchaseEvent('cherrypic_pro_forever')).toBe('purchase_lifetime');
    expect(purchaseEvent('weekly')).toBeNull();
  });
});

describe('pâlnia pe săptămâni (audit 11 dec.)', () => {
  it('numără evenimentele pe săptămâna ISO și le pune în rezumat', async () => {
    localStorage.clear();
    const { logPaywall, readFunnel, funnelReport, isoWeek } = await import('./paywallMoment');
    const t = new Date(2026, 11, 10, 12).getTime();
    expect(isoWeek(t)).toBe('2026-W50');
    expect(isoWeek(new Date(2026, 0, 1).getTime())).toBe('2026-W01');
    logPaywall('paywall_shown', 'menu', t);
    logPaywall('paywall_shown', 'menu', t);
    logPaywall('trial_started', 'lumin_premium_yearly', t, 7);
    logPaywall('purchase_yearly', 'lumin_premium_yearly', t);
    const w = readFunnel();
    expect(w).toEqual([{ week: '2026-W50', paywall_shown: 2, trial_started: 1, purchase_yearly: 1 }]);
    const report = funnelReport('3.6.4');
    expect(report).toContain('2026-W50,0,0,0,2,0,1,0,1,0,0,0');
    expect(report).not.toMatch(/menu|lumin_premium/);
  });

  it('activările se numără o singură dată, în săptămâna lor', async () => {
    localStorage.clear();
    const { markActivation, readFunnel } = await import('./paywallMoment');
    const t = new Date(2026, 11, 10, 12).getTime();
    markActivation('first_import', t);
    markActivation('first_import', t + 1000);
    markActivation('first_sort', t);
    expect(readFunnel()).toEqual([{ week: '2026-W50', first_import: 1, first_sort: 1 }]);
  });

  it('o numărătoare picată nu pune steagul: evenimentul se numără data viitoare (S10-7)', async () => {
    localStorage.clear();
    const { markActivation, readFunnel } = await import('./paywallMoment');
    const t = new Date(2026, 11, 10, 12).getTime();
    const orig = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === 'cp.funnel.v1') throw new Error('QuotaExceededError');
      return orig.call(this, k, v);
    });
    markActivation('first_cleanup', t);
    expect(localStorage.getItem('cp.act.first_cleanup')).toBeNull();
    spy.mockRestore();
    markActivation('first_cleanup', t);
    expect(readFunnel()).toEqual([{ week: '2026-W50', first_cleanup: 1 }]);
  });
});
