import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FirstMinuteCard } from './FirstMinuteCard';
import { useLx } from './lxStore';
import { useStore } from '../state/store';

describe('cifra din primul minut (Muse val 2, S4-7)', () => {
  beforeEach(() => { useStore.setState({ locale: 'ro' }); useLx.setState({ reader: null, wow: null, tab: 'today' }); });

  it('în timpul citirii, cu copii găsite: cifra și drumul spre Curățenie', () => {
    useLx.setState({ reader: { done: 40, total: 900 }, wow: { duplicates: 12, wastedBytes: 48_000_000, groups: 9 } });
    render(<FirstMinuteCard />);
    expect(screen.getByText(/Până acum: 12 copii identice/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Arată-mi' }));
    expect(useLx.getState().tab).toBe('clean');
  });

  it('fără copii sau fără citire: nu inventează nimic', () => {
    useLx.setState({ reader: { done: 40, total: 900 }, wow: { duplicates: 0, wastedBytes: 0, groups: 0 } });
    const { container } = render(<FirstMinuteCard />);
    expect(container.textContent).toBe('');
    useLx.setState({ reader: null, wow: { duplicates: 3, wastedBytes: 10, groups: 1 } });
    expect(container.textContent).toBe('');
  });
});
