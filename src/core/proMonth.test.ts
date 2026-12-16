import { describe, expect, it } from 'vitest';
import { summarizeProMonth } from './proMonth';
import type { AiJournalEntry } from './aiJournal';

const now = new Date(2026, 11, 16, 12).getTime();
const at = (d: number, h = 10) => new Date(2026, 11, d, h).getTime();
const auto = (t: number, n: number, extra: Partial<AiJournalEntry> = {}): AiJournalEntry =>
  ({ kind: 'auto', at: t, autoUndo: Array.from({ length: n }, (_, i) => ({ id: `p${t}-${i}`, prev: 'review' })), ...extra }) as AiJournalEntry;

describe('summarizeProMonth („Pro luna asta”, val 9 Y2-4)', () => {
  it('numără doar faptele auto ale lunii, neanulate', () => {
    const r = summarizeProMonth([
      auto(at(3), 3), auto(at(3, 15), 0), auto(at(9), 2),
      auto(at(10), 4, { undoneAt: at(11) }),
      auto(new Date(2026, 10, 20).getTime(), 5),
      { kind: 'series', at: at(5), photoId: 'x', count: 3, changed: 2 } as AiJournalEntry,
    ], now);
    expect(r).toEqual({ count: 5, days: 2 });
  });

  it('granița lunii: 1 ale lunii la 00:00 intră, ultima zi a lunii trecute nu', () => {
    const r = summarizeProMonth([
      auto(new Date(2026, 11, 1, 0, 0).getTime(), 1),
      auto(new Date(2026, 10, 30, 23, 59).getTime(), 7),
    ], now);
    expect(r).toEqual({ count: 1, days: 1 });
  });
});
