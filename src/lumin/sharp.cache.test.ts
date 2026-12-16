import { describe, expect, it, vi } from 'vitest';
import { SHARP_MAX, _rememberSharpForTest, _sharpSizesForTest, clearSharpUrls } from './sharp';

describe('randările clare au plafon (Muse val 11, K2-4)', () => {
  it('după 400 de randări rămân cel mult 300, iar URL-urile blob evacuate se eliberează', () => {
    const revoke = vi.fn();
    (URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = revoke;
    for (let i = 0; i < 400; i++) _rememberSharpForTest(`p${i}@768`, i % 2 ? `blob:x${i}` : `https://localhost/_capacitor_file_/p${i}`);
    expect(_sharpSizesForTest().ready).toBe(SHARP_MAX);
    expect(_sharpSizesForTest().urls).toBe(SHARP_MAX);
    expect(revoke).toHaveBeenCalledTimes(50);
    clearSharpUrls();
    expect(_sharpSizesForTest()).toEqual({ ready: 0, urls: 0 });
  });
});
