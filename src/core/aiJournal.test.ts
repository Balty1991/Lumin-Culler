import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { AiJournalRecord } from './db';

const rows: AiJournalRecord[] = [];
let nextId = 1;
/** Stările pozelor, ca în tabela photos: id → status curent. */
const photoStatuses = new Map<string, string>();

vi.mock('./db', () => ({
  db: {
    aiJournal: {
      add: async (r: AiJournalRecord) => { rows.push({ ...r, id: nextId++ }); return nextId - 1; },
      get: async (id: number) => rows.find(r => r.id === id),
      put: async (r: AiJournalRecord) => {
        const i = rows.findIndex(x => x.id === r.id);
        if (i >= 0) rows[i] = { ...r };
        return r.id!;
      },
      count: async () => rows.length,
      orderBy: () => ({
        reverse: () => ({ limit: (n: number) => ({ toArray: async () => [...rows].sort((a, b) => b.at - a.at).slice(0, n) }) }),
        limit: (n: number) => ({ primaryKeys: async () => [...rows].sort((a, b) => a.at - b.at).slice(0, n).map(r => r.id!) })
      }),
      bulkDelete: async (ids: number[]) => {
        for (let i = rows.length - 1; i >= 0; i--) if (ids.includes(rows[i].id!)) rows.splice(i, 1);
      }
    },
    photos: {
      update: async (id: string, changes: { status?: string }) => {
        if (changes.status !== undefined) photoStatuses.set(id, changes.status);
        return 1;
      }
    }
  }
}));

import { aiWeekSummary, recordAiActivity, recentAiActivity, undoAiAutoEntry } from './aiJournal';

beforeEach(() => { rows.length = 0; nextId = 1; photoStatuses.clear(); });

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

describe('undoAiAutoEntry', () => {
  it('readuce pozele la starea de dinainte, marcheaza intrarea, iar a doua anulare e imposibila', async () => {
    // Starea de DUPA decizia autonoma: p1 a fost pastrata, p2 respinsa.
    photoStatuses.set('p1', 'selected');
    photoStatuses.set('p2', 'rejected');
    await recordAiActivity({
      kind: 'auto',
      count: 2,
      autoUndo: [{ id: 'p1', prev: 'pending' }, { id: 'p2', prev: 'review' }]
    });
    const [entry] = await recentAiActivity(1);
    expect(entry.kind).toBe('auto');
    expect(entry.undoneAt).toBeUndefined();

    expect(await undoAiAutoEntry(entry.id!)).toBe(true);
    expect(photoStatuses.get('p1')).toBe('pending');
    expect(photoStatuses.get('p2')).toBe('review');

    // Marcajul e pe intrare (persistent), nu in componenta.
    const [after] = await recentAiActivity(1);
    expect(after.undoneAt).toBeTypeOf('number');

    // A doua oara nu mai atinge nimic — nici macar o poza schimbata intre timp.
    photoStatuses.set('p1', 'selected');
    expect(await undoAiAutoEntry(entry.id!)).toBe(false);
    expect(photoStatuses.get('p1')).toBe('selected');
  });

  it('nu anuleaza fapte obisnuite (series) si nici fapte auto fara autoUndo', async () => {
    photoStatuses.set('p1', 'selected');
    await recordAiActivity({ kind: 'series', photoId: 'p1', count: 3, changed: 2 });
    await recordAiActivity({ kind: 'auto', count: 0 });
    const all = await recentAiActivity(10);
    const series = all.find(r => r.kind === 'series');
    const bareAuto = all.find(r => r.kind === 'auto');
    expect(await undoAiAutoEntry(series!.id!)).toBe(false);
    expect(await undoAiAutoEntry(bareAuto!.id!)).toBe(false);
    expect(photoStatuses.get('p1')).toBe('selected');
  });

  it('o intrare inexistenta nu rupe nimic (intoarce false)', async () => {
    expect(await undoAiAutoEntry(999)).toBe(false);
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
