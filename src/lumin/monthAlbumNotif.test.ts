import { describe, expect, it } from 'vitest';
import { monthAlbumDue, monthAlbumText, monthAlbumTime, planMonthAlbum } from './monthAlbumNotif';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const dec = { id: '2026-12', count: 12 };

describe('„Decembrie e gata”', () => {
  it('pe 1 ale lunii următoare, la 19:00', () => {
    expect(monthAlbumTime('2026-12')).toBe(at(2027, 1, 1, 19));
    expect(monthAlbumTime('kid:7')).toBeNull();
    expect(planMonthAlbum(dec, false, at(2026, 12, 24))).toEqual({ do: 'schedule', at: at(2027, 1, 1, 19) });
  });
  it('sub 6 poze, nimic', () => {
    expect(planMonthAlbum({ id: '2026-12', count: 5 }, false, at(2026, 12, 24))).toEqual({ do: 'cancel' });
    expect(planMonthAlbum(null, false, at(2026, 12, 24))).toEqual({ do: 'cancel' });
  });
  it('pe 1 dimineața, albumul gol al lunii noi nu o anulează pe cea de seara', () => {
    const morning = at(2027, 1, 1, 9);
    expect(monthAlbumDue(morning)).toBe('2026-12');
    expect(planMonthAlbum({ id: '2027-01', count: 1 }, false, morning)).toEqual({ do: 'nothing' });
    expect(planMonthAlbum(dec, true, morning)).toEqual({ do: 'schedule', at: at(2027, 1, 1, 19) });
    expect(monthAlbumDue(at(2027, 1, 1, 20))).toBe('2027-01');
  });
  it('seara de 1 pierdută: pe 2, dar nu dacă omul a văzut deja albumul; apoi gata', () => {
    expect(planMonthAlbum(dec, false, at(2027, 1, 1, 21))).toEqual({ do: 'schedule', at: at(2027, 1, 2, 19) });
    expect(planMonthAlbum(dec, true, at(2027, 1, 1, 21))).toEqual({ do: 'cancel' });
    expect(planMonthAlbum(dec, false, at(2027, 1, 3))).toEqual({ do: 'nothing' });
  });
  it('textele', () => {
    expect(monthAlbumText('ro', '2026-12', 12)).toEqual({ title: 'Decembrie e gata', body: '12 poze alese din luna ta. Vezi albumul.' });
    expect(monthAlbumText('ro', '2026-12', 24).body).toBe('24 de poze alese din luna ta. Vezi albumul.');
    expect(monthAlbumText('en', '2026-12', 12).title).toBe('December is ready');
  });
});
