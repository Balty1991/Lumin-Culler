import { describe, expect, it, vi, beforeEach } from 'vitest';
import { sha256Hex } from './fileHash';

interface Row { id: string; dHash?: string; sizeBytes?: number; sha256?: string }
const photos = new Map<string, Row>();
const originals = new Map<string, { photoId: string; blob: Blob }>();
const updates: { id: string; sha256?: string }[] = [];

vi.mock('./db', () => ({
  db: {
    photos: {
      each: async (cb: (p: Row) => void) => { for (const p of photos.values()) cb(p); },
      update: async (id: string, changes: { sha256?: string }) => {
        updates.push({ id, sha256: changes.sha256 });
        const row = photos.get(id);
        if (row) row.sha256 = changes.sha256;
      }
    },
    originals: {
      get: async (id: string) => originals.get(id)
    }
  }
}));
vi.mock('./userIdle', () => ({ waitForUserIdle: async () => undefined }));

import { backfillLibraryHashes } from './libraryHashBackfill';

const blobA = new Blob(['continut-a']);
const blobB = new Blob(['continut-a']); // acelasi continut ca A: copii identice

beforeEach(() => {
  photos.clear(); originals.clear(); updates.length = 0;
  localStorage.clear();
  photos.set('a', { id: 'a', dHash: 'h1', sizeBytes: 10 });
  photos.set('b', { id: 'b', dHash: 'h1', sizeBytes: 10 });
  photos.set('c', { id: 'c', dHash: 'h1', sizeBytes: 10, sha256: 'deja' });
  photos.set('d', { id: 'd', dHash: 'h2', sizeBytes: 10 }); // singura in grupa ei
  photos.set('e', { id: 'e', dHash: 'h1', sizeBytes: 99 }); // alta dimensiune
  originals.set('a', { photoId: 'a', blob: blobA });
  originals.set('b', { photoId: 'b', blob: blobB });
  originals.set('d', { photoId: 'd', blob: new Blob(['singur']) });
});

describe('backfillLibraryHashes', () => {
  it('amprenteaza doar pozele fara amprenta din grupe cu pereche', async () => {
    const done = await backfillLibraryHashes(1_000_000);
    expect(done).toBe(2);
    const expected = await sha256Hex(blobA);
    expect(photos.get('a')?.sha256).toBe(expected);
    expect(photos.get('b')?.sha256).toBe(expected);
    expect(photos.get('d')?.sha256).toBeUndefined();
    expect(photos.get('e')?.sha256).toBeUndefined();
    expect(updates.map(u => u.id).sort()).toEqual(['a', 'b']);
  });

  it('nu reface trecerea in aceeasi zi', async () => {
    await backfillLibraryHashes(1_000_000);
    const again = await backfillLibraryHashes(1_000_000 + 3600_000);
    expect(again).toBe(0);
  });

  it('o poza fara original in baza ramane neamprentata, fara eroare', async () => {
    originals.delete('b');
    const done = await backfillLibraryHashes(1_000_000);
    expect(done).toBe(1);
    expect(photos.get('b')?.sha256).toBeUndefined();
  });
});
