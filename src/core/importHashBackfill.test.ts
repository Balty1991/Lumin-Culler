import { describe, it, expect } from 'vitest';
import { hashBatchSuspects } from './importHashBackfill';

const f = (id: string, content: string) => ({
  id,
  file: new Blob([content]) as Blob & { size: number }
});

describe('hashBatchSuspects', () => {
  it('amprenteaza doar fisierele care impart dimensiunea cu altul din lot', async () => {
    const out = await hashBatchSuspects([f('a', '1234'), f('b', '1234'), f('c', 'dimensiune-unica')]);
    expect([...out.keys()].sort()).toEqual(['a', 'b']);
    expect(out.get('a')).toBe(out.get('b'));
  });

  it('aceeasi dimensiune, continut diferit: amprente diferite', async () => {
    const out = await hashBatchSuspects([f('a', 'aaaa'), f('b', 'bbbb')]);
    expect(out.get('a')).toBeTruthy();
    expect(out.get('b')).toBeTruthy();
    expect(out.get('a')).not.toBe(out.get('b'));
  });

  it('lot fara coliziuni de dimensiune: nimic de amprentat', async () => {
    const out = await hashBatchSuspects([f('a', '1'), f('b', '22'), f('c', '333')]);
    expect(out.size).toBe(0);
  });

  it('fisierele goale nu sunt suspecti', async () => {
    const out = await hashBatchSuspects([f('a', ''), f('b', '')]);
    expect(out.size).toBe(0);
  });
});
