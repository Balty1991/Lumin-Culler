import { describe, expect, it } from 'vitest';
import { minuteBatch, tomorrowText } from './minuteBatch';
import type { PhotoView } from '../state/store';

const day = 86_400_000;
const now = new Date(2026, 10, 12, 12).getTime();
const p = (id: string, ago: number, status = 'review', extra: Partial<PhotoView> = {}) =>
  ({ id, status, importedAt: now - ago * day, capturedAt: now - ago * day, ...extra }) as unknown as PhotoView;

describe('un minut azi', () => {
  it('doar pozele vechi nehotărâte, cele mai noi întâi, cel mult 10', () => {
    const photos = [p('azi', 0), p('ieri', 1), p('alaltaieri', 2), p('pastrata', 3, 'selected'), p('bon', 4, 'review', { aside: 'document' }),
      ...Array.from({ length: 12 }, (_, i) => p(`v${i}`, 10 + i))];
    const r = minuteBatch(photos, now);
    expect(r.ids[0]).toBe('ieri');
    expect(r.ids).toHaveLength(10);
    expect(r.ids).not.toContain('azi');
    expect(r.ids).not.toContain('pastrata');
    expect(r.ids).not.toContain('bon');
    expect(r.left).toBe(14);
  });
});

describe('ce te așteaptă mâine: doar ce chiar va fi pe Azi', () => {
  const tr = (key: string, v?: Record<string, string | number>) => `${key} ${JSON.stringify(v ?? {})}`;
  const old = (id: string, y: number, d: number) => p(id, 0, 'selected', { capturedAt: new Date(y, 10, d, 10).getTime(), personNames: [] });
  const open = (n: number) => Array.from({ length: n }, (_, i) => p(`o${i}`, 3 + i, 'review', { personNames: [] }));

  it('amintirea zilei de mâine întâi; cea de azi nu se promite', () => {
    expect(tomorrowText([old('a', 2024, 13), old('b', 2024, 13), ...open(24)], tr, now)).toBe('v41.tomorrow.memory {"years":2,"count":2}');
    expect(tomorrowText([old('a', 2024, 12), old('b', 2024, 12)], tr, now)).toBe('v41.tomorrow.none {}');
  });
  it('apoi restanța, câte zece; sub cinci, Azi nu cere minutul, deci nu se promite', () => {
    expect(tomorrowText(open(24), tr, now)).toBe('v41.tomorrow.minute {"count":10}');
    expect(tomorrowText(open(6), tr, now)).toBe('v41.tomorrow.minute {"count":6}');
    expect(tomorrowText(open(3), tr, now)).toBe('v41.tomorrow.none {}');
  });
});
