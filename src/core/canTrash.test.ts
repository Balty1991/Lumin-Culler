import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ trashSupport: vi.fn() }));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => native, Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true } }));

describe('canTrash', () => {
  beforeEach(() => { vi.resetModules(); native.trashSupport.mockReset(); });
  it('Android 8–10: fără coș, deci nu se promite ștergerea', async () => {
    native.trashSupport.mockResolvedValue({ supported: false });
    expect(await (await import('./nativeMediaLibrary')).canTrash()).toBe(false);
  });
  it('un APK care nu știe întrebarea se poartă ca până acum', async () => {
    native.trashSupport.mockRejectedValue(new Error('not implemented'));
    expect(await (await import('./nativeMediaLibrary')).canTrash()).toBe(true);
  });
});
