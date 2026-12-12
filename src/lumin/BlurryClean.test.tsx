import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { BlurryClean } from './BlurryClean';

/**
 * Placa „Poze neclare" (redesign C+D, etapa 0 — P4): unealta e o placă
 * (.rc-tile) și placa întreagă e butonul. Etapa 0b: placa nu mai trimite
 * direct la coș — deschide foaia de previzualizare cu cadrul propus, iar
 * butonul „Mută în coș" din foaie cheamă același flux ca vechiul rând:
 * poarta Premium, apoi trashPhotos cu exact id-urile propuse (dialogul
 * Android e înăuntrul lui trashPhotos). Selecția din core/blurryClean e
 * neatinsă.
 * Galerie: o serie cu două cadre clare și unul ratat clar (claritate 2,
 * mult sub pragul conservator de propunere) → o singură propunere.
 */
const data = vi.hoisted(() => ({ photos: [] as PhotoView[] }));

vi.mock('../core/nativeMediaLibrary', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../core/nativeMediaLibrary')>();
  return { ...actual, isNativeMediaLibraryAvailable: () => true };
});
vi.mock('./useLxPhotos', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./useLxPhotos')>();
  return { ...actual, useLxPhotos: () => data.photos };
});

const photo = (id: string, sharpness: number): PhotoView => ({
  id, status: 'pending', groupId: 'g1', mediaUri: `content://${id}`,
  sizeBytes: 2_000_000, sharpness, exposure: 60, faceCount: 0,
  personNames: [], capturedAt: Date.now(), importedAt: Date.now(), fileName: `${id}.jpg`
} as unknown as PhotoView);

const trashPhotos = vi.fn(async (ids: string[]) => ({ cancelled: false, deleted: ids.length }));

function setup() {
  data.photos = [photo('clearA', 60), photo('clearB', 60), photo('blurry', 2)];
  trashPhotos.mockClear();
  useStore.setState({ locale: 'ro', trashPhotos, gatePremium: () => false } as never);
  render(<BlurryClean />);
}

describe('BlurryClean — placa „Poze neclare"', () => {
  it('arată placa cu numărul real de propuneri și eticheta uneltei', () => {
    setup();
    const tile = screen.getByText('Poze neclare').closest('.rc-tile') as HTMLElement;
    expect(tile).not.toBeNull();
    expect(tile.textContent).toContain('1');
    expect(tile.textContent).toContain('cadru mai clar');
  });

  it('atingerea plăcii deschide previzualizarea, fără să trimită nimic la coș', async () => {
    setup();
    fireEvent.click(screen.getByText('Poze neclare').closest('.rc-tile') as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Poze neclare');
    expect(trashPhotos).not.toHaveBeenCalled();
  });

  it('abia „Mută în coș" din foaie trimite la coș exact propunerea, prin același flux ca rândul', async () => {
    setup();
    fireEvent.click(screen.getByText('Poze neclare').closest('.rc-tile') as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /în coș/ }));
    await waitFor(() => expect(trashPhotos).toHaveBeenCalledTimes(1));
    expect(trashPhotos.mock.calls[0][0]).toEqual(['blurry']);
  });

  it('închiderea foii pe fundal nu trimite nimic la coș', async () => {
    setup();
    fireEvent.click(screen.getByText('Poze neclare').closest('.rc-tile') as HTMLElement);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(dialog);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(trashPhotos).not.toHaveBeenCalled();
  });

  it('fără propuneri, placa nu apare (ca rândul de azi)', () => {
    data.photos = [photo('clearA', 60), photo('clearB', 60)];
    useStore.setState({ locale: 'ro', trashPhotos, gatePremium: () => false } as never);
    const { container } = render(<BlurryClean />);
    expect(container.textContent).not.toContain('Poze neclare');
  });
});
