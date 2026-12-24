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
    // Prima e cea cu oameni (are insigna de oameni).
    expect(cells[0].querySelector('.lx-trash-badge svg')).toBeTruthy();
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

  it('cu always, și un lot de 3 poze deschide previzualizarea (val 9, Y3-2)', async () => {
    const photos = Array.from({ length: 3 }, (_, i) => photo(`s${i}`));
    useStore.setState({ photos, collections: [], setStatus: vi.fn(), locale: 'ro' } as never);
    render(<TrashPreviewHost />);
    let verdict: Promise<TrashVerdict> = Promise.resolve(true);
    act(() => { verdict = passTrashGuard(photos.map(p => p.id), { always: true }); });
    expect(await screen.findAllByRole('button', { name: 'Păstreaz-o pe asta' })).toHaveLength(3);
    fireEvent.click(screen.getByText('Nu, stai'));
    await expect(verdict).resolves.toBe(false);
  });

  it('fără always, un lot de 3 poze trece fără previzualizare (pragul vechi rămâne)', async () => {
    const photos = Array.from({ length: 3 }, (_, i) => photo(`t${i}`));
    useStore.setState({ photos, collections: [], setStatus: vi.fn(), locale: 'ro' } as never);
    render(<TrashPreviewHost />);
    await expect(passTrashGuard(photos.map(p => p.id))).resolves.toBe(true);
    expect(screen.queryByText('Nu, stai')).toBeNull();
  });

  it('pozele din albume au insigna de album și linia de albume, iar cruțarea o scade din linie (val 9, Y3-7)', async () => {
    const photos = [photo('m0', { personNames: ['Mama'] }), ...Array.from({ length: 10 }, (_, i) => photo(`n${i}`))];
    useStore.setState({ photos, collections: [{ id: 'a1', name: 'Familie', createdAt: 0, memberIds: ['m0'] }], setStatus: vi.fn(async () => undefined), locale: 'ro' } as never);
    render(<TrashPreviewHost />);
    act(() => { void passTrashGuard(photos.map(p => p.id)); });
    expect(await screen.findByText(/Din albumele tale: 1\. Dacă pleacă, ies și din albume\./)).toBeTruthy();
    const cells = screen.getAllByRole('button', { name: 'Păstreaz-o pe asta' });
    expect(cells[0].querySelector('.lx-trash-badge svg')).toBeTruthy();
    fireEvent.click(cells[0]);
    expect(screen.queryByText(/Din albumele tale/)).toBeNull();
  });

  it('o a doua cerere suprapusă o încheie pe prima ca anulată (Muse val 11, K3-9)', async () => {
    const photos = Array.from({ length: 12 }, (_, i) => photo(`d${i}`));
    useStore.setState({ photos, collections: [], setStatus: vi.fn(), locale: 'ro' } as never);
    render(<TrashPreviewHost />);
    let first: Promise<TrashVerdict> = Promise.resolve(true);
    act(() => { first = passTrashGuard(photos.map(p => p.id)); });
    act(() => { void passTrashGuard(photos.map(p => p.id)); });
    await expect(first).resolves.toBe(false);
  });
});
