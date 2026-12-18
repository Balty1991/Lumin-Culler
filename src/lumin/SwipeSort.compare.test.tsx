import 'fake-indexeddb/auto';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { useLx } from './lxStore';
import { SwipeSort } from './SwipeSort';
import { readPairs } from '../core/learning/pairs';

/**
 * Compararea din alegeri: două cadre din aceeași serie; omul atinge pe cel bun,
 * acela rămâne, celălalt iese, iar perechea se notează pentru motorul de preferințe.
 */
const photo = (id: string, aiScore: number): PhotoView => ({
  id, status: 'review', aiScore, groupId: 'g1', aiDecided: true, faceCount: 1, personNames: [], sceneTags: [], aiFactors: [], createdAt: 1_700_000_000_000
} as unknown as PhotoView);

beforeEach(() => {
  try { localStorage.clear(); } catch { /* */ }
});

describe('sortatorul zilnic: anulări, verdict AI, pachet curat', () => {
  const wait = (ms: number) => act(async () => { await new Promise(r => setTimeout(r, ms)); });

  it('verdictul AI nu e, de fapt, verdictul omului: o poză hotărâtă de om se arată „nu sunt sigur”', async () => {
    const setStatus = vi.fn(async () => undefined);
    const mine = { ...photo('u', 60), status: 'selected', aiDecided: false, groupId: undefined } as unknown as PhotoView;
    useStore.setState({ photos: [mine], setStatus, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(['u']); });
    render(<SwipeSort />);
    // Verdictul vizibil (anunțul pentru TalkBack repetă același text, val 11 K4-2).
    expect((await screen.findAllByText(/nu sunt sigur/)).some(el => el.classList.contains('lx-verdict'))).toBe(true);
    expect(screen.queryByText(/aș păstra-o/)).toBeNull();
  });

  it('aceeași poză de două ori în listă intră o singură dată în pachet', async () => {
    const setStatus = vi.fn(async () => undefined);
    useStore.setState({ photos: [photo('a', 70), photo('b', 60)], setStatus, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(['a', 'a', 'b']); });
    render(<SwipeSort />);
    expect(await screen.findByText('1 / 2')).toBeTruthy();
  });

  it('„Înapoi” închide întrebarea „De ce?” și reface hotărârea corectată', async () => {
    const setStatus = vi.fn(async () => undefined);
    const restoreDecisions = vi.fn(async () => undefined);
    const aiPick = { ...photo('c', 80), status: 'selected', groupId: undefined } as unknown as PhotoView;
    useStore.setState({ photos: [aiPick], setStatus, restoreDecisions, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(['c']); });
    const { container } = render(<SwipeSort />);
    fireEvent.click(container.querySelector('.lx-round.drop') as HTMLElement);
    // Val 19, C-1: poza pleacă imediat, iar „De ce?” rămâne (aici, pe ecranul de final).
    await wait(300);
    expect(await screen.findByText('De ce?')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Anulează ultima'));
    expect(restoreDecisions).toHaveBeenCalledWith([{ id: 'c', status: 'selected', aiDecided: true }]);
    expect(screen.queryByText('De ce?')).toBeNull();
  });

  it('anulezi și reiei: finalul numără deciziile reale, nu încercările (6 din 6, nu 7 din 7)', async () => {
    const setStatus = vi.fn(async () => undefined);
    const restoreDecisions = vi.fn(async () => undefined);
    const six = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map(id => ({ ...photo(id, 90), groupId: undefined }) as unknown as PhotoView);
    useStore.setState({ photos: six, setStatus, restoreDecisions, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(six.map(p => p.id), 'Azi', true); });
    const { container } = render(<SwipeSort />);
    const keep = () => fireEvent.click(container.querySelector('.lx-round.keep') as HTMLElement);
    for (let i = 0; i < 6; i++) { keep(); await wait(300); }
    expect(await screen.findByText(/în 6 din 6 cazuri/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Anulează ultima'));
    await wait(50);
    keep(); await wait(300);
    expect(await screen.findByText(/în 6 din 6 cazuri/)).toBeTruthy();
    expect(screen.queryByText(/în 7 din 7 cazuri/)).toBeNull();
  }, 20000);
});

describe('compararea a două cadre', () => {
  it('păstrează cadrul ales, scoate celălalt și notează perechea', async () => {
    const setStatus = vi.fn(async () => undefined);
    useStore.setState({ photos: [photo('a', 70), photo('b', 60)], setStatus, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(['a', 'b']); });
    render(<SwipeSort />);
    fireEvent.click(await screen.findByText(/Compară/));
    const picks = await screen.findAllByText(/Asta/);
    expect(picks).toHaveLength(2);
    fireEvent.click(picks[1]);
    expect(setStatus).toHaveBeenCalledWith('b', 'selected');
    expect(setStatus).toHaveBeenCalledWith('a', 'rejected');
    expect(readPairs()).toMatchObject([{ w: 'b', l: 'a' }]);
  });

  it('tras la dreapta = păstrez, în sus = mai târziu, puțin = revine', async () => {
    (HTMLElement.prototype as unknown as { setPointerCapture: () => void }).setPointerCapture = () => undefined;
    const setStatus = vi.fn(async () => undefined);
    const solo = (id: string) => ({ ...photo(id, 60), groupId: undefined }) as unknown as PhotoView;
    useStore.setState({ photos: [solo('x'), solo('y'), solo('z')], setStatus, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(['x', 'y', 'z']); });
    const { container } = render(<SwipeSort />);
    const card = () => container.ownerDocument.querySelector('.lx-card-photo.top') as HTMLElement;
    const swipe = (dx: number, dy: number) => {
      fireEvent.pointerDown(card(), { pointerId: 1, clientX: 100, clientY: 300 });
      fireEvent.pointerMove(card(), { pointerId: 1, clientX: 100 + dx, clientY: 300 + dy });
      fireEvent.pointerUp(card(), { pointerId: 1, clientX: 100 + dx, clientY: 300 + dy });
    };
    swipe(20, 0);
    expect(setStatus).not.toHaveBeenCalled();
    swipe(200, 0);
    expect(setStatus).toHaveBeenLastCalledWith('x', 'selected');
    await act(async () => { await new Promise(r => setTimeout(r, 300)); });
    swipe(0, -200);
    expect(setStatus).toHaveBeenLastCalledWith('y', 'candidate');
  });
});
