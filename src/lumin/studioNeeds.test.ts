import { beforeEach, describe, expect, it } from 'vitest';
import type { PhotoView } from '../state/store';
import { familyMonth, needOf } from './studioNeeds';

const now = new Date(2026, 11, 24, 12).getTime(), DAY = 86_400_000;
const p = (id: string, o: Partial<PhotoView> = {}) => ({ id, status: 'selected', aiScore: 60, faceCount: 1, personNames: [], bestSmile: 0, importedAt: now, capturedAt: now - DAY, ...o }) as unknown as PhotoView;
beforeEach(() => localStorage.clear());

describe('ce lipsește unei creații', () => {
  it('Luna pentru bunici: spune câte lipsesc și aduce pozele cu oameni încă nehotărâte', () => {
    const need = needOf('family', [p('a'), p('b', { status: 'review', aiScore: 70 }), p('c', { status: 'review', aiScore: 90 }), p('d', { status: 'review', faceCount: 0 }), p('vechi', { status: 'review', capturedAt: now - 60 * DAY })], now);
    expect(need).toMatchObject({ what: 'people', have: 1, need: 3, ids: ['c', 'b'], go: 'sort' });
  });
  it('nu cere nimic când sunt destule', () => {
    expect(needOf('family', [p('a'), p('b'), p('c')], now)).toBeNull();
    expect(needOf('reel', [p('a'), p('b')], now)).toBeNull();
    expect(needOf('capsule', [], now)).toBeNull();
  });
  it('fără nicio poză, butonul duce la adăugat', () => {
    for (const t of ['family', 'reel', 'collage', 'card', 'duel', 'cover', 'yearMin', 'together']) expect(needOf(t, [], now)?.go, t).toBe('add');
  });
  it('cu totul hotărât, butonul duce în Galerie, nu la o sortare goală', () => {
    expect(needOf('reel', [p('a')], now)).toMatchObject({ go: 'gallery', ids: [] });
  });
  it('Legăturile cer doi oameni cu câte trei poze', () => {
    const three = (n: string) => [1, 2, 3].map(i => p(n + i, { personNames: [n] }));
    expect(needOf('links', three('Mia'), now)).toMatchObject({ what: 'names', have: 1, need: 2, go: 'people' });
    expect(needOf('links', [...three('Mia'), ...three('Luca')], now)).toBeNull();
  });
  it('capturile nu se pun la socoteală', () => {
    expect(needOf('collage', [p('a', { aside: 'screenshot' as PhotoView['aside'] }), p('b')], now)).toMatchObject({ have: 1, need: 2 });
  });
});

it('Luna pentru bunici: una din fiecare serie, oamenii întâi', () => {
  expect(familyMonth([p('a', { groupId: 'g', aiScore: 90 }), p('b', { groupId: 'g' }), p('c', { aiScore: 50 }), p('necitita', { faceCount: 0, facesPending: true, aiScore: 99 })], now)).toEqual(['a', 'c', 'necitita']);
});
