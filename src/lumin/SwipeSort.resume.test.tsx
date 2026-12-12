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
    expect(await screen.findByText('1 / 4')).toBeTruthy();
    keep(); await wait(300);
    keep(); await wait(300);
    // Ieși la jumătate: starea lotului e deja scrisă, fără niciun „salvează” explicit.
    first.unmount();
    const saved = readSortSession();
    expect(saved).not.toBeNull();
    expect(remainingOf(saved!)).toEqual(['c', 'd']);

    // Te întorci la același lot: întâi oferta, nu pachetul.
    act(() => { useLx.getState().openSort(['a', 'b', 'c', 'd']); });
    render(<SwipeSort />);
    expect(await screen.findByText('Ai sortat deja o parte din lotul ăsta. Pozele hotărâte nu se mai întreabă.')).toBeTruthy();
    expect(screen.queryByText('1 / 4')).toBeNull();
    fireEvent.click(screen.getByText('Continuă de unde ai rămas (2 rămase)'));
    // Pachetul reia cu exact pozele rămase: prima e c, totalul e 2.
    expect(await screen.findByText('1 / 2')).toBeTruthy();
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
    expect(await screen.findByText('Ai sortat deja o parte din lotul ăsta. Pozele hotărâte nu se mai întreabă.')).toBeTruthy();
    fireEvent.click(screen.getByText('Începe lotul de la capăt'));
    expect(await screen.findByText('1 / 4')).toBeTruthy();
    expect(readSortSession()).toBeNull();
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
