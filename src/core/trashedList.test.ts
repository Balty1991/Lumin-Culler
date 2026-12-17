import { describe, expect, it } from 'vitest';
import { combineTrashed } from './trashedList';

const DAY = 86_400_000;
const now = 1_800_000_000_000;

describe('combineTrashed („Șterse recent”, val 9 Y3-3)', () => {
  it('un clip din jurnal apare în listă chiar dacă lista nativă e negoală și nu-l conține', () => {
    const r = combineTrashed([{ uri: 'v1', at: now - DAY, kind: 'video' }], [{ uri: 'altă' }], now);
    expect(r.items.map(i => i.uri)).toEqual(['v1']);
    expect(r.purgeUris).toEqual([]);
  });

  it('un clip mai vechi de 30 de zile nu apare', () => {
    expect(combineTrashed([{ uri: 'v1', at: now - 31 * DAY, kind: 'video' }], [], now).items).toEqual([]);
  });

  it('o poză dispărută din coșul nativ nu apare și e propusă la ștergere din jurnal', () => {
    const r = combineTrashed([{ uri: 'p1', at: now - DAY }], [{ uri: 'altă' }], now);
    expect(r.items).toEqual([]);
    expect(r.purgeUris).toEqual(['p1']);
  });

  it('o poză prezentă în coșul nativ apare, cu miniatura nativă', () => {
    const r = combineTrashed([{ uri: 'p1', at: now - DAY }], [{ uri: 'p1', thumb: 'abc' }], now);
    expect(r.items[0]).toMatchObject({ uri: 'p1', nativeThumb: 'abc' });
  });

  it('fără listă nativă, pozele și clipurile se judecă doar după vârstă', () => {
    const r = combineTrashed([
      { uri: 'p1', at: now - DAY }, { uri: 'v1', at: now - 2 * DAY, kind: 'video' }, { uri: 'p-vechi', at: now - 31 * DAY }
    ], [], now);
    expect(r.items.map(i => i.uri)).toEqual(['p1', 'v1']);
  });

  it('listă nativă trunchiată (val 15, C-1): absența nu purjează nimic, rândul rămâne', () => {
    const native = Array.from({ length: 300 }, (_, i) => ({ uri: `n${i}` }));
    const r = combineTrashed([{ uri: 'n5', at: now - DAY }, { uri: 'peste-300', at: now - DAY }, { uri: 'vechi', at: now - 31 * DAY }], native, now, false);
    expect(r.purgeUris).toEqual([]);
    expect(r.items.map(i => i.uri).sort()).toEqual(['n5', 'peste-300']);
  });
});
