/**
 * Muse val 14 (D-3): lanțul de după Azi trimitea la softenAutoRejects toate id-urile galeriei,
 * iar bulkGet-ul dintr-o bucată bloca interfața ~13 s la 30.000 de poze. Acum se filtrează
 * întâi în memorie: baza e citită doar pentru candidații reali, iar rezultatul e același.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore, type PhotoView } from './store';
import { db, type PhotoRecord } from '../core/db';

const rec = (id: string, status: PhotoRecord['status'], aiDecided: boolean): PhotoRecord => ({
  id, fileName: `${id}.jpg`, importedAt: 1, capturedAt: 1, width: 10, height: 10, dHash: 'f0', status, aiDecided, groupId: '', sizeBytes: 1
} as PhotoRecord);

beforeEach(async () => {
  await db.photos.clear();
  useStore.setState({ photos: [] });
});

describe('softenAutoRejects / softenAutoKeeps — fără citirea întregii baze', () => {
  it('citește din bază doar candidații și schimbă exact refuzurile AI-ului', async () => {
    const recs = [
      ...Array.from({ length: 400 }, (_, i) => rec(`k${i}`, 'selected', false)),
      rec('ai-no', 'rejected', true), rec('ai-no2', 'rejected', true), rec('human-no', 'rejected', false), rec('ai-yes', 'selected', true)
    ];
    await db.photos.bulkPut(recs);
    useStore.setState({ photos: recs.map(r => ({ ...r, personNames: [] }) as unknown as PhotoView) });
    const spy = vi.spyOn(db.photos, 'bulkGet');
    const n = await useStore.getState().softenAutoRejects(recs.map(r => r.id));
    expect(n).toBe(2);
    const asked = spy.mock.calls.flatMap(c => c[0] as string[]);
    // De două ori candidații (planul, apoi starea de acum, la scriere), niciodată restul bibliotecii.
    expect([...new Set(asked)].sort()).toEqual(['ai-no', 'ai-no2']);
    expect((await db.photos.get('ai-no'))?.status).toBe('review');
    expect((await db.photos.get('human-no'))?.status).toBe('rejected');
    expect(useStore.getState().photos.find(p => p.id === 'ai-no2')?.status).toBe('review');
    spy.mockClear();
    expect(await useStore.getState().softenAutoKeeps(recs.map(r => r.id))).toBe(1);
    expect([...new Set(spy.mock.calls.flatMap(c => c[0] as string[]))]).toEqual(['ai-yes']);
    spy.mockRestore();
  });
});
