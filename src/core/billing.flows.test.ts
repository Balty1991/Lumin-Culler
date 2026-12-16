/**
 * core/billing.flows.test.ts (val 4, agent G3)
 * Traducerea rezultatului brut al plugin-ului de plată în SubscribeOutcome.
 *
 * billing.ts nu avea NICIUN fișier de test: PremiumPanel.test.tsx mock-uiește
 * startSubscription gata tradus, iar entitlement.test.ts mock-uiește billing
 * întreg. Exact traducerea asta e drumul plății „pending": dacă un rezultat
 * PENDING de la Play ar fi tradus greșit (în 'purchased' sau într-o eroare),
 * Pro s-ar acorda fără bani sau omul ar vedea un eșec fals. Aici plugin-ul
 * nativ e mimat la graniță (tiparul din backgroundAnalysis.test.ts), iar
 * restul modulului e real.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';

const plugin = vi.hoisted(() => ({
  status: vi.fn(),
  price: vi.fn(),
  plans: vi.fn(),
  subscribe: vi.fn()
}));
const flags = vi.hoisted(() => ({ pluginAvailable: true }));

vi.mock('@capacitor/core', () => ({
  registerPlugin: () => plugin,
  Capacitor: {
    isNativePlatform: () => true,
    isPluginAvailable: () => flags.pluginAvailable
  }
}));

import { queryPremiumStatusAnswer, startSubscription } from './billing';

beforeEach(() => {
  plugin.status.mockReset();
  plugin.price.mockReset();
  plugin.plans.mockReset();
  plugin.subscribe.mockReset();
  flags.pluginAvailable = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('startSubscription — traducerea rezultatului Play', () => {
  it('PENDING rămâne „pending": nici cumpărat, nici eșec', async () => {
    plugin.subscribe.mockResolvedValue({ purchased: false, cancelled: false, pending: true });
    await expect(startSubscription()).resolves.toBe('pending');
  });

  it('o plată încheiată e „purchased" chiar dacă rezultatul poartă și pending', async () => {
    plugin.subscribe.mockResolvedValue({ purchased: true, cancelled: false, pending: true });
    await expect(startSubscription()).resolves.toBe('purchased');
  });

  it('renunțarea omului e „cancelled", nu eroare', async () => {
    plugin.subscribe.mockResolvedValue({ purchased: false, cancelled: true });
    await expect(startSubscription()).resolves.toBe('cancelled');
  });

  it('un rezultat gol de la plugin e „unavailable", nu o stare inventată', async () => {
    plugin.subscribe.mockResolvedValue({});
    await expect(startSubscription()).resolves.toBe('unavailable');
  });

  it('o respingere a plugin-ului e „unavailable" — apelantul nu primește o excepție', async () => {
    plugin.subscribe.mockRejectedValue(new Error('Play indisponibil'));
    await expect(startSubscription()).resolves.toBe('unavailable');
  });

  it('fără plugin disponibil nu se încearcă nicio cumpărare', async () => {
    flags.pluginAvailable = false;
    await expect(startSubscription()).resolves.toBe('unavailable');
    expect(plugin.subscribe).not.toHaveBeenCalled();
  });

  it('id-ul de produs ales de om ajunge la plugin neschimbat', async () => {
    plugin.subscribe.mockResolvedValue({ purchased: true, cancelled: false });
    await startSubscription('lumin_premium_yearly');
    expect(plugin.subscribe).toHaveBeenCalledWith({ productId: 'lumin_premium_yearly' });
  });
});

describe('starea de după o plată pending', () => {
  // Pro se acordă din status(), nu din rezultatul cumpărării: cât plata e în
  // curs, Play răspunde „inactiv" — deci entitlement-ul NU se aprinde singur.
  it('cât plata e în curs, statusul răspunde inactiv și interogarea e marcată ca răspunsă', async () => {
    plugin.status.mockResolvedValue({ active: false });
    await expect(queryPremiumStatusAnswer()).resolves.toEqual({ answered: true, active: false });
  });

  it('un eșec de interogare nu e nici „activ", nici un răspuns: e „n-am putut întreba"', async () => {
    plugin.status.mockRejectedValue(new Error('rețea căzută'));
    await expect(queryPremiumStatusAnswer()).resolves.toEqual({ answered: false, active: false });
  });
});

describe('o singură cumpărare odată (Muse val 11, K3-8)', () => {
  it('a doua cumpărare suprapusă se încheie imediat, prima normal; după ea se poate cumpăra iar', async () => {
    let finish!: (v: unknown) => void;
    plugin.subscribe.mockImplementationOnce(() => new Promise(r => { finish = r; }));
    const first = startSubscription('lumin_premium_monthly');
    await expect(startSubscription('lumin_premium_monthly')).resolves.toBe('cancelled');
    expect(plugin.subscribe).toHaveBeenCalledTimes(1);
    finish({ purchased: true });
    await expect(first).resolves.toBe('purchased');
    plugin.subscribe.mockResolvedValueOnce({ cancelled: true });
    await expect(startSubscription('lumin_premium_monthly')).resolves.toBe('cancelled');
    expect(plugin.subscribe).toHaveBeenCalledTimes(2);
  });
});
