import { describe, it, expect } from 'vitest';
import { buildMomentAlbums, buildEvents, onThisDay } from './momentAlbums';

const at = (d: number, h: number, m = 0) => new Date(2026, 9, d, h, m).getTime();
const photo = (id: string, t: number, extra: Record<string, unknown> = {}) =>
  ({ id, capturedAt: t, status: 'review', aiScore: 50, personNames: [], ...extra });

describe('buildMomentAlbums', () => {
  it('groups photos taken close together, names and covers them', () => {
    const albums = buildMomentAlbums([
      photo('a', at(27, 15, 0), { sceneTags: ['Cat'] }),
      photo('b', at(27, 15, 20), { sceneTags: ['Cat'], status: 'selected', aiScore: 90 }),
      photo('c', at(27, 16, 0), { sceneTags: ['Bed'] }),
      photo('far', at(28, 10, 0))
    ], 'ro');
    expect(albums).toHaveLength(1);
    expect(albums[0].cover.id).toBe('b');
    expect(albums[0].subject).toBe('Pisică');
    expect(albums[0].part).toBe('afternoon');
  });
});

describe('onThisDay', () => {
  it('returns photos from the same day in past years', () => {
    const now = new Date(2026, 9, 28, 12).getTime();
    const list = onThisDay([
      photo('old', new Date(2025, 9, 28, 9).getTime()),
      photo('other', new Date(2025, 5, 2).getTime()),
      photo('thisyear', new Date(2026, 9, 28, 9).getTime())
    ], now);
    expect(list).toEqual([{ years: 1, photos: [expect.objectContaining({ id: 'old' })] }]);
  });

  // Toleranta de ±1 zi exista pentru pozele aflate la o zi distanta de data
  // aniversara (fusuri orare, poze aproape de miezul noptii) — dar forma
  // veche (aceeasi luna + |ziua lunii| <= 1) nu trecea niciodata granita de
  // luna sau de an: pozele din 31 decembrie nu apareau pe 1 ianuarie,
  // desi Revelionul e chiar amintirea cautata atunci.
  it('includes New Year\u2019s Eve photos on January 1st', () => {
    const now = new Date(2026, 0, 1, 12).getTime();
    const list = onThisDay([photo('nye', new Date(2024, 11, 31, 23).getTime())], now);
    expect(list).toEqual([{ years: 2, photos: [expect.objectContaining({ id: 'nye' })] }]);
  });

  it('includes photos from the 1st when today is the last day of the previous month', () => {
    const now = new Date(2026, 1, 28, 12).getTime();
    const list = onThisDay([photo('mar1', new Date(2025, 2, 1, 9).getTime())], now);
    expect(list).toEqual([{ years: 1, photos: [expect.objectContaining({ id: 'mar1' })] }]);
  });

  it('leap-day photos still surface around Feb 28 / Mar 1 in non-leap years', () => {
    const leap = photo('leap', new Date(2024, 1, 29, 10).getTime());
    expect(onThisDay([leap], new Date(2026, 1, 28, 12).getTime())).toHaveLength(1);
    expect(onThisDay([leap], new Date(2026, 2, 1, 12).getTime())).toHaveLength(1);
    expect(onThisDay([leap], new Date(2026, 2, 3, 12).getTime())).toHaveLength(0);
  });

  it('does not stretch the tolerance to two days across the year boundary', () => {
    const now = new Date(2026, 0, 1, 12).getTime();
    expect(onThisDay([photo('dec30', new Date(2024, 11, 30, 12).getTime())], now)).toEqual([]);
  });

  it('does not call last night\u2019s New Year\u2019s Eve a one-year-old memory', () => {
    const now = new Date(2026, 0, 1, 12).getTime();
    expect(onThisDay([photo('lastnight', new Date(2025, 11, 31, 23).getTime())], now)).toEqual([]);
  });
});

describe('buildEvents', () => {
  const dayPhotos = (prefix: string, y: number, m: number, d: number, n: number, extra: Record<string, unknown> = {}) =>
    Array.from({ length: n }, (_, i) => photo(`${prefix}${i}`, new Date(y, m, d, 10 + i).getTime(), extra));

  // Revelionul e singurul eveniment care trece granita de an: jumatate din el
  // (1 ianuarie) apartine anului urmator. Daca in anul vechi nu exista nicio
  // poza, bucla pe ani nu ajungea niciodata la perechea 31 dec + 1 ian, iar
  // pozele de 1 ianuarie nu formau niciun album — desi sunt destule.
  it('makes a New Year album from January 1st photos alone', () => {
    const events = buildEvents(dayPhotos('ny', 2026, 0, 1, 4), 'ro');
    const ny = events.filter(e => e.kind === 'newyear');
    expect(ny).toHaveLength(1);
    expect(ny[0].title).toBe('Revelionul 2026');
    expect(ny[0].photos).toHaveLength(4);
  });

  it('does not duplicate the New Year album when both days have photos', () => {
    const events = buildEvents([
      ...dayPhotos('dec', 2025, 11, 31, 2),
      ...dayPhotos('jan', 2026, 0, 1, 2)
    ], 'ro');
    expect(events.filter(e => e.kind === 'newyear')).toHaveLength(1);
  });

  // O vacanta peste granita de luna: titlul vechi scria doar ziua de inceput
  // fara luna („30–2 feb. 2026”), de parca ar fi inceput tot in februarie.
  it('names both months in a trip range that spans a month boundary', () => {
    const photos = [
      ...dayPhotos('a', 2026, 0, 30, 4, { sceneTags: ['beach'] }),
      ...dayPhotos('b', 2026, 0, 31, 4, { sceneTags: ['beach'] }),
      ...dayPhotos('c', 2026, 1, 1, 4, { sceneTags: ['beach'] }),
      ...dayPhotos('d', 2026, 1, 2, 4, { sceneTags: ['beach'] })
    ];
    const trips = buildEvents(photos, 'ro').filter(e => e.kind === 'trip');
    expect(trips).toHaveLength(1);
    expect(trips[0].title).toContain('ian');
    expect(trips[0].title).toContain('feb');
  });
});

import { onThisDay as otd } from './momentAlbums';
import { setPersonHidden } from './hiddenPeople';
describe('amintirile respectă omul (Muse val 5, V4-1/V4-2)', () => {
  const now = new Date(2026, 11, 16, 12).getTime();
  const at = new Date(2025, 11, 16, 12).getTime();
  const ph = (id: string, o: Record<string, unknown> = {}) => ({ id, capturedAt: at, status: 'selected', aiScore: 50, personNames: [] as string[], ...o });
  it('fără poze respinse și fără oamenii ascunși', () => {
    localStorage.clear();
    setPersonHidden('Ex', true);
    const r = otd([ph('a'), ph('b', { status: 'rejected' }), ph('c', { personNames: ['Ex'] })], now);
    expect(r[0].photos.map(p => p.id)).toEqual(['a']);
    setPersonHidden('Ex', false);
  });
});

describe('sita ieftină a amintirilor', () => {
  it('nu pierde nicio zi vecină, peste ani bisecți și granițe de an', () => {
    const DAY = 86_400_000;
    for (const [y, m, d] of [[2025, 0, 1], [2025, 11, 31], [2024, 1, 29], [2026, 2, 1], [2026, 6, 15]]) {
      const now = new Date(y, m, d, 23, 50).getTime();
      const photos = Array.from({ length: 30 }, (_, k) => y - 1 - k).flatMap(year => [-3, -1, 0, 1, 3].map(off => ({
        id: `${year}:${off}`, status: 'selected', aiScore: 50, capturedAt: new Date(year, m, d, 0, 5).getTime() + off * DAY, importedAt: 1
      })));
      // 31 decembrie, privit de pe 1 ianuarie, ține de anul lui: strângem toate grupurile la un loc.
      const got = new Set(onThisDay(photos as never[], now).flatMap(g => (g.photos as { id: string }[]).map(p => p.id)));
      for (const p of photos) {
        const off = Number(p.id.split(':')[1]);
        if (Math.abs(off) === 3) expect(got.has(p.id), `${p.id} la ${y}-${m + 1}-${d}`).toBe(false);
        else if (off === 0 && new Date(p.capturedAt).getDate() === d) expect(got.has(p.id), `${p.id} la ${y}-${m + 1}-${d}`).toBe(true);
      }
    }
  });
});
