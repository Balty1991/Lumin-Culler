/**
 * core/proMonth.ts
 * „Pro luna asta” (val 9, Y2-4): ce a făcut pilotul pentru abonat în luna calendaristică
 * curentă, din jurnalul AI — exact faptele pe care omul le poate vedea și anula acolo.
 *
 * Onestitate: jurnalul ține cel mult 500 de fapte, deci la folosire extremă cifra e o podea —
 * dar e cifra verificabilă, din aceeași sursă. Nu se anualizează, nu se compară, nu se rotunjește.
 */
import type { AiJournalEntry } from './aiJournal';

export function monthBounds(now: number): { start: number; end: number } {
  const d = new Date(now);
  return { start: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), end: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() };
}

/** Pozele hotărâte de pilot luna asta (fapte 'auto' neanulate) și în câte zile distincte. */
export function summarizeProMonth(entries: readonly AiJournalEntry[], now: number): { count: number; days: number } {
  const { start, end } = monthBounds(now);
  const days = new Set<string>();
  let count = 0;
  for (const e of entries) {
    if (e.kind !== 'auto' || e.undoneAt || e.at < start || e.at >= end) continue;
    const n = e.autoUndo?.length ?? 0;
    if (!n) continue;
    count += n;
    const d = new Date(e.at);
    days.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`);
  }
  return { count, days: days.size };
}
