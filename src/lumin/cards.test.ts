import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PhotoView } from '../state/store';
import { CARD_STYLES, cardPicks, dueCards, mothersDay, occasionsFor, orthodoxEaster, renderCard, westernEaster } from './cards';
import { setPersonHidden } from './hiddenPeople';

const pro = vi.hoisted(() => ({ on: false }));
vi.mock('../core/entitlement', async orig => ({ ...(await orig<object>()), isPremium: () => pro.on }));

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 15).getTime();
const kinds = (t: number, locale = 'ro', b = {}) => dueCards(t, locale, b).map(c => c.occasion);
const ymd = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');

describe('când se propune o felicitare', () => {
  it('știe datele Paștelui, ortodox și apusean', () => {
    expect([2024, 2025, 2026, 2027].map(y => ymd(orthodoxEaster(y)))).toEqual(['2024-5-5', '2025-4-20', '2026-4-12', '2027-5-2']);
    expect([2024, 2025, 2026, 2027].map(y => ymd(westernEaster(y)))).toEqual(['2024-3-31', '2025-4-20', '2026-4-5', '2027-3-28']);
  });
  it('Crăciunul înainte de 25, apoi Anul Nou, cu anul care vine', () => {
    expect(kinds(at(2026, 12, 24))).toEqual(['christmas']);
    expect(kinds(at(2026, 12, 5))).toEqual([]);
    expect(dueCards(at(2026, 12, 29), 'ro')).toEqual([{ occasion: 'newyear', days: 3, year: 2027 }]);
    expect(dueCards(at(2027, 1, 2), 'ro')[0]).toMatchObject({ occasion: 'newyear', year: 2027 });
    expect(kinds(at(2027, 1, 8))).toEqual([]);
  });
  it('Paștele după calendarul limbii; 8 Martie doar până în ziua lui', () => {
    expect(kinds(at(2026, 4, 9))).toEqual(['easter']);
    expect(kinds(at(2026, 4, 3), 'en')).toEqual(['easter']);
    expect(kinds(at(2026, 4, 3), 'ro')).toEqual([]);
    expect(kinds(at(2026, 3, 8))).toEqual(['march8']);
    expect(kinds(at(2026, 3, 9))).toEqual([]);
  });
  it('Ziua Mamei, 1 Iunie și 1 Decembrie', () => {
    expect(mothersDay(2026, 'ro').getDate()).toBe(3);
    expect(mothersDay(2027, 'ro').getDate()).toBe(2);
    expect(mothersDay(2027, 'en').getDate()).toBe(9);
    expect(kinds(at(2026, 5, 3))).toEqual(['mother']);
    expect(kinds(at(2026, 5, 4))).toEqual([]);
    expect(kinds(at(2026, 6, 1))).toEqual(['children']);
    expect(kinds(at(2026, 12, 1))).toEqual(['national']);
    expect(kinds(at(2026, 12, 1), 'en')).toEqual([]);
    expect(occasionsFor('en')).not.toContain('national');
    // În 2027 Paștele și Ziua Mamei cad în aceeași duminică: se propun amândouă.
    expect(kinds(at(2027, 5, 2))).toEqual(['easter', 'mother']);
  });
  it('ziua cuiva din Oameni, cea mai apropiată întâi', () => {
    const due = dueCards(at(2026, 12, 22), 'ro', { Mia: { month: 12, day: 23 }, Luca: { month: 6, day: 1 } });
    expect(due.map(c => [c.occasion, c.name])).toEqual([['birthday', 'Mia'], ['christmas', undefined]]);
  });
});

describe('poza felicitării', () => {
  const now = at(2026, 12, 24);
  const p = (id: string, o: Partial<PhotoView> = {}) => ({ id, status: 'selected', aiScore: 60, faceCount: 0, personNames: [], bestSmile: 0, importedAt: now, capturedAt: now - 86_400_000, ...o }) as unknown as PhotoView;
  beforeEach(() => localStorage.clear());
  it('familia care zâmbește trece înaintea unei căni frumoase', () => {
    expect(cardPicks([p('cana', { aiScore: 95 }), p('familie', { faceCount: 4, bestSmile: 0.8 })], { occasion: 'christmas' }, now)[0]).toBe('familie');
  });
  it('fără capturi, fără respinse, fără oameni ascunși, una din serie', () => {
    setPersonHidden('Dan', true);
    const ids = cardPicks([p('doc', { aside: 'document' as PhotoView['aside'] }), p('nu', { status: 'rejected' }), p('dan', { personNames: ['Dan'], faceCount: 1 }), p('a', { groupId: 'g' }), p('b', { groupId: 'g', aiScore: 40 })], { occasion: 'christmas' }, now);
    expect(ids).toEqual(['a']);
  });
  it('de ziua Miei, poze cu Mia', () => {
    expect(cardPicks([p('familie', { faceCount: 4, bestSmile: 1 }), p('mia', { faceCount: 1, personNames: ['Mia'] })], { occasion: 'birthday', name: 'Mia' }, now)).toEqual(['mia']);
  });
});

describe('semnătura', () => {
  const words = (style: (typeof CARD_STYLES)[number]) => {
    const said: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (o, k: string) => k in o ? o[k] : k === 'fillText' ? (s: string) => said.push(s) : k === 'measureText' ? (s: string) => ({ width: s.length * 20 }) : () => ({ addColorStop: () => undefined }),
      set: (o, k: string, v) => { o[k] = v; return true; }
    }) as unknown as CanvasRenderingContext2D;
    renderCard(ctx, 1080, 1350, null, { style, occasion: 'christmas', title: 'Crăciun fericit!', message: 'Cu drag' });
    return said;
  };
  it('discretă la gratuit, deloc la Pro, în toate stilurile', () => {
    for (const s of CARD_STYLES) {
      pro.on = false; expect(words(s), s).toContain('Cherrypic');
      pro.on = true; expect(words(s), s).toEqual(['Crăciun fericit!', 'Cu drag']);
    }
  });
});
