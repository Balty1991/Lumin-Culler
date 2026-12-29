import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { useArchive } from './archive';
import { buildCoverage, monthStart, withoutTucked } from './coverage';
import { galleryOrder } from './galleryOrder';
import { useTuckedPhotos } from './useLxPhotos';

describe('buildCoverage', () => {
  it('compares the gallery with what the AI has seen, month by month', () => {
    const oct = monthStart(new Date(2026, 9, 10).getTime());
    const sep = monthStart(new Date(2026, 8, 10).getTime());
    const rows = buildCoverage(new Map([[oct, 10], [sep, 40]]), [
      { capturedAt: new Date(2026, 9, 2).getTime(), importedAt: 0, status: 'selected' },
      { capturedAt: new Date(2026, 9, 3).getTime(), importedAt: 0, status: 'review' }
    ]);
    expect(rows).toEqual([
      expect.objectContaining({ start: oct, inGallery: 10, seen: 2, waiting: 1 }),
      expect.objectContaining({ start: sep, inGallery: 40, seen: 0, waiting: 0 })
    ]);
  });
});

describe('pozele private și cele din arhivă', () => {
  it('sunt citite, deci nu țin luna „citită în parte”', () => {
    const at = (m: number, d = 3) => new Date(2025, m, d).getTime();
    const all = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, capturedAt: at(i % 2, 1 + (i % 20)), importedAt: 0, status: 'selected' }) as unknown as PhotoView);
    const counts = new Map([[monthStart(at(0)), 20], [monthStart(at(1)), 20]]);
    const seen = all.slice(0, 30), tucked = all.slice(30), now = at(6);
    expect(galleryOrder(seen, counts, new Set(), now)).toMatchObject({ sure: false, done: 0 });
    expect(galleryOrder(seen, withoutTucked(counts, tucked), new Set(), now)).toMatchObject({ sure: true, done: 2, count: 2, unread: 0 });
    // O poză fără loc în numărătoare nu scade nimic de la altele.
    expect(withoutTucked(counts, [{ importedAt: at(9) }])).toEqual(counts);
  });

  it('hook-ul le găsește, doar pe cele din telefon', () => {
    const photo = (id: string, mediaUri?: string) => ({ id, mediaUri, importedAt: 1, status: 'selected' }) as unknown as PhotoView;
    useStore.setState({ photos: [photo('mia', 'content://1'), photo('ana', 'content://2'), photo('rex', 'content://3'), photo('web')], collections: [{ id: 'v', name: 'v', isPrivate: true, memberIds: ['ana', 'web'] }] } as never);
    act(() => useArchive.getState().add(['rex']));
    expect(renderHook(() => useTuckedPhotos()).result.current.map(p => p.id)).toEqual(['ana', 'rex']);
    act(() => { useArchive.getState().remove(['rex']); useStore.setState({ photos: [], collections: [] }); });
  });
});
