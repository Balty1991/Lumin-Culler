import { beforeEach, expect, it, vi } from 'vitest';

/** Acces limitat (Android 14+): nativul ar redeschide fereastra „Selectează poze” la fiecare intrare pe Azi. */
const native = vi.hoisted(() => ({
  photosAccess: vi.fn(async () => ({ access: 'limited' })),
  galleryDateRange: vi.fn(async () => ({ granted: true })),
  galleryOverview: vi.fn(async () => ({ granted: false, totalCount: 0 })),
  photosInRange: vi.fn(async () => ({ granted: true, photos: [] }))
}));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => native, Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true, convertFileSrc: (u: string) => u } }));
import { allowGalleryPrompt, listPhotosInRange, readGalleryDateRange, readGalleryOverview } from './nativeMediaLibrary';

beforeEach(() => { vi.clearAllMocks(); });

it('cu acces limitat, citirile care pornesc singure nu deschid fereastra Android', async () => {
  allowGalleryPrompt();
  expect((await readGalleryDateRange()).granted).toBe(false);
  expect((await listPhotosInRange(0, 1)).granted).toBe(false);
  expect((await readGalleryOverview()).granted).toBe(false);
  expect(native.galleryDateRange).not.toHaveBeenCalled();
  expect(native.photosInRange).not.toHaveBeenCalled();
  expect(native.galleryOverview).not.toHaveBeenCalled();
});

it('cerut de om, din rubrica de permisiuni, o deschide', async () => {
  await readGalleryOverview(true);
  expect(native.galleryOverview).toHaveBeenCalledTimes(1);
});

it('cu acces complet, sau încă nehotărât după ce omul a pornit citirea, merge ca până acum', async () => {
  native.photosAccess.mockResolvedValueOnce({ access: 'full' }).mockResolvedValueOnce({ access: 'denied' });
  expect((await readGalleryDateRange()).granted).toBe(true);
  expect((await readGalleryDateRange()).granted).toBe(true);
});
