import { describe, expect, it } from 'vitest';
import { minuteBatch, tomorrowText } from './minuteBatch';
import { onThisDay } from './momentAlbums';
import type { PhotoView } from '../state/store';

const day = 86_400_000;
const now = new Date(2026, 10, 12, 12).getTime();
const p = (id: string, ago: number, status = 'review', extra: Partial<PhotoView> = {}) =>
  ({ id, status, aiScore: 50, personNames: [], importedAt: now - ago * day, capturedAt: now - ago * day, ...extra }) as unknown as PhotoView;

describe('un minut azi', () => {
  const july = (id: string, extra: Partial<PhotoView> = {}, status = 'review') => p(id, 0, status, { capturedAt: new Date(2023, 6, 9, 10).getTime(), aiScore: 50, ...extra });
  const JULY = new Date(2023, 6, 1).getTime();

  it('o singură lună, cea mai nouă cu destule poze, cu cele mai nesigure întâi și cel mult 10', () => {
    const photos = [p('azi', 0), p('ieri', 1), ...Array.from({ length: 14 }, (_, i) => july(`v${i}`, { aiScore: 90 - i })),
      ...Array.from({ length: 8 }, (_, i) => p(`mai-vechi${i}`, 1500 + i))];
    const r = minuteBatch(photos, now);
    expect(r).toMatchObject({ month: JULY, cards: 10, left: 23 });
    expect(r.ids).toEqual(['v13', 'v12', 'v11', 'v10', 'v9', 'v8', 'v7', 'v6', 'v5', 'v4']);
  });
  it('fără capturi, documente și afișe; un tricou cu scris pe Mia nu e un document', () => {
    const photos = [july('bon', { aside: 'document' }), july('afis', { poster: 'maybe' }), july('hartie', { textCoverage: 0.3 }), july('Screenshot', { fileName: 'Screenshot_1.png' }), july('pastrata', {}, 'selected'),
      july('mia', { textCoverage: 0.3, faceCount: 1, personNames: ['Mia'] }), ...['a', 'b', 'c', 'd'].map(id => july(id))];
    expect(minuteBatch(photos, now).ids.sort()).toEqual(['a', 'b', 'c', 'd', 'mia']);
  });
  it('un singur cadru din fiecare serie, iar cardurile aduse de serii încap într-un minut', () => {
    const series = (g: string, n: number) => Array.from({ length: n }, (_, i) => july(`${g}${i}`, { groupId: g, aiScore: 50 + i }));
    const r = minuteBatch([...series('x', 6), ...series('y', 5), ...series('z', 4), july('luca', { aiScore: 80 })], now);
    expect(r.ids).toEqual(['x0', 'y0', 'luca']);
    expect(r.cards).toBe(12);
  });
  it('o lună mică se termină dintr-o dată; pozele răzlețe din mai multe luni vin împreună, cele mai noi întâi', () => {
    expect(minuteBatch(Array.from({ length: 12 }, (_, i) => july(`v${i}`)), now).ids).toHaveLength(12);
    expect(minuteBatch([p('b', 90), p('a', 40), p('c', 200)], now)).toMatchObject({ ids: ['a', 'b', 'c'], month: null });
  });
});

describe('ce te așteaptă mâine: doar ce chiar va fi pe Azi', () => {
  const tr = (key: string, v?: Record<string, string | number>) => `${key} ${JSON.stringify(v ?? {})}`;
  const old = (id: string, y: number, d: number) => p(id, 0, 'selected', { capturedAt: new Date(y, 10, d, 10).getTime(), personNames: [] });
  const open = (n: number) => Array.from({ length: n }, (_, i) => p(`o${i}`, 3 + i, 'review', { personNames: [] }));

  it('amintirea zilei de mâine întâi; cea de azi nu se promite', () => {
    expect(tomorrowText([old('a', 2024, 13), old('b', 2024, 13), ...open(24)], tr, now)).toBe('v41.tomorrow.memory {"years":2,"count":2}');
    expect(tomorrowText([old('a', 2024, 12), old('b', 2024, 12)], tr, now)).toBe('v41.tomorrow.none {}');
  });
  it('exact câte poze arată mâine amintirea: cu vecinele de o zi, cel mult șase', () => {
    const many = [...Array.from({ length: 9 }, (_, i) => old(`m${i}`, 2025, 13)), old('n', 2025, 14)];
    const shown = onThisDay(many as never, now + day)[0];
    expect(tomorrowText(many, tr, now)).toBe(`v41.tomorrow.memory.one {"years":1,"count":${shown.photos.length}}`);
    const few = [old('a', 2025, 13), old('b', 2025, 13), old('c', 2025, 14)];
    expect(tomorrowText(few, tr, now)).toContain('"count":3');
  });
  it('cât AI-ul mai cere exemple, mâine Azi cere antrenamentul: lotul lunii nu se promite', () => {
    expect(tomorrowText(open(24), tr, now, true)).toBe('v41.tomorrow.none {}');
  });
  it('apoi chiar lotul de mâine (cele nouă din noiembrie); sub cinci, Azi nu cere minutul, deci nu se promite', () => {
    expect(tomorrowText(open(24), tr, now)).toBe('v41.tomorrow.minute {"count":9}');
    expect(tomorrowText(open(6), tr, now)).toBe('v41.tomorrow.minute {"count":6}');
    expect(tomorrowText(open(3), tr, now)).toBe('v41.tomorrow.none {}');
  });
});
