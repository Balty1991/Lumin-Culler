import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pilotRulesFrom, recordPilotVerdicts, type PilotVerdict } from '../core/pilot';
import { inClosedMonth, readClosedMonths } from '../core/closedMonths';
import { db } from '../core/db';
import { useStore, type PhotoView } from '../state/store';
import { RitualDone } from '../ui/RitualDone';
import { minuteBatch } from './minuteBatch';
import { monthsInOrder, pastMonth } from './pastMonth';

const NOW = new Date(2026, 10, 12, 12).getTime(), JULY = new Date(2023, 6, 1).getTime(), JUNE = new Date(2023, 5, 1).getTime();
const p = (id: string, o: Partial<PhotoView> = {}) => ({ id, fileName: `${id}.jpg`, status: 'review', aiDecided: true, aiScore: 20, faceCount: 0, personNames: [], sceneTags: [], importedAt: 1, capturedAt: JULY + 5 * 86_400_000, ...o }) as unknown as PhotoView;
/** Omul a scos tot ce are notă mică și a păstrat ce are notă mare: dovada pentru „Nu păstrez”. */
const proof: PilotVerdict[] = Array.from({ length: 20 }, (_, i) => ({ id: `v${i}`, at: 1, via: 'check', score: i < 10 ? 30 : 80, keep: i >= 10 }));
const mia = p('mia', { faceCount: 1, personNames: ['Mia'] });

describe('luna veche, închisă', () => {
  it('scoate doar ce e dovedit; oamenii și animalele se păstrează, seriile rămân întrebări, ce a atins omul nu se schimbă', () => {
    const photos = [p('a'), p('mijloc', { aiScore: 50 }), mia, p('rex', { petNames: ['Rex'] }), p('s1', { groupId: 'g' }), p('s2', { groupId: 'g' }), p('luca', { status: 'candidate', aiDecided: false }), p('iunie', { capturedAt: JUNE })];
    expect(pastMonth(photos, JULY, pilotRulesFrom(proof), new Set(), NOW)).toEqual({ open: 7, months: 1, keep: ['mijloc', 'mia', 'rex'], drop: ['a'] });
    // Fără dovadă nu scoate nimic; luna de acum nu poate fi gata.
    expect(pastMonth(photos, JULY, pilotRulesFrom([]), new Set(), NOW)!.drop).toEqual([]);
    expect(pastMonth(photos, new Date(2026, 10, 1).getTime(), pilotRulesFrom(proof), new Set(), NOW)).toBeNull();
  });

  it('„în ordine” înseamnă citită toată și fără nicio poză de ales', () => {
    const row = (start: number, inGallery: number, seen: number) => ({ start, end: 0, inGallery, seen, waiting: 0 });
    const rows = [row(new Date(2026, 10, 1).getTime(), 9, 9), row(JULY, 5, 5), row(JUNE, 5, 5), row(JUNE - 40 * 86_400_000, 5, 2)];
    expect(monthsInOrder(rows, [p('a')], NOW)).toEqual({ done: 1, count: 3 });
  });

  it('30.000 de poze: lotul și progresul ies repede', () => {
    const many = Array.from({ length: 30_000 }, (_, i) => p(`m${i}`, { capturedAt: NOW - (i % 3000) * 86_400_000, status: i % 4 ? 'selected' : 'review', groupId: i % 5 ? undefined : `g${i % 900}` }));
    const t0 = performance.now();
    minuteBatch(many, NOW);
    pastMonth(many, JULY, pilotRulesFrom(proof), new Set(), NOW);
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});

describe('finalul lunii pe ecran', () => {
  beforeEach(async () => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW);
    recordPilotVerdicts(proof);
    const photos = [p('ana', { status: 'selected', aiDecided: false }), p('a'), mia, p('iunie', { capturedAt: JUNE })];
    await db.photos.clear(); await db.photos.bulkPut(photos as never);
    useStore.setState({ locale: 'ro', collections: [], photos } as never);
    return () => vi.useRealTimers();
  });
  const status = (id: string) => useStore.getState().photos.find(x => x.id === id)!.status;

  it('restul dintr-o atingere, „Iulie 2023 e gata”, apoi pus înapoi', async () => {
    render(<RitualDone ids={['ana']} decided={1} month={JULY} onFinish={() => {}} />);
    expect(screen.getByText('Mai sunt 2 poze din iulie 2023.')).toBeTruthy();
    fireEvent.click(await screen.findByText('Pun eu restul în ordine: păstrez 1, pun 1 la „Nu păstrez”'));
    expect(await screen.findByText('Iulie 2023 e gata.')).toBeTruthy();
    expect(screen.getByText('Mai ai o lună, când ai chef.')).toBeTruthy();
    expect([status('mia'), status('a'), status('iunie')]).toEqual(['selected', 'rejected', 'review']);
    // Reevaluarea din fundal nu redeschide luna; o poză adusă după aceea se judecă normal.
    await waitFor(() => expect(inClosedMonth({ ...mia, status: 'selected' }, readClosedMonths())).toBe(true));
    expect(await useStore.getState().softenAutoKeeps(['mia'])).toBe(0);
    expect(inClosedMonth({ ...mia, status: 'selected', importedAt: NOW + 1 }, readClosedMonths())).toBe(false);
    const back = await screen.findByText('Pune înapoi ce am ales eu (2)');
    await waitFor(() => expect((back as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(back);
    await waitFor(() => expect([status('mia'), status('a')]).toEqual(['review', 'review']));
    expect(screen.queryByText('Iulie 2023 e gata.')).toBeNull();
    expect(readClosedMonths()).toEqual({});
  });

  it('o poză dintr-un album al omului se păstrează, nu ajunge la „Nu păstrez”', async () => {
    await db.collections.put({ id: 'c', name: 'Bunica', createdAt: 1, memberIds: ['a'] } as never);
    render(<RitualDone ids={['ana']} decided={1} month={JULY} onFinish={() => {}} />);
    fireEvent.click(await screen.findByText('Păstrează și restul: 2 poze'));
    expect(await screen.findByText('Iulie 2023 e gata.')).toBeTruthy();
    expect([status('mia'), status('a')]).toEqual(['selected', 'selected']);
    await db.collections.clear();
  });

  it('„Pune înapoi” nu atinge poza pe care omul a hotărât-o el între timp', async () => {
    render(<RitualDone ids={['ana']} decided={1} month={JULY} onFinish={() => {}} />);
    fireEvent.click(await screen.findByText(/Pun eu restul în ordine/));
    await screen.findByText('Pune înapoi ce am ales eu (2)');
    await act(async () => { await useStore.getState().setStatus('a', 'selected'); });
    // Cât luna se închide, butonul e vizibil, dar oprit: pe o mașină lentă, atingerea venea prea devreme și se pierdea.
    const back = await screen.findByText('Pune înapoi ce am ales eu (1)');
    await waitFor(() => expect((back as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(back);
    await waitFor(() => expect(status('mia')).toBe('review'));
    expect(useStore.getState().photos.find(x => x.id === 'a')).toMatchObject({ status: 'selected', aiDecided: false });
  });
});
