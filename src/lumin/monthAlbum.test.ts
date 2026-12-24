import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AlbumRecord } from '../core/db';
import type { PhotoView } from '../state/store';
import { setPersonHidden, withoutHidden } from './hiddenPeople';
import {
  albumMonths, albumView, defaultMonth, draftAlbum, draftMonths, exportRight, makeCover, monthDone, monthNeed, pagesFrom, pickMonth,
  removePhoto, replacePhoto, settleCover, viewIds, writeLine
} from './monthAlbum';

const day = (d: number, h = 12, m = 11) => new Date(2026, m, d, h).getTime();
let n = 0;
const p = (d: number, extra: Partial<PhotoView> = {}): PhotoView => ({
  id: `p${++n}`, fileName: 'IMG.jpg', importedAt: day(d), capturedAt: day(d, 8 + (n % 10)), personNames: [], faceCount: 1, aiScore: 60, sharpness: 80,
  status: 'selected', aiDecided: true, allEyesOpen: true, ...extra
} as unknown as PhotoView);
const month = (count: number, extra: Partial<PhotoView> = {}) => Array.from({ length: count }, (_, i) => p(1 + (i * 2) % 28, extra));
const ID = '2026-12', NOW = new Date(2027, 0, 3, 10).getTime();
beforeEach(() => { n = 0; localStorage.clear(); });

describe('ce intră singur în albumul lunii', () => {
  it('doar poze păstrate, din luna ei, cu ora aparatului, citite și clare', () => {
    const good = month(8);
    const bad = [
      p(3, { status: 'review' }), p(3, { status: 'rejected' }), p(3, { aside: 'document' } as Partial<PhotoView>), p(3, { facesPending: true }),
      p(3, { capturedAtExact: false }), p(3, { sharpness: 12 }), p(3, { capturedAt: day(3, 12, 10) }), p(3, { capturedAt: undefined })
    ];
    expect(pickMonth([...bad, ...good], ID).map(x => x.id).sort()).toEqual(good.map(x => x.id).sort());
  });
  it('una din fiecare serie, cea cu ochii deschiși', () => {
    const list = [...month(6), p(9, { groupId: 'g', aiScore: 99, allEyesOpen: false }), p(9, { id: 'open', groupId: 'g', aiScore: 70 })];
    const ids = pickMonth(list, ID).map(x => x.id);
    expect(ids).toContain('open');
    expect(ids).toHaveLength(7);
  });
  it('oamenii numiți, apoi oamenii, apoi restul; cel mult 12', () => {
    const list = [...month(9, { personNames: ['Mia'] }), ...month(2), ...month(9, { faceCount: 0, aiScore: 99 })];
    const picks = pickMonth(list, ID);
    expect(picks).toHaveLength(12);
    expect(picks.filter(x => x.personNames.length)).toHaveLength(9);
    expect(picks.filter(x => !x.personNames.length && x.faceCount)).toHaveLength(2);
  });
  it('o zi cu 40 de poze nu ia tot albumul', () => {
    const party = Array.from({ length: 40 }, () => p(24, { personNames: ['Mia'], aiScore: 99 }));
    const rest = [2, 5, 9, 13, 17].map(d => p(d, { personNames: ['Mia'], aiScore: 50 }));
    const days = new Set(pickMonth([...party, ...rest], ID).map(x => new Date(x.capturedAt!).getDate()));
    expect(days.size).toBe(6);
  });
});

describe('ciorna', () => {
  it('coperta are oameni și nicio poză nu apare de două ori', () => {
    const list = [...month(5, { faceCount: 0, aiScore: 99 }), ...month(6)];
    const draft = draftAlbum(list, ID, 'Decembrie', NOW)!;
    const ids = draft.pages.flatMap(x => x.photoIds);
    expect(new Set(ids).size).toBe(ids.length);
    expect(draft.pages[0].photoIds).toHaveLength(1);
    expect(list.find(x => x.id === draft.pages[0].photoIds[0])!.faceCount).toBe(1);
  });
  it('sub 6 poze nu există album, ci ce lipsește, cu pozele de ales', () => {
    const list = [...month(4), p(8, { id: 'wait', status: 'review' })];
    expect(draftAlbum(list, ID, 'x', NOW)).toBeNull();
    expect(monthNeed(list, ID)).toMatchObject({ have: 4, need: 6, ids: ['wait'], go: 'sort' });
    expect(monthNeed(month(6), ID)).toBeNull();
  });
  it('ce a scos omul nu mai e propus, iar ciorna văzută înainte de sfârșitul lunii se arată din nou', () => {
    const list = month(9);
    const prev: AlbumRecord = { id: ID, kind: 'month', title: '', pages: [], removed: [list[0].id], seen: true, updatedAt: day(30) };
    const next = draftAlbum(list, ID, 'x', NOW, prev)!;
    expect(next.pages.flatMap(x => x.photoIds)).not.toContain(list[0].id);
    expect(next.seen).toBeUndefined();
    expect(draftAlbum(list, ID, 'x', NOW, { ...prev, updatedAt: NOW })!.seen).toBe(true);
  });
  it('luna trecută mereu, luna curentă doar în ultimele două zile', () => {
    expect(draftMonths(day(29))).toEqual(['2026-11']);
    expect(draftMonths(day(30))).toEqual(['2026-11', '2026-12']);
    expect(draftMonths(NOW)).toEqual(['2026-12']);
    expect(monthDone('2026-12', day(24))).toBe(false);
    expect(monthDone('2026-12', NOW)).toBe(true);
  });
  it('lunile cu destule poze, cele mai noi întâi; se deschide cea terminată', () => {
    const list = [...month(7), ...month(7).map(x => ({ ...x, id: `o${x.id}`, capturedAt: day(4, 9, 9) }))];
    expect(albumMonths(list, [])).toEqual(['2026-12', '2026-10']);
    expect(defaultMonth(list, [], NOW)).toBe('2026-12');
    expect(defaultMonth([], [], NOW)).toBe('2026-12');
    expect(albumMonths([], [{ id: '2026-03', kind: 'month' } as AlbumRecord])).toEqual(['2026-03']);
  });
});

describe('ce schimbă omul', () => {
  const make = (list: PhotoView[]) => draftAlbum(list, ID, 'x', NOW)!;
  it('scoasă, înlocuită, pusă pe copertă: albumul e al lui', () => {
    const list = month(12), a = make(list), id = a.pages[1].photoIds[0], cover = a.pages[0].photoIds[0];
    const out = removePhoto(a, id, NOW);
    expect(out.edited).toBe(true);
    expect(out.removed).toEqual([id]);
    expect(out.pages.flatMap(x => x.photoIds)).toHaveLength(11);
    expect(replacePhoto(a, id, 'new', NOW).pages[1].photoIds[0]).toBe('new');
    expect(replacePhoto(a, id, cover, NOW)).toBe(a); // e deja în album
    const c = makeCover(a, id, NOW);
    expect(c.pages[0].photoIds).toEqual([id]);
    expect(c.pages[1].photoIds[0]).toBe(cover);
  });
  it('un rând gol nu rămâne în album', () => {
    const a = writeLine(make(month(8)), 1, 'Prima zăpadă', NOW);
    expect(a.pages[1].line).toBe('Prima zăpadă');
    expect(writeLine(a, 1, '  ', NOW).pages[1].line).toBeUndefined();
  });
});

describe('la deschidere și la export', () => {
  it('pozele dispărute și oamenii ascunși între timp nu apar, dar revin dacă omul nu mai e ascuns', () => {
    const list = month(12).map((x, i) => (i % 3 === 0 ? { ...x, personNames: ['Fostul'] } : x)) as PhotoView[];
    const a: AlbumRecord = { id: ID, kind: 'month', title: 'x', pages: pagesFrom(list), removed: [], edited: true, updatedAt: NOW };
    const gone = list[1].id;
    setPersonHidden('Fostul', true);
    const view = albumView(a, withoutHidden(list.filter(x => x.id !== gone)));
    expect(viewIds(view)).not.toContain(gone);
    expect(view.flatMap(x => x.photos).some(x => x.personNames.includes('Fostul'))).toBe(false);
    setPersonHidden('Fostul', false);
    expect(viewIds(albumView(a, withoutHidden(list)))).toHaveLength(12);
  });
  it('fără copertă, altă poză îi ia locul, o singură dată', () => {
    const list = month(8), a = draftAlbum(list, ID, 'x', NOW)!, cover = a.pages[0].photoIds[0];
    const view = albumView(a, list.filter(x => x.id !== cover));
    const ids = viewIds(view);
    expect(view[0].photos).toHaveLength(1);
    expect(new Set(ids).size).toBe(7);
    expect(settleCover(a, view).pages[0].photoIds).toEqual([view[0].photos[0].id]);
    expect(settleCover(a, albumView(a, list))).toBe(a);
  });
  it('fără nicio poză rămasă nu există pagini', () => { expect(albumView(draftAlbum(month(8), ID, 'x', NOW)!, [])).toEqual([]); });
});

describe('PDF-ul: primul e gratuit, ce e al omului rămâne al lui', () => {
  const a = (id: string, extra: Partial<AlbumRecord> = {}): AlbumRecord => ({ id, kind: 'month', title: '', pages: [], removed: [], updatedAt: 0, ...extra });
  it('primul album: liber; al doilea: Pro', () => {
    expect(exportRight(a('2026-11'), [a('2026-11'), a('2026-10')], true)).toBe('first');
    expect(exportRight(a('2026-12'), [a('2026-11', { unlocked: true })], true)).toBe('locked');
  });
  it('albumul deja făcut se exportă oricând, și după expirare', () => {
    const mine = a('2026-11', { unlocked: true });
    expect(exportRight(mine, [mine, a('2026-12', { unlocked: true })], true)).toBe('yours');
  });
  it('cu Pro, orice album; povestea unui copil nu consumă albumul gratuit', () => {
    expect(exportRight(a('2026-12'), [a('2026-11', { unlocked: true })], false)).toBe('pro');
    expect(exportRight(a('2026-12'), [a('kid:1', { kind: 'kid', unlocked: true })], true)).toBe('first');
  });
});
