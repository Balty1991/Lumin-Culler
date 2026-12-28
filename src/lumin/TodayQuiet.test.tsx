import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { recordMistake } from '../core/learning/mistakes';
import { useStore, type PhotoView } from '../state/store';
import { useLx } from './lxStore';
import { usePilotUi } from './pilotUi';

const calls = vi.hoisted(() => ({ week: 0, mistakes: 0 }));
vi.mock('./weekOrder', async load => { const m = await load<typeof import('./weekOrder')>(); return { ...m, weekOrder: (...a: Parameters<typeof m.weekOrder>) => { calls.week++; return m.weekOrder(...a); } }; });
vi.mock('../core/learning/mistakes', async load => { const m = await load<typeof import('../core/learning/mistakes')>(); return { ...m, openMistakes: (...a: Parameters<typeof m.openMistakes>) => { calls.mistakes++; return m.openMistakes(...a); } }; });
const { useQuietItems } = await import('./TodayQuiet');

const SUNDAY = new Date(2026, 11, 27, 18).getTime(), DAY = 86_400_000;
const p = (id: string, status: string, o: Partial<PhotoView> = {}) => ({ id, fileName: id, status, aiScore: 50, aiDecided: false, rating: 0, capturedAt: SUNDAY - DAY, importedAt: 1, faceCount: 0, personNames: [], sceneTags: [], ...o }) as unknown as PhotoView;
const input = { mode: 'rest' as const, stories: [], training: null, minute: { ids: [], left: 0, cards: 0, month: null }, sinceLast: null, todayStart: new Date(2026, 11, 27).getTime(), beginner: false, working: false, onYear: () => {} };

describe('rândurile de duminică de pe Azi', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(SUNDAY);
    usePilotUi.getState().close();
    useStore.setState({ locale: 'ro', collections: [], photos: [...Array.from({ length: 12 }, (_, i) => p(`w${i}`, 'rejected')), p('luna-trecută', 'rejected')] } as never);
    recordMistake({ id: 'luna-trecută', aiKeep: true, score: 99, t: SUNDAY - 30 * DAY });
    for (let i = 0; i < 4; i++) recordMistake({ id: `w${i}`, aiKeep: true, score: 90 - i, t: SUNDAY - DAY });
    calls.week = 0; calls.mistakes = 0;
  });
  afterEach(() => vi.useRealTimers());

  it('la o redesenare fără poze noi, galeria nu se mai parcurge', () => {
    const { result, rerender } = renderHook(() => useQuietItems(input));
    expect(result.current.items.some(i => i.kind === 'weekOrder')).toBe(true);
    const before = { ...calls };
    rerender(); rerender();
    expect(calls).toEqual(before);
  });

  it('când butonul mare cere deja pozele mai vechi, săptămâna spune doar ce e gata', () => {
    useStore.setState(s => ({ photos: s.photos.map((x, i) => (i < 3 ? { ...x, status: 'review' as const } : x)) }));
    const row = (mode: 'rest' | 'minute') => renderHook(() => useQuietItems({ ...input, mode })).result.current.items.find(i => i.kind === 'weekOrder')!;
    expect(row('rest')).toMatchObject({ asks: 'choose', sub: 'Am pus în ordine 10. Te întreb doar de 3.' });
    expect(row('minute')).toMatchObject({ asks: undefined, sub: 'Am pus în ordine 10.' });
  });

  it('„Cât ai lipsit” ține pasul cu ce ai ales între timp și nu cere din nou aceleași poze', () => {
    useStore.setState(s => ({ photos: s.photos.map((x, i) => (i < 3 ? { ...x, status: i ? 'review' as const : 'selected' as const } : x)) }));
    act(() => useLx.getState().setAutoResult({ day: input.todayStart, added: 5, kept: 2, waiting: 3, ids: ['w0', 'w1', 'w2'] }));
    const { result } = renderHook(() => useQuietItems({ ...input, sinceLast: ['w1', 'w2'] }));
    const row = result.current.items.find(i => i.kind === 'away')!;
    expect(row).toMatchObject({ title: 'Cât ai lipsit: 5 poze, 3 păstrate', sub: 'Te întreb doar de 2 — câteva secunde.' });
    expect(result.current.items.some(i => i.kind === 'return')).toBe(false);
    act(() => row.go!());
    expect(useLx.getState().sortIds).toEqual(['w1', 'w2']);
    act(() => useLx.setState({ sortIds: null, autoResult: null }));
  });

  it('„Unde am greșit săptămâna asta” deschide greșelile săptămânii, iar după lecție rândul se reîmprospătează', () => {
    const { result } = renderHook(() => useQuietItems(input));
    act(() => result.current.items.find(i => i.kind === 'lesson')!.go!());
    expect(usePilotUi.getState()).toMatchObject({ open: 'lesson', ids: ['w0', 'w1', 'w2'] });
    localStorage.removeItem('cp.wrong.v1');
    act(() => usePilotUi.getState().close());
    expect(result.current.items.some(i => i.kind === 'lesson')).toBe(false);
  });
});
