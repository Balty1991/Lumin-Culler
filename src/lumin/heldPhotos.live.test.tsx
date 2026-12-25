import { act, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useStore, type PhotoView } from '../state/store';
import { useLx } from './lxStore';
import { usePacedPhotos } from './useLxPhotos';

const ph = (id: string, status: string): PhotoView => ({ id, status, aiDecided: true } as PhotoView);
const Kept = () => <p>{usePacedPhotos().filter(p => p.status === 'selected').length} păstrate</p>;
const put = (...photos: PhotoView[]) => act(() => useStore.setState({ photos }));

beforeEach(() => { vi.useFakeTimers(); put(); act(() => useLx.setState({ tab: 'today', reader: null })); put(ph('a', 'selected'), ph('b', 'pending')); });

it('recalcularea din fundal nu schimbă cifra privită; trecerea pe alt ecran o aduce la zi', () => {
  render(<Kept />);
  expect(screen.getByText('1 păstrate')).toBeTruthy();
  put(ph('a', 'selected'), ph('b', 'selected'));
  act(() => { vi.advanceTimersByTime(60_000); });
  expect(screen.getByText('1 păstrate')).toBeTruthy();
  act(() => useLx.setState({ tab: 'days' }));
  expect(screen.getByText('2 păstrate')).toBeTruthy();
  vi.useRealTimers();
});
