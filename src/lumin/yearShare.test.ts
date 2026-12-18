import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PhotoView } from '../state/store';
import { renderYearCard, shareCard } from './shareCards';
import { buildYearCard, shareYear } from './yearShare';

vi.mock('../state/store', () => ({ useStore: { getState: () => ({ locale: 'ro' }) } }));
vi.mock('../core/previewUrlCache', () => ({ getDisplayUrl: async (id: string) => `blob:${id}` }));
vi.mock('./shareCards', () => ({
  renderYearCard: vi.fn(async () => new Blob(['card'], { type: 'image/jpeg' })),
  shareCard: vi.fn(async () => {}),
}));

const base = { importedAt: 0, personNames: [], faceCount: 0, aiScore: 50, status: 'selected' } as unknown as PhotoView;
const p = (id: string, month: number): PhotoView => ({ ...base, id, capturedAt: new Date(2026, month, 5, 12).getTime() } as PhotoView);
const photos = Array.from({ length: 24 }, (_, i) => p(`p${i}`, i % 12));

describe('cardul anului, construit pentru previzualizare', () => {
  beforeEach(() => vi.clearAllMocks());

  it('întoarce blob-ul randat și NU îl trimite singur', async () => {
    const blob = await buildYearCard(photos, 2026);
    expect(blob).toBeInstanceOf(Blob);
    expect(renderYearCard).toHaveBeenCalledTimes(1);
    expect(shareCard).not.toHaveBeenCalled();
  });

  it('întoarce null pentru un an cu prea puține poze, fără randare', async () => {
    expect(await buildYearCard(photos, 2025)).toBeNull();
    expect(renderYearCard).not.toHaveBeenCalled();
  });

  it('shareYear rămâne fluxul direct al Asistentului: construiește și trimite', async () => {
    await expect(shareYear(photos, 2026)).resolves.toBe(true);
    expect(shareCard).toHaveBeenCalledTimes(1);
    expect(vi.mocked(shareCard).mock.calls[0][1]).toBe('cherrypic-2026.jpg');
  });
});
