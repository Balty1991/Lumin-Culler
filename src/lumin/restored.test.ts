import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./galleryReader', () => ({ readWholeGallery: vi.fn(async () => undefined) }));
import { db } from '../core/db';
import { freedSummary, recordFreed } from '../core/freedSpace';
import { useStore, type PhotoView } from '../state/store';
import { afterRestore } from './restored';

describe('pus înapoi din coș', () => {
  beforeEach(async () => { localStorage.clear(); await db.trashed.clear(); });
  it('spațiul nu mai e „eliberat”, iar poza rămâne păstrată', async () => {
    const at = Date.now();
    recordFreed(5_000_000, at);
    await db.trashed.bulkPut([{ uri: 'u1', at, bytes: 2_000_000 }, { uri: 'u2', at, bytes: 3_000_000 }]);
    useStore.setState({ photos: [{ id: 'a', mediaUri: 'u1', status: 'rejected', aiDecided: true }, { id: 'b', mediaUri: 'u3', status: 'rejected', aiDecided: true }] as unknown as PhotoView[] });
    await afterRestore(['u1']);
    expect(freedSummary(at).total).toBe(3_000_000);
    expect(await db.trashed.count()).toBe(1);
    expect(useStore.getState().photos.map(p => p.status)).toEqual(['selected', 'rejected']);
  });
});
