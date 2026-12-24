import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as entitlement from './entitlement';
import { hasProUse, noteProUse, readProUse } from './proUse';

describe('ce a folosit abonatul din Pro', () => {
  const dec = new Date(2026, 11, 10).getTime(), jan = new Date(2027, 0, 3).getTime();
  beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

  it('se adună pe luna în care s-a întâmplat', () => {
    vi.spyOn(entitlement, 'isPremium').mockReturnValue(true);
    noteProUse({ cleanups: 1, cleanedPhotos: 40 }, dec);
    noteProUse({ cleanups: 1, cleanedPhotos: 25 }, dec);
    noteProUse({ creations: 1 }, jan);
    expect(readProUse(dec)).toMatchObject({ cleanups: 2, cleanedPhotos: 65, creations: 0 });
    expect(readProUse(jan)).toMatchObject({ cleanups: 0, creations: 1 });
  });

  it('fără abonament nu se numără nimic', () => {
    vi.spyOn(entitlement, 'isPremium').mockReturnValue(false);
    noteProUse({ creations: 1 }, dec);
    expect(hasProUse(readProUse(dec))).toBe(false);
  });
});
