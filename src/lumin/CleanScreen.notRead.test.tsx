/** S5-1 (Muse val 2): Curățenia nu spune „Galeria e curată” înainte de prima citire. */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

let native = true;
vi.mock('../core/nativeMediaLibrary', async orig => ({
  ...(await orig<typeof import('../core/nativeMediaLibrary')>()),
  isNativeMediaLibraryAvailable: () => native
}));

import { CleanScreen } from './CleanScreen';
import { useStore } from '../state/store';
import { useLx } from './lxStore';

describe('Curățenia înainte de prima citire', () => {
  beforeEach(() => {
    localStorage.clear();
    useStore.setState({ locale: 'ro', photos: [], progress: null });
    useLx.setState({ reader: null });
  });

  it('galeria necitită: spune că n-a citit, cu drum spre citire', () => {
    native = true;
    render(<CleanScreen />);
    expect(screen.getByText('Nu ți-am citit încă galeria')).toBeTruthy();
    expect(screen.queryByText('Galeria e curată')).toBeNull();
    expect(screen.getByRole('button', { name: 'Vezi citirea' })).toBeTruthy();
  });

  it('citirea pornită și terminată fără nimic: rămâne „curată”', () => {
    native = true;
    localStorage.setItem('lumin-gallery-read-started', '1');
    render(<CleanScreen />);
    expect(screen.queryByText('Nu ți-am citit încă galeria')).toBeNull();
  });

  it('pe web, fără galerie nativă, placa rămâne ca înainte', () => {
    native = false;
    render(<CleanScreen />);
    expect(screen.queryByText('Nu ți-am citit încă galeria')).toBeNull();
  });
});
