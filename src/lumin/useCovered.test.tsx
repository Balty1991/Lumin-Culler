import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCovered } from './useLxPhotos';
import { topOf } from './stories';
import { coverScore } from './beauty';
import type { PhotoView } from '../state/store';

describe('închiderea sortării peste o galerie mare', () => {
  let frames: FrameRequestCallback[] = [];
  beforeEach(() => {
    frames = []; vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', (n: number) => { frames[n - 1] = () => {}; });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const paint = () => act(() => { const now = frames; frames = []; now.forEach(f => f(0)); vi.runAllTimers(); });

  it('fila de dedesubt se trezește abia după ce sortarea a dispărut de pe ecran', () => {
    const { result, rerender } = renderHook(({ open }) => useCovered(open), { initialProps: { open: false } });
    expect(result.current).toBe(false);
    rerender({ open: true });
    expect(result.current).toBe(true);
    rerender({ open: false });
    expect(result.current).toBe(true);
    paint();
    expect(result.current).toBe(false);
  });

  it('deschisă din nou înainte de desen, rămâne acoperită', () => {
    const { result, rerender } = renderHook(({ open }) => useCovered(open), { initialProps: { open: true } });
    rerender({ open: false }); rerender({ open: true });
    paint();
    expect(result.current).toBe(true);
    rerender({ open: false }); paint();
    expect(result.current).toBe(false);
  });
});

it('cele mai bune n sunt exact cele dintr-o sortare întreagă, și la note egale', () => {
  const list = Array.from({ length: 400 }, (_, i) => ({ id: `p${i}`, aiScore: 50, aesthetic: (i * 37) % 11, faceCount: 0, personNames: i % 5 ? [] : ['Ana'], sceneTags: [], sharpness: 80, exposure: 50 }) as unknown as PhotoView);
  const sorted = [...list].sort((a, b) => coverScore(b) - coverScore(a));
  for (const n of [1, 12, 30, 500]) expect(topOf(list, n)).toEqual(sorted.slice(0, n));
});
