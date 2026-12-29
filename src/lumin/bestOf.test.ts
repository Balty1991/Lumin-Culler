import { beforeEach, describe, expect, it } from 'vitest';
import type { PhotoView } from '../state/store';
import { BEST_SIZE, joinBest, markBest, pickBest, readBest, type BestFact } from './bestOf';

const DAY = 86_400_000, START = new Date(2024, 0, 5, 12).getTime();
/** O poză bună cu Mia; `day` = câte zile după început. */
const photo = (id: string, day: number, x: Partial<PhotoView> = {}): PhotoView => ({
  id, status: 'selected', aiScore: 60, aesthetic: 6, faceCount: 1, personNames: ['Mia'], sharpness: 80, exposure: 50, allEyesOpen: true, bestSmile: .5,
  rating: 0, aiDecided: true, sceneTags: [], capturedAt: START + day * DAY, importedAt: START, ...x
} as unknown as PhotoView);
const ids = (l: readonly PhotoView[]) => l.map(p => p.id);
const year = Array.from({ length: 60 }, (_, i) => photo(`y${i}`, i * 6));

beforeEach(() => localStorage.clear());

describe('cele mai bune cu un om', () => {
  it('douăsprezece, cele mai noi întâi, întinse pe tot anul și mereu aceleași', () => {
    const best = pickBest(year);
    expect(best).toHaveLength(BEST_SIZE);
    expect(best.map(p => p.capturedAt)).toEqual(best.map(p => p.capturedAt).sort((a, b) => b! - a!));
    expect(new Set(best.map(p => new Date(p.capturedAt!).getMonth())).size).toBeGreaterThanOrEqual(11);
    expect(ids(pickBest([...year].reverse()))).toEqual(ids(best));
  });

  it('o lună plină de poze foarte bune nu ia toate locurile', () => {
    const party = Array.from({ length: 30 }, (_, i) => photo(`p${i}`, 400 + i / 10, { aesthetic: 8 }));
    const best = ids(pickBest([...year, ...party]));
    expect(best.filter(id => id.startsWith('p'))).toHaveLength(1);
  });

  it('doar păstrate, cu fața clară și ochii deschiși', () => {
    const no = [
      photo('waiting', 1, { status: 'review' }), photo('rejected', 2, { status: 'rejected' }), photo('aside', 3, { aside: 'document' } as Partial<PhotoView>),
      photo('blurry', 4, { sharpness: 5 }), photo('shut', 5, { allEyesOpen: false }), photo('noFace', 6, { faceCount: 0 }), photo('unread', 7, { facesPending: true })
    ];
    expect(ids(pickBest([...no, photo('ok', 8)]))).toEqual(['ok']);
  });

  it('una din fiecare serie, clipă și imagine', () => {
    const list = [
      photo('s1', 1, { groupId: 's' }), photo('s2', 2, { groupId: 's', aesthetic: 7 }),
      photo('m1', 10), photo('m2', 10 + 5 / 1440, { aesthetic: 7 }),
      photo('h1', 20), photo('h2', 30, { aesthetic: 7 }),
      // Descărcate în același minut: ora lor nu spune că sunt aceeași clipă.
      photo('d1', 40, { capturedAtExact: false }), photo('d2', 40, { capturedAtExact: false })
    ];
    const facts = new Map<string, BestFact>([['h1', { ar: 1, hash: '0'.repeat(64) }], ['h2', { ar: 1, hash: '0'.repeat(64) }]]);
    expect(ids(pickBest(list, { facts })).sort()).toEqual(['d1', 'd2', 'h2', 'm2', 's2']);
  });

  it('gustul omului și alegerile lui cântăresc mai mult decât frumusețea', () => {
    const pair = (x: Partial<PhotoView>, y: Partial<PhotoView>) => ids(pickBest([photo('a', 1, x), photo('b', 40, y)], { max: 1 }));
    expect(pair({ aesthetic: 6.8, tasteP: .1 }, { aesthetic: 6, tasteP: .9 })).toEqual(['b']);
    expect(pair({ aesthetic: 6.5 }, { aiDecided: false })).toEqual(['b']);
  });

  it('favoritele din telefon intră primele; fața lui, slabă în poză, o trimite la urmă', () => {
    expect(ids(pickBest([...year, photo('heart', 3, { aesthetic: 3 })], { loved: new Set(['heart']) }))).toContain('heart');
    const facts = new Map<string, BestFact>([['a', { ar: 1, face: -2 }], ['b', { ar: 1, face: 2 }]]);
    expect(ids(pickBest([photo('a', 1, { aesthetic: 7 }), photo('b', 40)], { facts, max: 1 }))).toEqual(['b']);
  });

  it('ce a scos omul nu revine, nici prin alt cadru al seriei, iar altă poză îi ia locul', () => {
    const [first] = pickBest(year);
    const next = pickBest(year, { out: [first.id] });
    expect(next).toHaveLength(BEST_SIZE);
    expect(ids(next)).not.toContain(first.id);
    const series = [photo('s1', 1, { groupId: 's' }), photo('s2', 1, { groupId: 's' }), photo('c', 9)];
    expect(ids(pickBest(series, { out: ['s1'] }))).toEqual(['c']);
  });

  it('ce a fixat rămâne și când vin poze mai bune; pleacă doar dacă omul nu o mai păstrează', () => {
    const weak = photo('weak', 2, { aesthetic: 1, sharpness: 5 }), better = Array.from({ length: 40 }, (_, i) => photo(`n${i}`, 400 + i * 5, { aesthetic: 9 }));
    const best = ids(pickBest([weak, ...year, ...better], { pin: ['weak'] }));
    expect(best).toContain('weak');
    expect(best).toHaveLength(BEST_SIZE);
    expect(best.some(id => id.startsWith('n'))).toBe(true);
    expect(ids(pickBest([{ ...weak, status: 'rejected' }], { pin: ['weak'] }))).toEqual([]);
    expect(pickBest(year, { pin: ids(year).slice(0, 14) })).toHaveLength(14);
  });

  it('ține minte pe om, iar doi oameni uniți nu pierd nimic', () => {
    markBest('Mia', 'a', 'pin'); markBest('Mia', 'b', 'out'); markBest('Ana', 'b', 'pin'); markBest('Ana', 'c', 'out');
    expect(markBest('Mia', 'a', 'out')).toEqual({ pin: [], out: ['b', 'a'] });
    markBest('Mia', 'a', 'pin');
    joinBest('Mia', 'Ana');
    expect(readBest('Mia')).toEqual({ pin: ['a', 'b'], out: ['c'] });
    expect(readBest('Ana')).toEqual({ pin: [], out: [] });
    localStorage.setItem('cp.best.v1', '{stricat');
    expect(readBest('Mia')).toEqual({ pin: [], out: [] });
  });

  it('30.000 de poze cu același om nu țin ecranul pe loc', () => {
    const many = Array.from({ length: 30_000 }, (_, i) => photo(`x${i}`, i / 10, { aesthetic: 3 + (i * 7919) % 700 / 100 }));
    const at = performance.now();
    expect(pickBest(many)).toHaveLength(BEST_SIZE);
    const ms = performance.now() - at;
    expect(ms).toBeLessThan(1500);
  });
});
