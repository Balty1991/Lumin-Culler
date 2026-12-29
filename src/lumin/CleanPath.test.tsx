import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { settleFreeCleanup, useStore, type PhotoView } from '../state/store';
import { recordFreed } from '../core/freedSpace';
import { CleanPath, useCleanPath } from './CleanPath';
import { cleanCategories } from './cleanCategories';
import { FREE_CLEANUP_STORAGE_KEY, freeCleanupMonthKey } from './freeCleanupStatus';

/**
 * Pozele în plus din Ordine: categoriile nu se suprapun, deci cifra de sus e suma lor; nimic nu pleacă
 * fără foaia cu pozele; „Le luăm pe rând” numără ca O curățenie a lunii; finalul spune ce s-a
 * eliberat de fapt. Preia și verificările fostei plăci „Poze neclare” (BlurryClean).
 */
vi.mock('../core/nativeMediaLibrary', async orig => ({
  ...(await orig<typeof import('../core/nativeMediaLibrary')>()), isNativeMediaLibraryAvailable: () => true
}));

const NOW = Date.now();
const photo = (id: string, o: Partial<PhotoView> = {}): PhotoView => ({
  id, status: 'review', mediaUri: `content://${id}`, sizeBytes: 2_000_000, sharpness: 60, exposure: 60, faceCount: 0,
  personNames: [], sceneTags: [], aiScore: 50, capturedAt: NOW - 86_400_000, importedAt: NOW, fileName: `${id}.jpg`, ...o
} as unknown as PhotoView);

/** O serie cu un cadru ratat clar, o captură veche și 21 de poze la „Nu păstrez”. */
const gallery = () => [
  photo('clearA', { groupId: 'g1', aiScore: 80 }), photo('clearB', { groupId: 'g1' }), photo('blurry', { groupId: 'g1', sharpness: 2 }),
  photo('shot', { aside: 'screenshot', capturedAt: NOW - 40 * 86_400_000 }),
  ...Array.from({ length: 21 }, (_, i) => photo(`no${i}`, { status: 'rejected', aiDecided: false }))
];

const remove = (ids: string[]) => {
  useStore.setState(s => ({ photos: s.photos.filter(p => !ids.includes(p.id)) }));
  recordFreed(ids.length * 2_000_000);
  return { deleted: ids.length, skipped: 0, cancelled: false };
};
const trashPhotos = vi.fn(async (ids: string[], _o?: unknown) => remove(ids));
const deleteRejectedPhotos = vi.fn(async (ids: string[], _o?: unknown) => remove(ids));
const gatePremium = vi.fn((_r?: string) => false);

function Host() {
  const photos = useStore(s => s.photos);
  return <CleanPath photos={photos} path={useCleanPath(photos)} onSeeTrashed={() => {}} top={now => <p data-testid="acum">{now.count}|{now.open.join()}</p>} />;
}
const row = (name: string) => screen.getByText(name).closest('.v38-cat') as HTMLElement;
const go = async () => fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /în coș/ }));

beforeEach(() => {
  localStorage.clear();
  trashPhotos.mockClear(); deleteRejectedPhotos.mockClear(); gatePremium.mockClear();
  useStore.setState({ locale: 'ro', photos: gallery(), collections: [], premiumLocked: true, trashPhotos, deleteRejectedPhotos, gatePremium } as never);
});

describe('categoriile', () => {
  it('o poză stă într-una singură: suma lor e cifra de sus', () => {
    const cats = cleanCategories(gallery(), ['clearB']);
    const by = Object.fromEntries(cats.map(c => [c.kind, c.list.map(p => p.id)]));
    expect(by.dupes).toEqual(['clearB']);
    expect(by.blurry).toEqual(['blurry']);
    expect(by.shots).toEqual(['shot']);
    expect(by.series).toEqual([]);
    const all = cats.flatMap(c => c.list.map(p => p.id));
    expect(new Set(all).size).toBe(all.length);
  });
  it('familia scoasă de AI și pozele păstrate nu se numără', () => {
    const cats = cleanCategories([photo('mia', { status: 'rejected', aiDecided: true, personNames: ['Mia'] }), photo('ok', { status: 'selected' })], ['ok']);
    expect(cats.every(c => c.list.length === 0)).toBe(true);
  });
});

describe('drumul', () => {
  it('atingerea unei categorii arată pozele, fără să trimită nimic; „Renunț” închide', async () => {
    render(<Host />);
    expect(row('Poze neclare').textContent).toContain('o poză');
    fireEvent.click(row('Poze neclare'));
    const dialog = await screen.findByRole('dialog');
    expect(trashPhotos).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Renunț' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(trashPhotos).not.toHaveBeenCalled();
  });

  it('„Mută în coș” trimite exact categoria, apoi finalul spune ce s-a eliberat', async () => {
    render(<Host />);
    fireEvent.click(row('Poze neclare'));
    await go();
    await waitFor(() => expect(trashPhotos.mock.calls[0][0]).toEqual(['blurry']));
    const end = await screen.findByRole('dialog', { name: 'Gata' });
    expect(end.textContent).toContain('O poză în plus a plecat');
    expect(end.textContent).toContain('Ai eliberat 2 MB.');
    fireEvent.click(within(end).getByRole('button', { name: 'Gata' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('ce e la „Nu păstrez” se șterge gratuit, fără poarta Pro', async () => {
    render(<Host />);
    fireEvent.click(row('Puse la „Nu păstrez”'));
    await go();
    await waitFor(() => expect(deleteRejectedPhotos).toHaveBeenCalledTimes(1));
    expect(deleteRejectedPhotos.mock.calls[0][0]).toHaveLength(21);
    expect(gatePremium).not.toHaveBeenCalled();
  });

  it('„Le luăm pe rând” trece prin toți pașii și trece poarta lunii o singură dată', async () => {
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Le luăm pe rând' }));
    // Pasul 1: seriile, sărite; apoi neclarele, capturile și „Nu păstrez”.
    fireEvent.click(await screen.findByRole('button', { name: 'Sari peste' }));
    await screen.findByText('Pasul 2 din 4');
    await go();
    await screen.findByText('Pasul 3 din 4');
    await go();
    await screen.findByText('Pasul 4 din 4');
    await go();
    const end = await screen.findByRole('dialog', { name: 'Gata' });
    expect(end.textContent).toContain('23 de poze în plus au plecat');
    expect(end.textContent).toContain('46 MB');
    expect(gatePremium).toHaveBeenCalledTimes(1);
  });

  it('anulat în fereastra Android: rămâi la același pas', async () => {
    trashPhotos.mockResolvedValueOnce({ deleted: 0, skipped: 0, cancelled: true });
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Le luăm pe rând' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sari peste' }));
    await screen.findByText('Pasul 2 din 4');
    await go();
    await waitFor(() => expect(trashPhotos).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Pasul 2 din 4')).toBeTruthy();
  });

  it('cu luna folosită, cifra de sus numără doar ce se poate gratuit acum', () => {
    localStorage.setItem(FREE_CLEANUP_STORAGE_KEY, freeCleanupMonthKey(new Date()));
    render(<Host />);
    // Doar seriile și „Nu păstrez” (21); fără neclare și capturi, care țin de curățenia lunii.
    expect(screen.getByTestId('acum').textContent).toBe('21|series,rejected');
    expect(screen.getByText(/Folosită\. Se reface gratuit/)).toBeTruthy();
    // Drumul spre Pro rămâne la o atingere, lângă ce ține de el, nu ca buton principal.
    fireEvent.click(screen.getByRole('button', { name: 'Vezi Pro' }));
    expect(gatePremium).toHaveBeenCalledWith('cleanup');
  });

  it('poarta deschisă lasă foaia deschisă și nu mută nimic', async () => {
    gatePremium.mockReturnValueOnce(true);
    render(<Host />);
    fireEvent.click(row('Capturi de ecran vechi'));
    await go();
    expect(trashPhotos).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    settleFreeCleanup(0);
  });
});
