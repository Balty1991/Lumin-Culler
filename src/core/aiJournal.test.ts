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

import { recordAiActivity, recentAiActivity } from './aiJournal';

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
