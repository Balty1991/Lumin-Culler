import 'fake-indexeddb/auto';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { useLx } from './lxStore';
import { SwipeSort } from './SwipeSort';
import { readSortSession, remainingOf } from './sortSession';

/**
 * Reluarea sortării: ieși la jumătate, te întorci — lotul continuă cu exact
 * pozele rămase, hotărâtele nu se mai întreabă. Textele ofertei sunt cheile
 * lx.sort.resume* (intrate în dicționare la integrarea valului 4) — testul
 * caută propozițiile reale și comportamentul.
 */
const photo = (id: string): PhotoView => ({
  id, status: 'review', aiScore: 90, aiDecided: true, faceCount: 0, personNames: [], sceneTags: [], aiFactors: [], createdAt: 1_700_000_000_000
} as unknown as PhotoView);

const wait = (ms: number) => act(async () => { await new Promise(r => setTimeout(r, ms)); });

beforeEach(() => {
  try { localStorage.clear(); } catch { /* */ }
});

describe('reluarea sortării de unde ai rămas', () => {
  it('sesiune la jumătate → oferta de continuare → pachetul e exact ce a rămas', async () => {
    const setStatus = vi.fn(async () => undefined);
    const four = ['a', 'b', 'c', 'd'].map(photo);
    useStore.setState({ photos: four, setStatus, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(['a', 'b', 'c', 'd']); });
    const first = render(<SwipeSort />);
    const keep = () => fireEvent.click(first.container.querySelector('.lx-round.keep') as HTMLElement);
    expect(await screen.findByText('1 din 4')).toBeTruthy();
    keep(); await wait(300);
    keep(); await wait(300);
    // Ieși la jumătate: starea lotului e deja scrisă, fără niciun „salvează” explicit.
    first.unmount();
    const saved = readSortSession();
    expect(saved).not.toBeNull();
    expect(remainingOf(saved!)).toEqual(['c', 'd']);

    // Te întorci la același lot: pachetul reia direct (val 19, C-7), fără ecran de ofertă,
    // cu exact pozele rămase: prima e c, totalul e 2; rândul de reluare stă deasupra.
    act(() => { useLx.getState().openSort(['a', 'b', 'c', 'd']); });
    render(<SwipeSort />);
    expect(await screen.findByText('1 din 2')).toBeTruthy();
    expect(screen.getByText('Lotul neterminat · mai ai 2 poze')).toBeTruthy();
    setStatus.mockClear();
    fireEvent.click(document.querySelector('.lx-round.keep') as HTMLElement);
    expect(setStatus).toHaveBeenLastCalledWith('c', 'selected');
  }, 20000);

  it('„lot nou” șterge starea salvată și pachetul pornește întreg', async () => {
    const setStatus = vi.fn(async () => undefined);
    const four = ['a', 'b', 'c', 'd'].map(photo);
    useStore.setState({ photos: four, setStatus, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(['a', 'b', 'c', 'd']); });
    const first = render(<SwipeSort />);
    fireEvent.click(first.container.querySelector('.lx-round.keep') as HTMLElement);
    await wait(300);
    first.unmount();
    expect(readSortSession()).not.toBeNull();

    act(() => { useLx.getState().openSort(['a', 'b', 'c', 'd']); });
    render(<SwipeSort />);
    expect(await screen.findByText('1 din 3')).toBeTruthy();
    fireEvent.click(screen.getByText('Începe lotul de la capăt'));
    expect(await screen.findByText('1 din 4')).toBeTruthy();
    expect(readSortSession()).toBeNull();
  }, 20000);

  it('o atingere din timpul zborului nu se pierde: se aplică pe cardul următor (val 19, C-3)', async () => {
    const setStatus = vi.fn(async () => undefined);
    useStore.setState({ photos: ['a', 'b', 'c'].map(photo), setStatus, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(['a', 'b', 'c']); });
    const { container } = render(<SwipeSort />);
    expect(await screen.findByText('1 din 3')).toBeTruthy();
    const keep = () => fireEvent.click(container.querySelector('.lx-round.keep') as HTMLElement);
    keep(); keep();
    await wait(700);
    expect(setStatus).toHaveBeenCalledWith('a', 'selected');
    expect(setStatus).toHaveBeenCalledWith('b', 'selected');
    expect(await screen.findByText('3 din 3')).toBeTruthy();
  }, 20000);

  it('✕ la jumătate, cu decizii: foaia de ieșire, cu „Continuă sortarea” înapoi în pachet (val 19, C-4)', async () => {
    const setStatus = vi.fn(async () => undefined);
    useStore.setState({ photos: ['a', 'b', 'c'].map(photo), setStatus, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(['a', 'b', 'c']); });
    const { container } = render(<SwipeSort />);
    expect(await screen.findByText('1 din 3')).toBeTruthy();
    fireEvent.click(container.querySelector('.lx-round.keep') as HTMLElement);
    await wait(300);
    fireEvent.click(screen.getByLabelText('Închide'));
    expect(await screen.findByText('Închizi sortarea?')).toBeTruthy();
    expect(screen.getByText('Mai sunt 2 nehotărâte în lot')).toBeTruthy();
    fireEvent.click(screen.getByText('Continuă sortarea'));
    expect(await screen.findByText('2 din 3')).toBeTruthy();
  }, 20000);

  it('lot terminat → starea salvată se șterge, nu rămâne nimic de reluat', async () => {
    const setStatus = vi.fn(async () => undefined);
    const two = ['a', 'b'].map(photo);
    useStore.setState({ photos: two, setStatus, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(['a', 'b']); });
    const { container } = render(<SwipeSort />);
    const keep = () => fireEvent.click(container.querySelector('.lx-round.keep') as HTMLElement);
    keep(); await wait(300);
    keep(); await wait(300);
    expect(await screen.findByText('Gata', { selector: 'button' })).toBeTruthy();
    expect(readSortSession()).toBeNull();
  }, 20000);
});
