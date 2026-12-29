import { describe, expect, it } from 'vitest';
import type { PhotoView } from '../state/store';
import { en } from '../i18n/en';
import { ro } from '../i18n/ro';
import { monthStart } from './coverage';
import { doneByAi, galleryOrder, orderStep, type GalleryOrder } from './galleryOrder';

const NOW = new Date(2026, 10, 12, 12).getTime();
const at = (y: number, m: number, d = 5) => new Date(y, m, d, 12).getTime();
const p = (id: string, when: number, o: Partial<PhotoView> = {}) => ({ id, fileName: `${id}.jpg`, status: 'selected', aiDecided: true, aiScore: 60, faceCount: 0, personNames: [], sceneTags: [], importedAt: 1, capturedAt: when, ...o }) as unknown as PhotoView;
const lot = (n: number, y: number, m: number, o: Partial<PhotoView> = {}) => Array.from({ length: n }, (_, i) => p(`${y}-${m}-${i}`, at(y, m, 1 + (i % 27)), o));
/** Iulie 2025 și mai 2026 gata; septembrie 2026 mai are 6 de ales, iar noiembrie e luna de acum. */
const photos = [...lot(20, 2025, 6), ...lot(20, 2026, 4), ...lot(4, 2026, 8), ...lot(6, 2026, 8, { status: 'review' }).map(x => ({ ...x, id: `${x.id}-r` })), ...lot(3, 2026, 10)];
const phone = (list: readonly PhotoView[], more: Record<number, number> = {}) => {
  const out = new Map<number, number>();
  for (const x of list) out.set(monthStart(x.capturedAt!), (out.get(monthStart(x.capturedAt!)) ?? 0) + 1);
  for (const [m, n] of Object.entries(more)) out.set(Number(m), (out.get(Number(m)) ?? 0) + n);
  return out;
};
const none: ReadonlySet<string> = new Set();
const states = (o: GalleryOrder) => Object.fromEntries(o.years.flatMap(y => y.months.map(m => [`${y.year}-${new Date(m.start).getMonth()}`, m.state])));

describe('harta galeriei', () => {
  it('o lună gata, una deschisă cu câte poze de ales, luna de acum: nu se numără', () => {
    const o = galleryOrder(photos, phone(photos), none, NOW);
    expect(o).toMatchObject({ sure: true, done: 2, count: 3, unread: 0, total: 53, next: { start: at(2026, 8, 1) - 12 * 3_600_000, ask: 6 } });
    expect(states(o)).toEqual({ '2025-6': 'done', '2026-4': 'done', '2026-8': 'open', '2026-10': 'now' });
    expect(o.years.map(y => [y.year, y.done, y.past])).toEqual([[2026, 1, 2], [2025, 1, 1]]);
  });

  it('galeria citită pe jumătate: nicio lună „în ordine”, nici cele citite toate', () => {
    const o = galleryOrder(photos, phone(photos, { [monthStart(at(2024, 2))]: 40, [monthStart(at(2025, 6))]: 5 }), none, NOW);
    expect(o.sure).toBe(false);
    expect(o.unread).toBe(45);
    expect(states(o)).toEqual({ '2024-2': 'unread', '2025-6': 'part', '2026-4': 'seen', '2026-8': 'open', '2026-10': 'now' });
    expect(o.years.every(y => y.done === 0)).toBe(true);
  });

  it('nu se știe câte poze are telefonul, sau sunt prea puține: nu se spune nimic despre luni', () => {
    const unknown = galleryOrder(photos, null, none, NOW);
    expect([unknown.sure, unknown.unread]).toEqual([false, -1]);
    const small = [...lot(3, 2026, 4), ...lot(3, 2026, 5)];
    expect(galleryOrder(small, phone(small), none, NOW).sure).toBe(false);
    const oneMonth = lot(60, 2026, 4);
    expect(galleryOrder(oneMonth, phone(oneMonth), none, NOW).sure).toBe(false);
    expect(galleryOrder([], new Map(), none, NOW)).toMatchObject({ years: [], sure: false, next: null });
  });

  it('pozele de azi, încă necitite, nu strică lunile încheiate', () => {
    expect(galleryOrder(photos, phone(photos, { [monthStart(NOW)]: 12 }), none, NOW)).toMatchObject({ sure: true, done: 2, unread: 12 });
  });

  it('„Revin mâine”: luna rămâne deschisă pe hartă, dar azi urmează alta', () => {
    const later = new Set(photos.filter(x => x.status === 'review').map(x => x.id));
    const o = galleryOrder([...photos, ...lot(2, 2024, 1, { status: 'review' })], new Map(), later, NOW);
    expect(states(o)['2026-8']).toBe('open');
    expect(o.next).toMatchObject({ start: monthStart(at(2024, 1)), ask: 2 });
  });

  it('coperta lunii e o poză a omului, nu un afiș cu notă mai mare', () => {
    const list = [p('afis', at(2026, 4), { aiScore: 99, poster: 'yes' }), p('mia', at(2026, 4), { aiScore: 40 }), p('captura', at(2026, 4), { aiScore: 100, aside: 'screenshot' })];
    for (const l of [list, [...list].reverse()]) expect(galleryOrder(l, phone(l), none, NOW).years[0].months[0].cover?.id).toBe('mia');
  });

  it('aceleași luni la schimbarea lunii și a orei', () => {
    const edge = [new Date(2026, 2, 1).getTime() - 1, new Date(2026, 2, 1).getTime(), new Date(2026, 2, 29, 3, 30).getTime(), new Date(2026, 3, 1).getTime() - 1, new Date(2026, 3, 1).getTime()];
    for (let i = 0; i < 2; i++) expect(edge.map(t => new Date(monthStart(t)).getMonth())).toEqual([1, 2, 2, 2, 3]);
  });

  it('30.000 de poze: iese repede', () => {
    const many = Array.from({ length: 30_000 }, (_, i) => p(`m${i}`, NOW - (i % 2900) * 86_400_000, { status: i % 6 ? 'selected' : 'review' }));
    const t0 = performance.now();
    galleryOrder(many, new Map(), none, NOW);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe('ce a hotărât AI-ul singur', () => {
  it('nu numără ce a ales omul și ce încă îl așteaptă', () => {
    expect(doneByAi([p('a', NOW), p('b', NOW, { status: 'rejected' }), p('ana', NOW, { aiDecided: false }), p('c', NOW, { status: 'review' }), p('d', NOW, { aside: 'screenshot' })])).toEqual({ kept: 1, dropped: 1, aside: 1 });
  });
});

describe('un singur lucru de făcut', () => {
  const o = { next: { start: 1, ask: 6 }, total: 1000, unread: 0, sure: true };
  const s = { reading: false, sampleOnly: false, path: true, waiting: true };
  it('citirea înaintea lunilor, lunile înaintea pozelor în plus, apoi ce a rămas', () => {
    expect(orderStep(o, { ...s, reading: true })).toBe('reading');
    expect(orderStep(o, { ...s, sampleOnly: true })).toBe('read');
    expect(orderStep({ ...o, unread: 400 }, s)).toBe('read');
    expect(orderStep({ ...o, unread: 100 }, s)).toBe('month');
    expect(orderStep(o, s)).toBe('month');
    expect(orderStep({ ...o, next: null }, s)).toBe('path');
    expect(orderStep({ ...o, next: null }, { ...s, path: false })).toBe('waiting');
    expect(orderStep({ ...o, next: null, unread: 100 }, { ...s, path: false, waiting: false })).toBe('read');
    expect(orderStep({ ...o, next: null, unread: -1 }, { ...s, path: false, waiting: false })).toBe('none');
  });
});

describe('numele filei', () => {
  it('textele care trimit la ea îi spun la fel, în română și în engleză', () => {
    for (const [d, name] of [[ro, 'Ordine'], [en, 'Tidy']] as const) {
      expect([d['lx.nav.clean'], d['lx.clean.title'], d['lx.tour.clean.title']]).toEqual([name, name, name]);
      for (const k of ['v40.test.ask.recover', 'lx.trash.restoreHint', 'lx.feed.frees', 'lx.reader.offer', 'lx.ask.openClean', 'v41.order.ask.say'] as const) expect(d[k]).toContain(name);
    }
  });
});
