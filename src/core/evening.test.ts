import { beforeEach, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ scheduleDailyDigest: vi.fn(async () => undefined), cancelDailyDigest: vi.fn(async () => undefined) }));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => native, Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true } }));
import { eveningTexts, scheduleDailyDigest, setEveningOff } from './todayDigest';

beforeEach(() => localStorage.clear());
it('anunțul de seară oprit din Setări nu se reprogramează la pornire', async () => {
  await setEveningOff(true);
  expect(native.cancelDailyDigest).toHaveBeenCalled();
  await scheduleDailyDigest(eveningTexts('ro'));
  expect(native.scheduleDailyDigest).not.toHaveBeenCalled();
  await setEveningOff(false);
  await scheduleDailyDigest(eveningTexts('ro'));
  expect(native.scheduleDailyDigest).toHaveBeenCalledTimes(1);
});
