import { Suspense } from 'react';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { readyScreen, SCREEN_WAIT_MS, waitScreen } from './readyScreen';

it('odată adus, ecranul se desenează din prima, fără așteptare', async () => {
  const S = readyScreen(async () => () => <p>Galerie</p>);
  await S.load();
  const seen: string[] = [];
  render(<Suspense fallback={<i ref={() => { seen.push('gol'); }} />}><S /></Suspense>);
  expect(screen.getByText('Galerie')).toBeTruthy();
  expect(seen).toEqual([]);
});
it('neadus încă: așteaptă și apare singur', async () => {
  const S = readyScreen(async () => () => <p>Galerie</p>);
  render(<Suspense fallback={<p>aștept</p>}><S /></Suspense>);
  expect(screen.getByText('aștept')).toBeTruthy();
  expect(await screen.findByText('Galerie')).toBeTruthy();
});
it('un eșec nu se ține minte', async () => {
  const bring = vi.fn().mockRejectedValueOnce(new Error('rețea')).mockResolvedValue(() => <p>Galerie</p>);
  const S = readyScreen(bring);
  await expect(S.load()).rejects.toThrow('rețea');
  await expect(S.load()).resolves.toBeUndefined();
});
it('atingerea nu rămâne fără răspuns dacă ecranul nu vine', async () => {
  vi.useFakeTimers();
  const done = vi.fn();
  void waitScreen(readyScreen(() => new Promise(() => {}))).then(done);
  await vi.advanceTimersByTimeAsync(SCREEN_WAIT_MS);
  expect(done).toHaveBeenCalled();
  vi.useRealTimers();
});
