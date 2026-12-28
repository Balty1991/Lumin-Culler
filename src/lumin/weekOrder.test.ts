import { describe, expect, it } from 'vitest';
import type { PhotoView } from '../state/store';
import { t } from '../i18n';
import { weekOrder, weekOrderShown, weekOrderText } from './weekOrder';

const SUNDAY = new Date(2026, 11, 27, 20).getTime(), MONDAY = new Date(2026, 11, 28, 9).getTime(), DAY = 86_400_000;
const p = (id: string, status: string, o: Partial<PhotoView> = {}) => ({ id, status, aiScore: 50, capturedAt: SUNDAY - DAY, importedAt: 1, ...o }) as unknown as PhotoView;
const many = (n: number, status: string) => Array.from({ length: n }, (_, i) => p(`${status}${i}`, status));
const tr = (k: string, v?: Record<string, string | number>) => t('ro', k, v);

describe('săptămâna, în ordine', () => {
  it('numără luni–duminică, fără capturi; lunea arată săptămâna încheiată', () => {
    const list = [...many(7, 'selected'), ...many(3, 'rejected'), p('gri', 'review', { aiScore: 40 }), p('greu', 'review'),
      p('captura', 'review', { aside: 'screenshot' } as never), p('veche', 'selected', { capturedAt: SUNDAY - 7 * DAY }), p('azi', 'review', { capturedAt: MONDAY })];
    const w = { made: 12, kept: 7, sorted: 10, ask: ['greu', 'gri'] };
    expect(weekOrder(list, SUNDAY)).toEqual(w);
    expect(weekOrder(list, MONDAY)).toEqual(w);
    expect(weekOrderText(w, tr)).toEqual({ title: 'Săptămâna ta: 12 poze', body: 'Am pus în ordine 10. Te întreb doar de 2.' });
  });
  it('tace când are prea puține poze, nimic ales sau poze încă necitite', () => {
    expect(weekOrder(many(9, 'selected'), SUNDAY)).toBeNull();
    expect(weekOrderText({ made: 12, kept: 0, sorted: 0, ask: ['a'] }, tr)).toBeNull();
    expect(weekOrderText({ made: 12, kept: 5, sorted: 8, ask: [] }, tr)).toBeNull();
    expect(weekOrderText({ made: 30, kept: 12, sorted: 30, ask: [] }, tr)).toEqual({ title: 'Săptămâna ta: 30 de poze', body: 'E în ordine: au rămas 12.' });
  });
  it('una sau niciuna: spus corect, fără „au rămas 1”', () => {
    expect(weekOrderText({ made: 12, kept: 1, sorted: 12, ask: [] }, tr)?.body).toBe('E în ordine: a rămas una.');
    expect(weekOrderText({ made: 12, kept: 0, sorted: 12, ask: [] }, tr)?.body).toBe('E în ordine: nu a rămas niciuna.');
    expect(weekOrderText({ made: 12, kept: 1, sorted: 1, ask: ['a', 'b'] }, tr)?.body).toBe('Am pus în ordine una. Te întreb doar de 2.');
  });
  it('apare doar duminica și luni', () => {
    expect([SUNDAY, MONDAY, MONDAY + DAY].map(weekOrderShown)).toEqual([true, true, false]);
  });
});
