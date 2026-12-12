import { describe, expect, it } from 'vitest';
import { formatRelativeTime } from './relativeTime';

const MIN = 60_000;
const ORA = 3_600_000;
const ZI = 86_400_000;
// Un „acum" fix, la prânz, ca testele să nu depindă de ceasul sistemului.
const NOW = new Date(2026, 11, 12, 14, 30).getTime();

describe('timpul relativ — română', () => {
  it('sub un minut spune „chiar acum", inclusiv la momente din viitor', () => {
    expect(formatRelativeTime(NOW, NOW)).toBe('chiar acum');
    expect(formatRelativeTime(NOW - 30_000, NOW)).toBe('chiar acum');
    expect(formatRelativeTime(NOW - 59_999, NOW)).toBe('chiar acum');
    expect(formatRelativeTime(NOW + 5_000, NOW)).toBe('chiar acum');
  });

  it('un minut e singular, restul plural fără „de" sub 20', () => {
    expect(formatRelativeTime(NOW - MIN, NOW)).toBe('acum un minut');
    expect(formatRelativeTime(NOW - 2 * MIN, NOW)).toBe('acum 2 minute');
    expect(formatRelativeTime(NOW - 19 * MIN, NOW)).toBe('acum 19 minute');
  });

  it('de la 20 de minute apare „de"', () => {
    expect(formatRelativeTime(NOW - 20 * MIN, NOW)).toBe('acum 20 de minute');
    expect(formatRelativeTime(NOW - 45 * MIN, NOW)).toBe('acum 45 de minute');
    expect(formatRelativeTime(NOW - 59 * MIN, NOW)).toBe('acum 59 de minute');
  });

  it('o oră e singular, orele sunt plural, cu „de" de la 20', () => {
    expect(formatRelativeTime(NOW - ORA, NOW)).toBe('acum o oră');
    expect(formatRelativeTime(NOW - 2 * ORA, NOW)).toBe('acum 2 ore');
    expect(formatRelativeTime(NOW - 19 * ORA, NOW)).toBe('acum 19 ore');
    expect(formatRelativeTime(NOW - 20 * ORA, NOW)).toBe('acum 20 de ore');
    expect(formatRelativeTime(NOW - 23 * ORA, NOW)).toBe('acum 23 de ore');
  });

  it('între o zi și două spune „ieri", apoi zile la plural', () => {
    expect(formatRelativeTime(NOW - ZI, NOW)).toBe('ieri');
    expect(formatRelativeTime(NOW - 47 * ORA, NOW)).toBe('ieri');
    expect(formatRelativeTime(NOW - 2 * ZI, NOW)).toBe('acum 2 zile');
    expect(formatRelativeTime(NOW - 6 * ZI, NOW)).toBe('acum 6 zile');
  });

  it('de la 7 zile trece pe data absolută, în formatul jurnalului', () => {
    const at = new Date(2026, 11, 5, 14, 3).getTime();
    expect(formatRelativeTime(at, at + 7 * ZI)).toBe('5 dec., 14:03');
    expect(formatRelativeTime(at, at + 30 * ZI)).toBe('5 dec., 14:03');
  });
});

describe('timpul relativ — engleză', () => {
  it('acoperă aceleași praguri, cu formele complete', () => {
    expect(formatRelativeTime(NOW - 10_000, NOW, 'en')).toBe('just now');
    expect(formatRelativeTime(NOW - MIN, NOW, 'en')).toBe('1 minute ago');
    expect(formatRelativeTime(NOW - 5 * MIN, NOW, 'en')).toBe('5 minutes ago');
    expect(formatRelativeTime(NOW - ORA, NOW, 'en')).toBe('1 hour ago');
    expect(formatRelativeTime(NOW - 3 * ORA, NOW, 'en')).toBe('3 hours ago');
    expect(formatRelativeTime(NOW - ZI, NOW, 'en')).toBe('yesterday');
    expect(formatRelativeTime(NOW - 2 * ZI, NOW, 'en')).toBe('2 days ago');
    expect(formatRelativeTime(NOW - 6 * ZI, NOW, 'en')).toBe('6 days ago');
  });

  it('de la 7 zile trece pe data absolută, în formatul jurnalului', () => {
    const at = new Date(2026, 11, 5, 14, 3).getTime();
    expect(formatRelativeTime(at, at + 7 * ZI, 'en')).toBe('5 Dec, 14:03');
  });
});

describe('timpul relativ — detalii de contract', () => {
  it('limba implicită e româna', () => {
    expect(formatRelativeTime(NOW - 2 * ORA, NOW)).toBe('acum 2 ore');
  });

  it('valorile nefinite dau șir gol, nu „Invalid Date"', () => {
    expect(formatRelativeTime(Number.NaN, NOW)).toBe('');
    expect(formatRelativeTime(NOW, Number.NaN)).toBe('');
  });
});
