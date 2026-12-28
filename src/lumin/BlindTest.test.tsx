import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useStore, type PhotoView } from '../state/store';
import { BlindTest } from './BlindTest';
import { logPaywall, resetPaywallSession } from './paywallMoment';
import { usePilotUi } from './pilotUi';

const p = (id: string) => ({ id, fileName: id, status: 'selected', aiDecided: true, aiScore: 80, rating: 0, importedAt: 1, faceCount: 0, personNames: [], sceneTags: [], aiFactors: [] }) as unknown as PhotoView;
const status = (id: string) => useStore.getState().photos.find(x => x.id === id)?.status;
const tick = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });

describe('Proba oarbă pe ecran', () => {
  beforeEach(() => {
    localStorage.clear();
    usePilotUi.getState().show('blind');
    useStore.setState({ locale: 'ro', collections: [], photos: Array.from({ length: 12 }, (_, i) => p(`b${i}`)) } as never);
  });

  it('„Înapoi” și alt răspuns, repede: rămâne ultimul răspuns, iar anularea așteaptă alegerea dinainte', async () => {
    const log: string[] = [];
    let release = () => {};
    const slow = new Promise<void>(r => { release = r; });
    let restore = () => {};
    const restoring = new Promise<void>(r => { restore = r; });
    const put = (id: string, s: string, ai: boolean | undefined) => useStore.setState(st => ({ photos: st.photos.map(x => (x.id === id ? { ...x, status: s, aiDecided: ai } : x)) }) as never);
    const setStatus = vi.fn(async (id: string, s: string) => { log.push(`pus ${s}`); put(id, s, false); if (log.length === 1) await slow; log.push(`gata ${s}`); });
    // Ca în magazin: ecranul se schimbă abia după scrierile în bază.
    const restoreDecisions = vi.fn(async (items: { id: string; status: string; aiDecided?: boolean }[]) => { log.push('înapoi'); await restoring; for (const i of items) put(i.id, i.status, i.aiDecided); log.push('gata înapoi'); });
    useStore.setState({ setStatus, restoreDecisions, clearNotice: vi.fn() } as never);
    render(<BlindTest />);
    fireEvent.click(screen.getByText('Nu păstrez'));
    const id = setStatus.mock.calls[0][0];
    fireEvent.click(screen.getByRole('button', { name: 'Anulează ultima' }));
    fireEvent.click(screen.getByText('Nu păstrez'));
    release(); await tick();
    restore(); await tick(); await tick();
    await waitFor(() => expect(log).toEqual(['pus rejected', 'gata rejected', 'înapoi', 'gata înapoi', 'pus rejected', 'gata rejected']));
    expect(status(id)).toBe('rejected');
  });

  it('la final focusul rămâne în ecran, iar ultima greșeală se poate explica', async () => {
    const setStatus = vi.fn(async (id: string, s: string) => { useStore.setState(st => ({ photos: st.photos.map(x => (x.id === id ? { ...x, status: s, aiDecided: false } : x)) }) as never); });
    useStore.setState({ setStatus, clearNotice: vi.fn() } as never);
    render(<BlindTest />);
    for (let i = 0; i < 12; i++) { const b = screen.getByText(i === 11 ? 'Nu păstrez' : 'Păstrez'); b.focus(); fireEvent.click(b); }
    await tick();
    expect(screen.getByText('Am ales la fel la 11 din 12')).toBeTruthy();
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
    fireEvent.click(screen.getByText('Spune-mi de ce'));
    expect(usePilotUi.getState()).toMatchObject({ open: 'lesson', ids: [setStatus.mock.calls[11][0]] });
  });

  /** O probă de 20 cu atâtea greșeli; întoarce rândul despre Pro, dacă apare. */
  const run = async (wrong: number) => {
    resetPaywallSession();
    localStorage.removeItem('cp.paywall.day');
    const setStatus = vi.fn(async () => undefined);
    useStore.setState({ setStatus, clearNotice: vi.fn(), premiumLocked: true, premiumOpen: false, photos: Array.from({ length: 20 }, (_, i) => p(`m${i}`)) } as never);
    const view = render(<BlindTest />);
    for (let i = 0; i < 20; i++) fireEvent.click(screen.getByText(i < wrong ? 'Nu păstrez' : 'Păstrez'));
    await tick();
    return { row: screen.queryByText(/Cu Pro, hotărăsc eu unde alegem la fel/), close: view.unmount };
  };

  it('după 17 din 20, un rând despre Pro, o singură dată; duce la ecranul Pro', async () => {
    const a = await run(3);
    const gatePremium = vi.fn(() => true);
    useStore.setState({ gatePremium } as never);
    fireEvent.click(a.row!);
    expect(gatePremium).toHaveBeenCalledWith('acceptAll');
    expect(usePilotUi.getState().open).toBeNull();
    a.close();
    expect((await run(0)).row).toBeNull();
  });

  it('după o probă slabă, în tăcerea de după un refuz sau cu Pro: nimic', async () => {
    const weak = await run(4);
    expect(weak.row).toBeNull();
    expect(screen.getByRole('dialog').textContent).not.toMatch(/\bPro\b/);
    weak.close();
    logPaywall('paywall_dismissed', 'menu');
    const quiet = await run(0);
    expect(quiet.row).toBeNull();
    quiet.close();
    localStorage.clear();
    const good = await run(0);
    expect(good.row).not.toBeNull();
    act(() => useStore.setState({ premiumLocked: false } as never));
    expect(screen.queryByText(/hotărăsc eu unde alegem la fel/)).toBeNull();
  });
});
