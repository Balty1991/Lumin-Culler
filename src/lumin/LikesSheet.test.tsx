import 'fake-indexeddb/auto';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { likesRowHidden, readLikes, writeLikes } from '../core/likes';
import { db, type AnalysisRecord, type PhotoRecord } from '../core/db';
import { contextEngine } from '../core/learning/ContextEngine';
import { toView, useStore } from '../state/store';
import { afterClip } from './clipBackfill';
import { refreshLearning } from './learning';
import { LikesRow } from './LikesRow';
import { applyLikes, LikesSheet } from './LikesSheet';
import { usePilotUi } from './pilotUi';
import { useQuietItems } from './TodayQuiet';

const T0 = new Date(2026, 5, 1, 12).getTime(), DAY = 86_400_000;
const rec = (id: string, day: number, status: PhotoRecord['status'], aiDecided: boolean) => ({ id, fileName: `${id}.jpg`, importedAt: T0, capturedAt: T0 + day * DAY, dHash: '', status, aiDecided, rating: 0 }) as unknown as PhotoRecord;
const ana = (id: string, o: Partial<AnalysisRecord>) => ({
  photoId: id, faces: [], faceCount: 0, knownFaceCount: 0, strangerCount: 0, bestSmile: 0, allEyesOpen: true, sharpness: 75, exposure: 50, sceneType: 'landscape', aiScore: 60, aiFactors: [], analyzedAt: 1, measured: 4, facesPending: false, sceneTags: [], ...o
}) as unknown as AnalysisRecord;
const seed = async (list: [PhotoRecord, AnalysisRecord][]) => {
  await db.photos.bulkPut(list.map(x => x[0])); await db.analyses.bulkPut(list.map(x => x[1]));
  useStore.setState({ photos: list.map(([r, a]) => toView(r, a)) });
};
const box = (name: string) => screen.getByRole('checkbox', { name });

beforeEach(async () => {
  localStorage.clear();
  await Promise.all(db.tables.map(t => t.clear()));
  await contextEngine.reload();
  usePilotUi.getState().close();
  useStore.setState({ locale: 'ro', photos: [], collections: [], history: [], batchHistory: [], notice: null } as never);
});

describe('„Ce păstrezi de obicei?”', () => {
  it('nimic nu e bifat dinainte, iar „Gata” așteaptă o bifă', () => {
    render(<LikesSheet />);
    expect(screen.getAllByRole('checkbox').map(b => b.getAttribute('aria-checked'))).toEqual(Array(6).fill('false'));
    expect((screen.getByText('Gata') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(box('Oamenii dragi')); fireEvent.click(box('Amintirile, chiar dacă-s neclare'));
    fireEvent.click(screen.getByText('Gata'));
    expect(readLikes()).toEqual({ kinds: ['people'], blurry: true, seen: {} });
  });

  it('„Sari peste” nu scrie niciun răspuns și nu mai întreabă pe Azi', () => {
    render(<LikesSheet />);
    fireEvent.click(box('Mâncarea')); fireEvent.click(screen.getByText('Sari peste'));
    expect([readLikes(), likesRowHidden()]).toEqual([null, true]);
  });

  it('se schimbă oricând: „AI-ul tău” arată ce ai spus, foaia pornește de acolo', () => {
    writeLikes({ kinds: ['pets', 'food'], seen: {} });
    const row = render(<LikesRow />);
    expect(row.container.textContent).toContain('Animalele · Mâncarea');
    fireEvent.click(screen.getByRole('button'));
    expect(usePilotUi.getState().open).toBe('likes');
    render(<LikesSheet />);
    expect(box('Animalele').getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByText('Sari peste')).toBeNull();
  });

  it('răspunsul reia notele, dar nu mută ce a ales omul și nu scoate oamenii', async () => {
    await seed([
      [rec('cina', 0, 'review', true), ana('cina', { sceneTags: ['food'] })],
      [rec('Mia', 1, 'review', true), ana('Mia', { faceCount: 1, sceneTags: ['person'], sharpness: 20 })],
      [rec('Luca', 2, 'selected', false), ana('Luca', { faceCount: 1, sceneTags: ['person'] })],
      [rec('marea', 3, 'rejected', false), ana('marea', { sceneTags: ['beach'] })]
    ]);
    const of = (id: string) => useStore.getState().photos.find(p => p.id === id)!;
    await act(() => useStore.getState().rescorePhotos().then(() => undefined));
    const was = { cina: of('cina').aiScore, Mia: of('Mia').aiScore };
    await act(() => applyLikes(['food'], false, 'gata'));
    expect(readLikes()!.seen).toEqual({ people: [1, 0], places: [0, 1] });
    expect(of('cina').aiScore).toBeGreaterThan(was.cina);
    expect(of('Mia').aiScore).toBeLessThan(was.Mia);
    expect([of('Mia').status, of('Luca').status, of('marea').status]).toEqual(['review', 'selected', 'rejected']);
    expect((await db.photos.get('Luca'))!.aiDecided).toBe(false);
  });

  it('ce păstrase AI-ul dinainte de actualizare rămâne păstrat', async () => {
    localStorage.setItem('cp.v41.from', String(T0 + 1));
    await seed([[rec('Ana', 0, 'selected', true), ana('Ana', { faceCount: 1, sceneTags: ['person'] })]]);
    await act(() => applyLikes(['food'], false, 'gata'));
    expect(useStore.getState().photos[0].status).toBe('selected');
  });

  it('nici la o reluare din fundal, mai târziu', async () => {
    localStorage.setItem('cp.v41.from', String(T0 + 1));
    await seed([[rec('marea', 0, 'selected', true), ana('marea', { sceneTags: ['beach'], subjectInFocus: true, sharpness: 95 })]]);
    const again = () => act(() => useStore.getState().rescorePhotos().then(() => undefined));
    await again();
    expect(useStore.getState().photos[0].status).toBe('selected');
    writeLikes({ kinds: ['food'], seen: {} });
    await again();
    expect(useStore.getState().photos[0].status).toBe('selected');
  });

  it('nici la „Nu păstrez” nu ajunge, dacă nota ei era veche', async () => {
    localStorage.setItem('cp.v41.from', String(T0 + 1));
    await seed([[rec('masa', 0, 'selected', true), ana('masa', { sceneTags: [], sharpness: 5, peakSharpness: 5, exposure: 3 })]]);
    await act(() => useStore.getState().rescorePhotos().then(() => undefined));
    expect(useStore.getState().photos[0].status).toBe('rejected');
    await seed([[rec('masa', 0, 'selected', true), ana('masa', { sceneTags: [], sharpness: 5, peakSharpness: 5, exposure: 3 })]]);
    await act(() => applyLikes(['people'], false, 'gata'));
    expect(useStore.getState().photos[0].status).toBe('selected');
  });
});

it('ce a văzut CLIP ajunge pe ecran cu motivele notei, fără să mute o alegere făcută între timp', () => {
  const factors = [{ feature: 'said', contribution: -2.5 }], seen = { aiScore: 9, aiFactors: factors, aesthetic: 5, contentNotes: [], status: 'review' as const };
  const p = toView(rec('cina', 0, 'selected', true), ana('cina', {}));
  expect(afterClip(p, seen)).toMatchObject({ aiScore: 9, aiFactors: factors, status: 'review' });
  expect(afterClip({ ...p, aiDecided: false }, seen).status).toBe('selected');
});

describe('rândul de pe Azi', () => {
  const input = { mode: 'rest' as const, stories: [], training: null, minute: { ids: [], left: 0, cards: 0, month: null }, sinceLast: null, todayStart: T0, beginner: true, working: false, onYear: vi.fn() };
  const row = () => renderHook(() => useQuietItems(input)).result.current.items.find(i => i.kind === 'likes');

  it('apare cât AI-ul mai are de învățat, ca singura întrebare, și dispare la răspuns, la ✕ sau după destule alegeri', async () => {
    await waitFor(async () => expect((await refreshLearning()).goal).toBe('sort'));
    expect(row()).toMatchObject({ asks: 'answer', title: 'Ce păstrezi de obicei?' });
    writeLikes({ kinds: ['food'], seen: {} });
    expect(row()).toBeUndefined();
    localStorage.clear();
    const asked = row()!;
    act(() => asked.dismiss!());
    expect(row()).toBeUndefined();
    localStorage.clear();
    await db.corrections.bulkAdd(Array.from({ length: 30 }, (_, i) => ({ photoId: `p${i}`, ts: i }) as never));
    await act(() => refreshLearning().then(() => undefined));
    expect(row()).toBeUndefined();
  });

  it('cât stă prima privire pe ecran, nu apare ca rând separat', () => {
    expect(renderHook(() => useQuietItems({ ...input, mode: 'sample' })).result.current.items.some(i => i.kind === 'likes')).toBe(false);
  });
});
