import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { useLx } from './lxStore';
import { TodayScreen } from './TodayScreen';

const at = (h: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() + h * 60_000; };
const p = (id: string, extra: Partial<PhotoView> = {}): PhotoView => ({
  id, fileName: `${id}.jpg`, importedAt: at(1), capturedAt: at(1), personNames: [], sceneTags: [], faceCount: 0, aiScore: 60, sharpness: 80, status: 'selected', aiDecided: true, ...extra
} as unknown as PhotoView);

describe('ecranul Azi', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('cp.guess.done', '1');
    document.documentElement.removeAttribute('data-theme');
    useStore.setState({ locale: 'ro', photos: [], progress: null } as never);
    useLx.setState({ sortIds: null, reader: null, readerResult: null, sampleResult: null, tab: 'today' });
  });

  it('spune cifrele zilei și are un singur buton principal, care deschide alegerea', () => {
    useStore.setState({ photos: [p('a'), p('b'), p('c', { status: 'review' }), p('d', { status: 'rejected' })] });
    const { container } = render(<TodayScreen />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Azi ai făcut 4 poze. 2 merită păstrate.');
    expect(container.querySelectorAll('.v38-cta')).toHaveLength(1);
    fireEvent.click(screen.getByText('Vezi-le într-un minut'));
    expect(useLx.getState().sortIds).toHaveLength(4);
    expect(useLx.getState().sortRitual).toBe(true);
  });

  it('a doua zi după prima privire, Azi e despre azi, iar restul galeriei e un rând', () => {
    const photos = [p('a'), p('b'), p('c', { status: 'review' })];
    const day = 86_400_000;
    localStorage.setItem('cp.sample.done', '1');
    const store = (ago: number) => localStorage.setItem('cp.sample.result', JSON.stringify({ ids: ['a', 'b', 'c'], left: 8850, at: Date.now() - ago }));
    useStore.setState({ photos });
    store(0);
    const first = render(<TodayScreen />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Am văzut primele tale poze.');
    first.unmount();
    store(2 * day);
    render(<TodayScreen />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Azi ai făcut 3 poze. 2 merită păstrate.');
    expect(screen.getByText('Mai am de văzut 8850 de poze')).toBeTruthy();
  });

  it('nesigur: nu spune „merită”', () => {
    useStore.setState({ photos: ['a', 'b', 'c'].map(id => p(id, { facesPending: true })) });
    render(<TodayScreen />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Azi ai făcut 3 poze. Nu sunt sigur de ele.');
  });

  it('tema deschisă are titlul ei de album', () => {
    document.documentElement.setAttribute('data-theme', 'light');
    useStore.setState({ photos: [p('a'), p('b'), p('c', { status: 'review' })] });
    render(<TodayScreen />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Ziua ta,\nîn 2 poze');
    expect(screen.getByText('Alege din 3')).toBeTruthy();
  });

  it('„Mai multe” se construiește abia când îl deschizi', () => {
    useStore.setState({ photos: [p('a'), p('b'), p('c')] });
    const { container } = render(<TodayScreen />);
    expect(container.querySelector('.v38-more-body')).toBeNull();
    const more = container.querySelector('details')!;
    more.open = true;
    fireEvent(more, new Event('toggle'));
    expect(screen.getByText('Ziua pe larg')).toBeTruthy();
  });

  it('„0 păstrate, vezi care și de ce” nu se arată: nici singur, nici lângă alte cifre', () => {
    const openMore = (c: HTMLElement) => { const m = c.querySelector('details')!; m.open = true; fireEvent(m, new Event('toggle')); };
    useStore.setState({ photos: ['a', 'b', 'c'].map(id => p(id, { status: 'review' })) });
    const some = render(<TodayScreen />);
    openMore(some.container);
    expect(some.container.querySelector('.lx-today-break')!.textContent).toBe('3 de decis Vezi care și de ce ›');
    some.unmount();
    // Ziua are doar o captură de ecran: nicio poză de văzut.
    useStore.setState({ photos: [p('s', { aside: 'screenshot', status: 'review' }), p('t', { aside: 'screenshot' })] });
    const none = render(<TodayScreen />);
    openMore(none.container);
    expect(screen.getByText('Ziua pe larg')).toBeTruthy();
    expect(none.container.textContent).not.toMatch(/0 păstrate/);
  });

  it('fără poze: cere pozele, fără „Mai multe” gol', () => {
    const { container } = render(<TodayScreen />);
    expect(screen.getByText('Adaugă poze')).toBeTruthy();
    expect(container.querySelector('details')).toBeNull();
  });
});
