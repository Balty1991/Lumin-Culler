import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../core/db';
import { useStore } from '../state/store';
import { checkSeriesByClip } from './seriesCheck';

const vectors = new Map<string, number[]>();
vi.mock('../core/photoVectors', async orig => ({ ...(await orig<object>()), clipVectorsOf: async (ids: string[]) => new Map(ids.filter(i => vectors.has(i)).map(i => [i, vectors.get(i)!])) }));

const v = (a: number) => [Math.cos(a), Math.sin(a)];
const add = async (id: string, status: string, aiDecided: boolean, a: number) => {
  vectors.set(id, v(a));
  await db.photos.put({ id, fileName: `${id}.jpg`, importedAt: 1, width: 1, height: 1, dHash: ({ a: '0'.repeat(64), b: '1'.repeat(10) + '0'.repeat(54), x: '1'.repeat(24) + '0'.repeat(40), y: '01'.repeat(32) } as Record<string, string>)[id], status, aiDecided, groupId: 'g-1' } as never);
  return { id, status, aiDecided, groupId: 'g-1', personNames: [], importedAt: 1 };
};

describe('seriile după CLIP', () => {
  beforeEach(async () => { vectors.clear(); await db.photos.clear(); });
  it('cadrul străin iese și revine „de decis”; ce a hotărât omul nu se atinge', async () => {
    const photos = [await add('a', 'selected', true, 0), await add('b', 'rejected', true, 0.1), await add('x', 'rejected', true, 1.5), await add('y', 'rejected', false, 3)];
    useStore.setState({ photos } as never);
    expect(await checkSeriesByClip()).toBe(2);
    const rows = Object.fromEntries((await db.photos.toArray()).map(r => [r.id, [r.groupId, r.status]]));
    expect(rows).toEqual({ a: ['g-1', 'selected'], b: ['g-1', 'rejected'], x: ['', 'review'], y: ['', 'rejected'] });
    expect(useStore.getState().photos.find(p => p.id === 'x')?.groupId).toBeUndefined();
  });
});
