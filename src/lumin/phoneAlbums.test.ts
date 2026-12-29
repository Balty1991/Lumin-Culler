import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlbumCopy } from '../core/albumExport';
import type { PhotoView } from '../state/store';

let blocked = false;
const copy = vi.fn<(album: string, items: { uri: string }[]) => Promise<AlbumCopy>>();
vi.mock('../core/albumExport', () => ({ canCopyAlbumOnDevice: () => true, phoneAlbumsBlocked: async () => blocked, copyAlbumToPictures: (a: string, i: { uri: string }[]) => copy(a, i) }));
const said: string[] = [];
const p = (id: string) => ({ id, fileName: `${id}.jpg`, mediaUri: `content://${id}`, status: 'selected', personNames: ['Mia'], importedAt: 1 }) as unknown as PhotoView;
const photos = ['a', 'b', 'c'].map(p);
vi.mock('../state/store', () => ({ useStore: { getState: () => ({ locale: 'ro', photos, setNotice: (s: string) => { said.push(s); } }) } }));
const { copyToPhoneAlbum, organizeKeptByMonth, organizeKeptByPeople } = await import('./phoneAlbums');

describe('albumele din galeria telefonului', () => {
  beforeEach(() => { localStorage.clear(); copy.mockReset(); said.length = 0; blocked = false; });

  it('poza care n-a ajuns se încearcă din nou, cele copiate nu', async () => {
    copy.mockResolvedValueOnce({ copied: 2, skipped: 1, failed: [1] }).mockResolvedValue({ copied: 1, skipped: 0, failed: [] });
    expect(await copyToPhoneAlbum('Mia', photos)).toBe(2);
    expect(await copyToPhoneAlbum('Mia', photos)).toBe(1);
    expect(copy.mock.calls[1][1].map(x => x.uri)).toEqual(['content://b']);
    await copyToPhoneAlbum('Mia', photos);
    expect(copy).toHaveBeenCalledTimes(2);
  });

  it('nimic copiat: nu spune „Gata” și nu ține minte că s-a făcut', async () => {
    copy.mockResolvedValue({ copied: 0, skipped: 3, failed: [0, 1, 2] });
    await copyToPhoneAlbum('Mia', photos);
    expect(said[said.length - 1]).toBe('N-a mers acum. Încearcă din nou puțin mai târziu.');
    await copyToPhoneAlbum('Mia', photos);
    expect(copy.mock.calls[1][1]).toHaveLength(3);
  });

  it('Android 8–9: spune de ce și ce e de făcut, fără să încerce', async () => {
    blocked = true;
    expect(await copyToPhoneAlbum('Mia', photos) + await organizeKeptByMonth() + await organizeKeptByPeople()).toBe(0);
    expect(copy).not.toHaveBeenCalled();
    expect(said).toHaveLength(3);
    expect(new Set(said).size).toBe(1);
    expect(said[0]).toContain('„Copia pozelor bune” din Setări');
    // Ținerea la zi, din fundal, nu bate la cap.
    said.length = 0;
    await organizeKeptByPeople(true);
    expect(said).toEqual([]);
  });
});
