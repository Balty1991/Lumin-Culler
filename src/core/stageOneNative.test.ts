/** S8-1 (Muse val 2): amprenta nativă care nu se mai întoarce nu ține pe loc citirea. */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true },
  registerPlugin: () => ({
    fingerprint: () => new Promise(() => undefined),
    fingerprintBatch: () => new Promise(() => undefined)
  })
}));

import { fingerprintBatch, fingerprintUri, SINGLE_TIMEOUT_MS, batchTimeoutMs } from './stageOneNative';

afterEach(() => vi.useRealTimers());

describe('plafoanele etapei 1', () => {
  it('o poză agățată pică după plafon, nu așteaptă la nesfârșit', async () => {
    vi.useFakeTimers();
    const p = fingerprintUri('content://agatata');
    const caught = p.catch(e => e as Error);
    await vi.advanceTimersByTimeAsync(SINGLE_TIMEOUT_MS + 2000);
    expect(((await caught) as Error).message).toMatch(/prea mult/);
  });

  it('lotul agățat pică după plafonul pe mărimea lui', async () => {
    vi.useFakeTimers();
    const caught = fingerprintBatch(['a', 'b', 'c']).catch(e => e as Error);
    await vi.advanceTimersByTimeAsync(batchTimeoutMs(3) + 2000);
    expect(((await caught) as Error).message).toMatch(/prea mult/);
  });
});
