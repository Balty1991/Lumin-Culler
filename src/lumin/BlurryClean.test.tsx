import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { BlurryClean } from './BlurryClean';

/**
 * Placa „Poze neclare" (redesign C+D, etapa 0 — P4): unealta e o placă
 * (.rc-tile) și placa întreagă e butonul. Testul verifică paritatea cu
 * vechiul rând: aceeași propunere (selecția din core/blurryClean, neatinsă)
 * și același flux la atingere — poarta Premium, apoi trashPhotos cu exact
 * id-urile propuse (dialogul Android e înăuntrul lui trashPhotos).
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

  it('atingerea plăcii trimite la coș exact propunerea, prin același flux ca rândul', async () => {
    setup();
    fireEvent.click(screen.getByText('Poze neclare').closest('.rc-tile') as HTMLElement);
    await waitFor(() => expect(trashPhotos).toHaveBeenCalledTimes(1));
    expect(trashPhotos.mock.calls[0][0]).toEqual(['blurry']);
  });

  it('fără propuneri, placa nu apare (ca rândul de azi)', () => {
    data.photos = [photo('clearA', 60), photo('clearB', 60)];
    useStore.setState({ locale: 'ro', trashPhotos, gatePremium: () => false } as never);
    const { container } = render(<BlurryClean />);
    expect(container.textContent).not.toContain('Poze neclare');
  });
});
