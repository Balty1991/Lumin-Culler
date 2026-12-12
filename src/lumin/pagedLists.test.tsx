import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { groupDays } from './days';
import { DayCards } from './DaysScreen';

/**
 * Listele paginate la derulare (usePaged): vederea „Pe zile” monta TOATE
 * cărțile dintr-o dată — la o galerie mare, peste o mie de cărți, fiecare cu
 * miniaturi — și îngheța la deschidere pe telefoanele medii. Acum: câte o
 * pagină, restul când santinela ajunge lângă ecran.
 */
const callbacks: ((entries: { isIntersecting: boolean }[]) => void)[] = [];
class MockIO {
  constructor(cb: (entries: { isIntersecting: boolean }[]) => void) { callbacks.push(cb); }
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('IntersectionObserver', MockIO);

const DAY = 86_400_000;
function photosOverDays(daysCount: number): PhotoView[] {
  const base = new Date(2021, 0, 1).getTime();
  const out: PhotoView[] = [];
  for (let d = 0; d < daysCount; d++) {
    for (let k = 0; k < 2; k++) {
      out.push({
        id: `d${d}p${k}`, status: 'selected', aiScore: 60, aiDecided: true, faceCount: 0,
        personNames: [], sharpness: 80, exposure: 50, allEyesOpen: true, bestSmile: 0,
        sceneTags: [], aiFactors: [], sizeBytes: 1_000_000,
        capturedAt: base + d * DAY + k * 60_000, importedAt: base + d * DAY
      } as unknown as PhotoView);
    }
  }
  return out;
}

describe('cărțile de zi, paginate', () => {
  it('arată o pagină, apoi încă una când santinela e pe ecran', () => {
    useStore.setState({ locale: 'ro' } as never);
    const days = groupDays(photosOverDays(120));
    expect(days.length).toBe(120);
    const { container } = render(<DayCards days={days} />);
    expect(container.querySelectorAll('.lx-daycard').length).toBe(40);
    act(() => { for (const cb of callbacks) cb([{ isIntersecting: true }]); });
    expect(container.querySelectorAll('.lx-daycard').length).toBe(80);
    act(() => { for (const cb of callbacks) cb([{ isIntersecting: true }]); });
    expect(container.querySelectorAll('.lx-daycard').length).toBe(120);
  });

  it('o listă scurtă se arată toată, fără paginare', () => {
    useStore.setState({ locale: 'ro' } as never);
    const days = groupDays(photosOverDays(5));
    const { container } = render(<DayCards days={days} />);
    expect(container.querySelectorAll('.lx-daycard').length).toBe(5);
  });
});
