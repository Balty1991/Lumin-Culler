import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { PhotoView } from '../state/store';
import { newSince, summarizeCatchUp } from './autoSort';

const DAY = 86_400_000, NOW = new Date(2026, 11, 28, 18).getTime(), TODAY = new Date(2026, 11, 28).getTime();
const p = (id: string, status: string, at: number, o: Partial<PhotoView> = {}) => ({ id, status, capturedAt: at, importedAt: NOW, ...o }) as unknown as PhotoView;

describe('zilele în care n-ai deschis aplicația', () => {
  it('doar cine a rămas la prima privire, de la ea încoace, cel mult două săptămâni', () => {
    expect(newSince(null, [], NOW)).toBeUndefined();
    expect(newSince({ ids: ['a'], left: 0, at: NOW - 5 * DAY }, [], NOW)).toBeUndefined();
    expect(newSince({ ids: ['a'], left: 900, at: NOW - 1000 }, [], NOW)).toBeUndefined();
    expect(newSince({ ids: ['a'], left: 900, at: NOW - 5 * DAY }, [], NOW)).toBe(new Date(2026, 11, 23).getTime());
    expect(newSince({ ids: ['a'], left: 900, at: NOW - 90 * DAY }, [], NOW)).toBe(TODAY - 14 * DAY);
    // Un rezultat dinainte de 4.1, fără oră: ora importului pozelor lui.
    expect(newSince({ ids: ['a'], left: 900 }, [{ id: 'a', importedAt: NOW - 2 * DAY }, { id: 'b', importedAt: NOW }], NOW)).toBe(TODAY - 2 * DAY);
    expect(newSince({ ids: ['a'], left: 900 }, [], NOW)).toBeUndefined();
  });
  it('numără doar ce a venit acum, fără capturi, și întâi ce are de ales', () => {
    const photos = [p('vechi', 'selected', NOW - 9 * DAY), p('k', 'selected', NOW - 2 * DAY), p('d', 'rejected', NOW - 2 * DAY), p('w', 'review', NOW), p('captura', 'review', NOW, { aside: 'screenshot' } as never)];
    expect(summarizeCatchUp(photos, new Set(['vechi']), TODAY)).toEqual({ day: TODAY, added: 3, kept: 1, waiting: 1, ids: ['w'] });
    expect(summarizeCatchUp(photos, new Set(['vechi', 'k', 'd']), TODAY)).toBeNull();
  });
});
