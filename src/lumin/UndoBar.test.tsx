import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLastTrash, noteLastTrash, setLastTrash } from '../state/lastTrash';
import { useLx } from './lxStore';
import { UndoBar } from './UndoBar';

const shown = () => screen.queryByRole('status');
describe('un singur mesaj după ștergere', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { act(() => clearLastTrash()); vi.useRealTimers(); });
  it('pleacă după 7 secunde', () => {
    render(<UndoBar />);
    act(() => { setLastTrash(['a', 'b', 'c']); noteLastTrash('Am mutat 3 poze în coș.', ' 1 favorită a rămas.'); });
    expect(shown()?.textContent).toContain('1 favorită a rămas.');
    act(() => { vi.advanceTimersByTime(6_500); });
    expect(shown()).not.toBeNull();
    act(() => { vi.advanceTimersByTime(700); });
    expect(shown()).toBeNull();
  });
  it('pleacă și când schimbi ecranul, dar nu din cauza ștergerii însăși', () => {
    render(<UndoBar />);
    act(() => setLastTrash(['a']));
    act(() => { useLx.getState().setTab('clean'); });
    expect(shown()).not.toBeNull();
    act(() => { vi.advanceTimersByTime(2_000); useLx.getState().setTab('days'); });
    expect(shown()).toBeNull();
  });
});
