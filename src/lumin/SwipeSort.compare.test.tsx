import 'fake-indexeddb/auto';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { useLx } from './lxStore';
import { readReasons } from '../core/learning/reasons';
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
    expect((await screen.findAllByText(/nu sunt sigur/i)).some(el => el.classList.contains('lx-verdict'))).toBe(true);
    expect(screen.queryByText(/aș păstra-o/i)).toBeNull();
  });

  it('aceeași poză de două ori în listă intră o singură dată în pachet', async () => {
    const setStatus = vi.fn(async () => undefined);
    useStore.setState({ photos: [photo('a', 70), photo('b', 60)], setStatus, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(['a', 'a', 'b']); });
    render(<SwipeSort />);
    expect(await screen.findByText('1 din 2')).toBeTruthy();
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

  it('„Înapoi” după un motiv spus îi ia și motivul (altfel ținea o regulă dintr-o alegere anulată)', async () => {
    localStorage.removeItem('cp.reasons.v1');
    const aiPick = { ...photo('r', 80), status: 'selected', groupId: undefined } as unknown as PhotoView;
    useStore.setState({ photos: [aiPick], setStatus: vi.fn(async () => undefined), restoreDecisions: vi.fn(async () => undefined), locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(['r']); });
    const { container } = render(<SwipeSort />);
    fireEvent.click(container.querySelector('.lx-round.drop') as HTMLElement);
    await wait(300);
    fireEvent.click(await screen.findByText('nu știu cine e'));
    expect(readReasons().map(e => e.id)).toEqual(['r']);
    fireEvent.click(screen.getByLabelText('Anulează ultima'));
    expect(readReasons()).toEqual([]);
  });

  /** Ca în aplicație: hotărârea omului ajunge pe poză. */
  const marks = () => vi.fn(async (id: string, status: PhotoView['status']) => { useStore.setState(st => ({ photos: st.photos.map(p => (p.id === id ? { ...p, status, aiDecided: false } : p)) })); });

  it('după un lot numai cu „Nu sunt sigur”, finalul nu se laudă că a ales la fel', async () => {
    const six = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'].map(id => ({ ...photo(id, 90), groupId: undefined, capturedAt: 1_700_000_000_000 }) as unknown as PhotoView);
    useStore.setState({ photos: six, setStatus: marks(), locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(six.map(p => p.id), 'Un minut azi', true); });
    const { container } = render(<SwipeSort />);
    for (let i = 0; i < 6; i++) { fireEvent.click(container.querySelector('.lx-round.keep') as HTMLElement); await wait(300); }
    // Pozele nu sunt de azi: nici „Ziua e pusă în ordine”.
    expect(await screen.findByText('Gata. Ai trecut prin toate.')).toBeTruthy();
    expect(screen.queryByText(/Am ales ca tine/)).toBeNull();
  });

  it('anulezi și reiei: finalul numără deciziile reale, nu încercările (6 din 6, nu 7 din 7)', async () => {
    const setStatus = marks();
    const restoreDecisions = vi.fn(async (back: { id: string; status: PhotoView['status']; aiDecided?: boolean }[]) => { useStore.setState(st => ({ photos: st.photos.map(p => ({ ...p, ...back.find(x => x.id === p.id) })) })); });
    const six = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map(id => ({ ...photo(id, 90), status: 'selected', groupId: undefined }) as unknown as PhotoView);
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

  it('tragerea întreruptă de telefon nu hotărăște nimic', async () => {
    const setStatus = vi.fn(async () => undefined);
    useStore.setState({ photos: [{ ...photo('q', 60), groupId: undefined } as unknown as PhotoView], setStatus, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(['q']); });
    const { container } = render(<SwipeSort />);
    const card = container.ownerDocument.querySelector('.lx-card-photo.top') as HTMLElement;
    fireEvent.pointerDown(card, { pointerId: 1, clientX: 100, clientY: 300 });
    fireEvent.pointerMove(card, { pointerId: 1, clientX: 320, clientY: 300 });
    fireEvent.pointerCancel(card, { pointerId: 1 });
    expect(setStatus).not.toHaveBeenCalled();
  });

  it('atingerea comută umplut/întreg, nu hotărăște; tragerea pornește și de pe motiv', async () => {
    const { db } = await import('../core/db');
    Object.assign(window, { innerWidth: 412, innerHeight: 892 });
    await db.photos.put({ id: 'lat', width: 4000, height: 3000 } as never);
    const setStatus = vi.fn(async () => undefined);
    useStore.setState({ photos: [{ ...photo('lat', 60), groupId: undefined } as unknown as PhotoView], setStatus, locale: 'ro' } as never);
    act(() => { useLx.getState().openSort(['lat']); });
    const { container } = render(<SwipeSort />);
    // Lată pe ecran înalt: întâi întreagă.
    fireEvent.click(await screen.findByLabelText('Umple ecranul'));
    expect(container.querySelector('.v38s-photo.fill')).toBeTruthy();
    const card = container.querySelector('.lx-card-photo.top') as HTMLElement;
    fireEvent.pointerDown(card, { pointerId: 1, clientX: 100, clientY: 300 });
    fireEvent.pointerUp(card, { pointerId: 1, clientX: 102, clientY: 301 });
    expect(container.querySelector('.v38s-photo.whole')).toBeTruthy();
    expect(setStatus).not.toHaveBeenCalled();
    const text = container.querySelector('.v38s-ai') as HTMLElement;
    fireEvent.pointerDown(text, { pointerId: 2, clientX: 300, clientY: 600 });
    fireEvent.pointerMove(text, { pointerId: 2, clientX: 100, clientY: 600 });
    fireEvent.pointerUp(text, { pointerId: 2, clientX: 100, clientY: 600 });
    expect(setStatus).toHaveBeenLastCalledWith('lat', 'rejected');
  });
});
