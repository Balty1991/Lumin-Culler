import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readPilotLog } from '../core/pilot';
import { useStore, type PhotoView } from '../state/store';
import { PilotCheck } from './PilotCheck';
import { usePilotUi } from './pilotUi';

const N = 6;
const p = (i: number) => ({ id: `n${i}`, fileName: `n${i}`, status: 'review', aiDecided: true, aiScore: i % 2 ? 62 - i : 38 + i, rating: 0, importedAt: 1, faceCount: 0, personNames: [], sceneTags: [], aiFactors: [] }) as unknown as PhotoView;
const get = (id: string) => useStore.getState().photos.find(x => x.id === id);
const tick = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const put = (id: string, s: string, ai: boolean | undefined) => useStore.setState(st => ({ photos: st.photos.map(x => (x.id === id ? { ...x, status: s, aiDecided: ai } : x)) }) as never);
const undo = () => fireEvent.click(screen.getByRole('button', { name: 'Anulează ultima' }));
const agree = () => fireEvent.click(screen.getByText('De acord'));

describe('„Verifică 15” pe ecran', () => {
  const log: string[] = [];
  const setStatus = vi.fn(async (id: string, s: string) => { put(id, s, false); log.push(`${s}…`); await gate; log.push(s); });
  const restoreDecisions = vi.fn(async (items: { id: string; status: string; aiDecided?: boolean }[]) => { log.push('înapoi…'); await gate; for (const i of items) put(i.id, i.status, i.aiDecided); log.push('înapoi'); });
  const clearNotice = vi.fn();
  let gate: Promise<void> = Promise.resolve();
  beforeEach(() => {
    localStorage.clear(); log.length = 0; gate = Promise.resolve();
    setStatus.mockClear(); restoreDecisions.mockClear(); clearNotice.mockClear();
    usePilotUi.getState().show('check');
    useStore.setState({ locale: 'ro', collections: [], premiumLocked: false, photos: Array.from({ length: N }, (_, i) => p(i)), setStatus, restoreDecisions, clearNotice } as never);
  });

  it('„Înapoi” cât alegerea încă se scrie, apoi alt răspuns: fiecare așteaptă, iar ultimul rămâne', async () => {
    let open = () => {};
    gate = new Promise(r => { open = r; });
    render(<PilotCheck />);
    agree(); await tick();
    const [id, first] = setStatus.mock.calls[0];
    undo();
    fireEvent.click(screen.getByText('Nu'));
    open(); await tick();
    const other = first === 'selected' ? 'rejected' : 'selected';
    await waitFor(() => expect(log).toEqual([`${first}…`, first, 'înapoi…', 'înapoi', `${other}…`, other]));
    expect(setStatus.mock.calls.map(c => c[0])).toEqual([id, id]);
    expect(get(id)).toMatchObject({ status: other, aiDecided: false });
    expect(readPilotLog().filter(e => e.id === id)).toHaveLength(1);
  });

  it('două atingeri înainte de redesenare sunt pentru două poze; anularea o ia pe ultima', async () => {
    render(<PilotCheck />);
    const yes = screen.getByText('De acord');
    act(() => { yes.click(); yes.click(); });
    await tick();
    const [a, b] = setStatus.mock.calls.map(c => c[0]);
    expect(a).not.toBe(b);
    undo(); await tick();
    expect(restoreDecisions.mock.calls[0][0]).toEqual([{ id: b, status: 'review', aiDecided: true }]);
    expect(get(a)?.status).not.toBe('review');
  });

  it('alegerea nescrisă (telefon plin) nu-și pierde mesajul', async () => {
    setStatus.mockImplementationOnce(async () => undefined);
    render(<PilotCheck />);
    agree(); await tick();
    expect(clearNotice).not.toHaveBeenCalled();
    agree(); await tick();
    expect(clearNotice).toHaveBeenCalledTimes(1);
  });

  it('focusul rămâne în ecran la final și după ce ai anulat tot', async () => {
    render(<PilotCheck />);
    const inside = () => screen.getByRole('dialog').contains(document.activeElement) && !(document.activeElement as HTMLButtonElement).disabled;
    screen.getByText('De acord').focus(); agree();
    screen.getByRole('button', { name: 'Anulează ultima' }).focus(); undo();
    expect(inside()).toBe(true);
    for (let i = 0; i < N; i++) { const b = screen.getByText('De acord'); b.focus(); fireEvent.click(b); }
    await tick();
    expect(screen.queryByText('De acord')).toBeNull();
    expect(inside()).toBe(true);
  });
});
