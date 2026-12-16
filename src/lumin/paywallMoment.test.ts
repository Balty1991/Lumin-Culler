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

import { paywallSilencedUntil, sortEarnedOffer, claimPaywall as claim2, resetPaywallSession as reset2 } from './paywallMoment';
describe('tăcerea după refuz (Muse val 3, R4)', () => {
  const H = 3_600_000, D = 24 * H;
  const dis = (at: number) => ({ at, event: 'paywall_dismissed' as const, source: 'x' });
  it('48 h după primul refuz, 7 zile după al doilea în 7 zile, 30 de zile după al treilea în 30', () => {
    const t = 1_000 * D;
    expect(paywallSilencedUntil(t, [])).toBe(0);
    expect(paywallSilencedUntil(t, [dis(t)])).toBe(t + 48 * H);
    expect(paywallSilencedUntil(t, [dis(t - 3 * D), dis(t)])).toBe(t + 7 * D);
    expect(paywallSilencedUntil(t, [dis(t - 20 * D), dis(t - 10 * D), dis(t)])).toBe(t + 30 * D);
    expect(paywallSilencedUntil(t, [dis(t - 10 * D), dis(t)])).toBe(t + 48 * H);
  });
  it('după un „Nu acum”, oferta automată nu se mai deschide în aceeași zi', async () => {
    localStorage.clear(); reset2();
    const { logPaywall } = await import('./paywallMoment');
    const t = Date.now();
    logPaywall('paywall_dismissed', 'not_now', t);
    expect(claim2(t + H)).toBe(false);
    reset2();
    expect(claim2(t + 49 * H)).toBe(true);
  });
  it('sortarea câștigă oferta după valoare, nu după vechime (T2-1)', () => {
    expect(sortEarnedOffer(6, 100)).toBe(false);
    expect(sortEarnedOffer(7, 70)).toBe(true);
    expect(sortEarnedOffer(7, 50)).toBe(false);
    expect(sortEarnedOffer(15, 40)).toBe(true);
    expect(sortEarnedOffer(10, null)).toBe(false);
    expect(sortEarnedOffer(15, null)).toBe(true);
  });
});
