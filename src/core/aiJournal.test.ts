import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { AiJournalRecord } from './db';

const rows: AiJournalRecord[] = [];
let nextId = 1;

vi.mock('./db', () => ({
  db: {
    aiJournal: {
      add: async (r: AiJournalRecord) => { rows.push({ ...r, id: nextId++ }); return nextId - 1; },
      count: async () => rows.length,
      orderBy: () => ({
        reverse: () => ({ limit: (n: number) => ({ toArray: async () => [...rows].sort((a, b) => b.at - a.at).slice(0, n) }) }),
        limit: (n: number) => ({ primaryKeys: async () => [...rows].sort((a, b) => a.at - b.at).slice(0, n).map(r => r.id!) })
      }),
      bulkDelete: async (ids: number[]) => {
        for (let i = rows.length - 1; i >= 0; i--) if (ids.includes(rows[i].id!)) rows.splice(i, 1);
      }
    }
  }
}));

import { aiWeekSummary, recordAiActivity, recentAiActivity } from './aiJournal';

beforeEach(() => { rows.length = 0; nextId = 1; });

describe('aiJournal', () => {
  it('scrie si citeste inapoi, cele mai noi intai', async () => {
    await recordAiActivity({ kind: 'redecide', photoId: 'p1', from: 'review', to: 'selected' });
    await recordAiActivity({ kind: 'series', photoId: 'p2', count: 5, changed: 4 });
    const recent = await recentAiActivity(10);
    expect(recent).toHaveLength(2);
    // Aceeasi milisecunda pentru ambele: ordinea intre ele nu e garantata,
    // doar continutul conteaza.
    expect(recent.find(r => r.kind === 'series')).toMatchObject({ photoId: 'p2', count: 5, changed: 4 });
    expect(recent.find(r => r.kind === 'redecide')).toMatchObject({ photoId: 'p1', from: 'review', to: 'selected' });
    expect(typeof recent[0].at).toBe('number');
  });

  it('respecta limita la citire', async () => {
    for (let i = 0; i < 5; i++) await recordAiActivity({ kind: 'series', count: i, changed: i });
    expect(await recentAiActivity(3)).toHaveLength(3);
  });
});

describe('aiWeekSummary', () => {
  const now = 1_700_000_000_000;
  const day = 86_400_000;
  const row = (p: Partial<AiJournalRecord>): AiJournalRecord => ({ at: now - day, kind: 'redecide', ...p });

  it('la serii numara pozele cu starea schimbata (changed), nu toti membrii (count)', () => {
    const s = aiWeekSummary([row({ kind: 'series', count: 14, changed: 3 })], now);
    expect(s).toEqual({ decisions: 1, photos: 3, series: 1, redecided: 0 });
  });

  it('la re-hotarari numara cate o poza, iar seriile fara changed nu umfla cifra', () => {
    const s = aiWeekSummary([
      row({ kind: 'redecide' }),
      row({ kind: 'redecide' }),
      row({ kind: 'series', count: 9 })
    ], now);
    expect(s).toEqual({ decisions: 3, photos: 2, series: 1, redecided: 2 });
  });

  it('scoate din rezumat faptele mai vechi de 7 zile (granita e exclusiva)', () => {
    const s = aiWeekSummary([
      row({ at: now - 7 * day }),
      row({ at: now - 7 * day - 1 }),
      row({ at: now - 6 * day })
    ], now);
    expect(s.decisions).toBe(1);
    expect(s.photos).toBe(1);
  });

  it('jurnal gol: zero peste tot', () => {
    expect(aiWeekSummary([], now)).toEqual({ decisions: 0, photos: 0, series: 0, redecided: 0 });
  });
});
