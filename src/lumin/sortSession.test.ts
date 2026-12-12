import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearSortSession, matchSortSession, readSortSession, remainingOf, writeSortSession, type SortSession
} from './sortSession';

/**
 * Sesiunea de sortare neterminată: lotul nu reîncepe de la capăt când omul
 * iese la jumătate. Starea e măruntă și stă în localStorage, ca restul
 * semnalelor aplicației.
 */
const session = (ids: string[], decided: string[], decisions = decided.length, guessed = 0): SortSession => ({
  ids, decided, decisions, guessed, savedAt: 1_700_000_000_000
});

beforeEach(() => {
  try { localStorage.clear(); } catch { /* */ }
});

describe('sortSession', () => {
  it('sesiune salvată la jumătate: reluarea dă exact pozele rămase, în ordinea lotului', () => {
    writeSortSession({ ids: ['a', 'b', 'c', 'd', 'e'], decided: ['b', 'a'], decisions: 2, guessed: 1 });
    const read = readSortSession();
    expect(read).not.toBeNull();
    expect(remainingOf(read!)).toEqual(['c', 'd', 'e']);
    expect(read!.decisions).toBe(2);
    expect(read!.guessed).toBe(1);
    expect(matchSortSession(read, ['a', 'b', 'c', 'd', 'e'])).toBe(read);
  });

  it('lotul deschis deja filtrat la pozele rămase se potrivește și el', () => {
    const s = session(['a', 'b', 'c', 'd'], ['a', 'b']);
    expect(matchSortSession(s, ['c', 'd'])).toBe(s);
    expect(matchSortSession(s, ['d', 'c'])).toBe(s);
  });

  it('alt lot nu primește oferta de reluare', () => {
    const s = session(['a', 'b', 'c'], ['a']);
    expect(matchSortSession(s, ['x', 'y', 'z'])).toBeNull();
    // Lotul vechi plus o poză străină: nu știm ce e poza nouă, nu oferim.
    expect(matchSortSession(s, ['a', 'b', 'c', 'x'])).toBeNull();
    // Lipsește o poză rămasă: nu e aceeași continuare.
    expect(matchSortSession(s, ['b'])).toBeNull();
  });

  it('sesiune terminată: nimic de reluat (starea se șterge la final, nu se oferă)', () => {
    const s = session(['a', 'b'], ['a', 'b'], 2);
    expect(remainingOf(s)).toEqual([]);
    expect(matchSortSession(s, ['a', 'b'])).toBeNull();
  });

  it('sesiune fără nicio hotărâre nu se oferă: n-ai de unde „continua”', () => {
    const s = session(['a', 'b'], [], 0);
    expect(matchSortSession(s, ['a', 'b'])).toBeNull();
  });

  it('lot nou început: sesiunea veche e înlocuită, nu amestecată', () => {
    writeSortSession({ ids: ['a', 'b', 'c'], decided: ['a'], decisions: 1, guessed: 0 });
    writeSortSession({ ids: ['x', 'y'], decided: ['x'], decisions: 1, guessed: 0 });
    const read = readSortSession();
    expect(read!.ids).toEqual(['x', 'y']);
    expect(remainingOf(read!)).toEqual(['y']);
  });

  it('ștergerea lasă locul gol; starea stricată se citește ca lipsă', () => {
    writeSortSession({ ids: ['a'], decided: [], decisions: 0, guessed: 0 });
    clearSortSession();
    expect(readSortSession()).toBeNull();
    try { localStorage.setItem('cp.sortSession.v1', '{nu-i json'); } catch { /* */ }
    expect(readSortSession()).toBeNull();
    try { localStorage.setItem('cp.sortSession.v1', JSON.stringify({ ids: 'a', decided: [] })); } catch { /* */ }
    expect(readSortSession()).toBeNull();
  });

  it('trecutele din afara lotului nu umflă reluarea', () => {
    writeSortSession({ ids: ['a', 'b', 'c'], decided: ['a', 'străină'], decisions: 1, guessed: 0 });
    expect(readSortSession()!.decided).toEqual(['a']);
  });
});
