import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { CHROME_MS, Viewer } from './GalleryWall';
import { timeCards } from './TimeOverview';

const photo = (id: string, o: Partial<PhotoView> = {}): PhotoView => ({
  id, status: 'review', aiScore: 60, faceCount: 0, personNames: [], sceneTags: [], aiFactors: [], sharpness: 80, exposure: 50,
  allEyesOpen: true, bestSmile: 0, capturedAt: new Date(2025, 5, 1).getTime(), importedAt: 0, fileName: `${id}.jpg`, ...o
} as unknown as PhotoView);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

function open(index = 0) {
  const list = [photo('a'), photo('b')];
  const onClose = vi.fn(), onIndex = vi.fn();
  const setStatus = vi.fn(async () => undefined);
  useStore.setState({ locale: 'ro', photos: list, setStatus } as never);
  render(<Viewer list={list} index={index} onIndex={onIndex} onClose={onClose} />);
  const root = document.querySelector('.v38-viewer') as HTMLElement;
  return { root, stage: root.querySelector('.lx-viewer-stage') as HTMLElement, onClose, onIndex, setStatus };
}
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
/** jsdom nu are PointerEvent cu coordonate: se pun de mână. */
const pointer = (el: HTMLElement, type: string, x: number, y: number) => {
  const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  (el as unknown as { setPointerCapture: () => void }).setPointerCapture = () => {};
  act(() => { el.dispatchEvent(e); });
};

describe('vizualizatorul', () => {
  it('comenzile pleacă singure și revin la atingere', () => {
    const { root, stage } = open();
    expect(root.classList.contains('bare')).toBe(false);
    wait(CHROME_MS + 10);
    expect(root.classList.contains('bare')).toBe(true);
    pointer(stage, 'pointerdown', 100, 100); pointer(stage, 'pointerup', 100, 100);
    expect(root.classList.contains('bare')).toBe(false);
  });

  it('rămân cât e deschisă foaia cu detalii', () => {
    const { root } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Mai multe detalii' }));
    wait(CHROME_MS * 3);
    expect(root.classList.contains('bare')).toBe(false);
  });

  it('tragerea în jos închide, cea laterală schimbă poza', () => {
    const { stage, onClose, onIndex } = open();
    pointer(stage, 'pointerdown', 200, 200); pointer(stage, 'pointermove', 60, 210); pointer(stage, 'pointerup', 60, 210);
    expect(onIndex).toHaveBeenCalledWith(1);
    expect(onClose).not.toHaveBeenCalled();
    wait(500);
    pointer(stage, 'pointerdown', 200, 100); pointer(stage, 'pointermove', 205, 260); pointer(stage, 'pointerup', 205, 260);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('săgețile rămân pentru cititorul de ecran și tastatură; Păstrez / Nu păstrez hotărăsc', () => {
    const { onIndex, setStatus } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Poza următoare' }));
    expect(onIndex).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByRole('button', { name: 'Păstrez' }));
    expect(setStatus).toHaveBeenCalledWith('a', 'selected');
  });
});

describe('galeria pe ani și luni', () => {
  it('numără o singură dată fiecare poză; coperta e o păstrată cu oameni, nu cea cu scorul cel mai mare', () => {
    const jun = new Date(2025, 5, 3).getTime(), feb = new Date(2024, 1, 3).getTime();
    const list = [
      photo('obiect', { capturedAt: jun, status: 'selected', aiScore: 95 }),
      photo('om', { capturedAt: jun, status: 'selected', aiScore: 70, faceCount: 1 }),
      photo('scos', { capturedAt: jun, status: 'rejected', aiScore: 99, faceCount: 2 }),
      photo('vechi', { capturedAt: feb })
    ];
    const months = timeCards(list, 'months');
    expect(months.map(m => [m.count, m.kept, m.cover.id])).toEqual([[3, 2, 'om'], [1, 0, 'vechi']]);
    expect(timeCards(list, 'years').map(y => new Date(y.start).getFullYear())).toEqual([2025, 2024]);
  });
});
