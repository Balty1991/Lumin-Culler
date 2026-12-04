import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { passTrashGuard, type TrashVerdict } from '../state/lastTrash';
import { TrashPreviewHost } from './TrashPreview';

/**
 * Previzualizarea coșului: spune de ce pleacă pozele, arată întâi pozele cu oameni,
 * iar o poză atinsă rămâne (trece la Păstrez și nu mai pleacă).
 */
const photo = (id: string, o: Partial<PhotoView> = {}): PhotoView => ({
  id, status: 'rejected', aiScore: 30, aiDecided: true, faceCount: 0, personNames: [], sharpness: 80, exposure: 50,
  allEyesOpen: true, bestSmile: 0, sceneTags: [], aiFactors: [], sizeBytes: 1_000_000, ...o
} as unknown as PhotoView);

describe('previzualizarea coșului', () => {
  it('arată motivele, pune oamenii primii și lasă o poză atinsă să rămână', async () => {
    const setStatus = vi.fn(async () => undefined);
    const photos = [
      ...Array.from({ length: 10 }, (_, i) => photo(`m${i}`, { sharpness: 5 })),
      photo('mama', { personNames: ['Mama'], groupId: 'g' })
    ];
    useStore.setState({ photos, setStatus, locale: 'ro' } as never);
    render(<TrashPreviewHost />);
    let verdict: Promise<TrashVerdict> = Promise.resolve(false);
    act(() => { verdict = passTrashGuard(photos.map(p => p.id)); });
    expect(await screen.findByText('Mișcate: 10')).toBeTruthy();
    expect(screen.getByText(/Cu oameni în cadru: 1/)).toBeTruthy();
    const cells = screen.getAllByRole('button', { name: 'Păstreaz-o pe asta' });
    // Prima e cea cu oameni (are insigna 👤).
    expect(cells[0].textContent).toContain('👤');
    fireEvent.click(cells[0]);
    fireEvent.click(screen.getByText(/Da, mută 10/));
    await expect(verdict).resolves.toEqual({ keep: ['mama'] });
    expect(setStatus).toHaveBeenCalledWith('mama', 'selected');
  });

  it('„Nu, stai” nu atinge nimic', async () => {
    const photos = Array.from({ length: 11 }, (_, i) => photo(`p${i}`));
    useStore.setState({ photos, setStatus: vi.fn(), locale: 'ro' } as never);
    render(<TrashPreviewHost />);
    let verdict: Promise<TrashVerdict> = Promise.resolve(true);
    act(() => { verdict = passTrashGuard(photos.map(p => p.id)); });
    fireEvent.click(await screen.findByText('Nu, stai'));
    await expect(verdict).resolves.toBe(false);
  });
});
