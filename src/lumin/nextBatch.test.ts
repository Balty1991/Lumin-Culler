import { describe, expect, it } from 'vitest';
import type { PhotoView } from '../state/store';
import { BATCH, nextMonthBatch } from './nextBatch';

const p = (id: string, at: string, status = 'review', extra = {}) => ({ id, capturedAt: new Date(at).getTime(), importedAt: 0, status, ...extra }) as unknown as PhotoView;
const many = (n: number, day: string, tag = '') => Array.from({ length: n }, (_, k) => p(`${tag}${k}`, day));

describe('„Continuă cu…” după sortare', () => {
  it('ia luna cea mai nouă cu poze de ales, în loturi de 20', () => {
    const r = nextMonthBatch([...many(34, '2024-11-05T10:00', 'n'), ...many(5, '2024-03-05T10:00', 'm')], new Set(), 'ro-RO');
    expect(r?.waiting).toBe(34); expect(r?.ids).toHaveLength(BATCH); expect(r?.label).toContain('noiembrie');
  });
  it('sare peste lotul abia terminat, peste documente și peste lunile cu o poză-două', () => {
    const list = [...many(3, '2024-11-05T10:00'), p('x', '2024-10-01T10:00'), p('d', '2024-09-01T10:00', 'review', { aside: 'document' })];
    expect(nextMonthBatch(list, new Set(['0', '1', '2']), 'ro-RO')).toBeNull();
  });
});
