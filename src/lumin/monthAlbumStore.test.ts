import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../core/db';
import { useStore, type PhotoView } from '../state/store';
import { setPersonHidden } from './hiddenPeople';
import { useLx } from './lxStore';
import { removePhoto } from './monthAlbum';
import { ensureMonthAlbum, markAlbumSeen, readyMonthAlbum, restartAlbum, saveAlbum } from './monthAlbumStore';

const NOW = new Date(2027, 0, 3, 10).getTime(), ID = '2026-12';
const photos = (n: number, extra: Partial<PhotoView> = {}) => Array.from({ length: n }, (_, i) => {
  const at = new Date(2026, 11, 1 + i * 2, 12).getTime();
  return { id: `p${i}`, fileName: 'IMG.jpg', importedAt: at, capturedAt: at, personNames: [], faceCount: 1, aiScore: 60, sharpness: 80, status: 'selected', allEyesOpen: true, ...extra } as unknown as PhotoView;
});
const show = (list: PhotoView[]) => useStore.setState({ photos: list, collections: [], locale: 'ro' });

describe('ciorna din bază', () => {
  beforeEach(async () => { localStorage.clear(); await db.albums.clear(); useLx.setState({ readyAlbum: null }); show([]); });

  it('se face singură în primele zile, doar cu id-uri, iar după ziua 7 nu mai iese în față', async () => {
    show(photos(9));
    await ensureMonthAlbum(NOW);
    const rec = (await db.albums.get(ID))!;
    expect(rec.title).toBe('Decembrie 2026');
    expect(rec.pages.flatMap(p => p.photoIds)).toHaveLength(9);
    expect(useLx.getState().readyAlbum?.id).toBe(ID);
    expect(await readyMonthAlbum(new Date(2027, 0, 8).getTime())).toBeNull();
  });
  it('sub 6 poze: nicio ciornă, nimic pe Azi', async () => {
    show(photos(5));
    await ensureMonthAlbum(NOW);
    expect(await db.albums.count()).toBe(0);
    expect(useLx.getState().readyAlbum).toBeNull();
  });
  it('schimbat de om sau exportat: nu se mai recalculează', async () => {
    show(photos(9));
    await ensureMonthAlbum(NOW);
    const mine = removePhoto((await db.albums.get(ID))!, 'p3', NOW);
    await saveAlbum(mine);
    show([...photos(9), ...photos(1, { id: 'new', aiScore: 99, personNames: ['Mia'] })]);
    await ensureMonthAlbum(NOW + 1);
    expect((await db.albums.get(ID))!.pages).toEqual(mine.pages);
  });
  it('un om ascuns între timp scoate albumul din față când nu mai rămân poze', async () => {
    show(photos(9, { personNames: ['Fostul'] }));
    await ensureMonthAlbum(NOW);
    setPersonHidden('Fostul', true);
    expect(await readyMonthAlbum(NOW)).toBeNull();
  });
  it('închis de pe Azi rămâne închis; alegerea de la capăt păstrează dreptul la export', async () => {
    show(photos(9));
    await ensureMonthAlbum(NOW);
    await markAlbumSeen(ID);
    await ensureMonthAlbum(NOW + 1000);
    expect(useLx.getState().readyAlbum?.seen).toBe(true);
    const mine = { ...removePhoto((await db.albums.get(ID))!, 'p3', NOW), unlocked: true };
    const out = (await restartAlbum(mine, NOW))!;
    expect(out.unlocked).toBe(true);
    expect(out.edited).toBeUndefined();
    expect(out.pages.flatMap(p => p.photoIds)).toContain('p3');
  });
});
