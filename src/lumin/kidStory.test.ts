import { beforeEach, describe, expect, it } from 'vitest';
import type { AlbumRecord } from '../core/db';
import type { PhotoView } from '../state/store';
import { setPersonHidden, withoutHidden } from './hiddenPeople';
import { birthdayPhotos, confirmFirst, kidLine, kidPool, kidRemove, kidReplace, kidStory, proposedFirsts, refuseFirst } from './kidStory';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const p = (id: string, when: number | undefined, extra: Partial<PhotoView> = {}): PhotoView => ({
  id, fileName: 'IMG.jpg', importedAt: 0, capturedAt: when, personNames: ['Mia'], faceCount: 1, aiScore: 60, sharpness: 80, status: 'selected', ...extra
} as unknown as PhotoView);
const rec = (extra: Partial<AlbumRecord> = {}): AlbumRecord => ({ id: 'kid:1', kind: 'kid', title: '', pages: [], removed: [], updatedAt: 0, ...extra });
const keys = (list: ReturnType<typeof kidStory>) => list.map(x => x.key);
beforeEach(() => localStorage.clear());

const photos = [
  p('a', at(2024, 1, 5)), p('b', at(2024, 1, 20), { aiScore: 90 }), p('c', at(2024, 3, 2)),
  p('snow', at(2024, 12, 1), { aiDescription: 'a girl playing in the snow' }), p('snow2', at(2025, 1, 3), { aiDescription: 'snow' })
];

describe('povestea copilului', () => {
  it('o poză pe lună, în ordinea timpului, după copertă; fără poze respinse, fără dată sau cu alții', () => {
    const list = [...photos, p('x', at(2024, 5, 1), { status: 'rejected' }), p('y', undefined), p('z', at(2024, 6, 1), { capturedAtExact: false }), p('w', at(2024, 7, 1), { personNames: ['Luca'] })];
    const out = kidStory(list, 'Mia', rec());
    expect(keys(out)).toEqual(['cover', 'm:2024-01', 'm:2024-03', 'm:2024-12', 'm:2025-01']);
    expect(out[1].photos.map(x => x.id)).toEqual(['b']);
  });
  it('nicio vârstă fără anul nașterii scris de om', () => {
    expect(kidStory(photos, 'Mia', rec(), { month: 3, day: 2 }).every(x => x.age === null && x.turns === undefined)).toBe(true);
    const out = kidStory(photos, 'Mia', rec(), { month: 3, day: 2, year: 2022 });
    expect(out.find(x => x.key === 'b:2024')).toMatchObject({ turns: 2, age: { years: 2, months: 0 } });
  });
  it('ziua de naștere: ±1 zi, și peste granița de an, dar nu înainte de naștere', () => {
    const list = [p('eve', at(2023, 12, 31, 20)), p('day', at(2024, 1, 1)), p('far', at(2024, 1, 3)), p('old', at(2021, 1, 1))];
    const out = birthdayPhotos(list, { month: 1, day: 1, year: 2022 });
    expect([...out.keys()]).toEqual([2024]);
    expect(out.get(2024)!.map(x => x.id)).toEqual(['eve', 'day']);
  });
  it('premierele sunt propuneri: intră doar cu „Da”, iar „Nu” trece la următoarea', () => {
    expect(keys(kidStory(photos, 'Mia', rec()))).not.toContain('f:snow');
    const [first] = proposedFirsts(photos, 'Mia', rec());
    expect(first).toMatchObject({ key: 'snow', photo: { id: 'snow' } });
    const yes = confirmFirst(rec(), 'snow', 'snow', 1);
    expect(proposedFirsts(photos, 'Mia', yes)).toEqual([]);
    const story = kidStory(photos, 'Mia', yes);
    expect(story.find(x => x.kind === 'first')).toMatchObject({ first: 'snow' });
    // Aceeași poză nu mai apare și ca poză a lunii.
    expect(keys(story)).not.toContain('m:2024-12');
    expect(proposedFirsts(photos, 'Mia', refuseFirst(rec(), 'snow', 'snow', 1))[0].photo.id).toBe('snow2');
  });
  it('se salvează doar alegerile omului', () => {
    const lined = kidLine(rec(), 'm:2024-03', 'Primul dinte', 1);
    expect(lined.pages).toEqual([{ key: 'm:2024-03', photoIds: [], line: 'Primul dinte' }]);
    expect(kidLine(lined, 'm:2024-03', ' ', 2).pages).toEqual([]);
    expect(kidStory(photos, 'Mia', lined).find(x => x.key === 'm:2024-03')!.line).toBe('Primul dinte');
  });
  it('înlocuită sau scoasă: următoarea poză a lunii îi ia locul', () => {
    const jan = kidStory(photos, 'Mia', rec())[1];
    expect(kidPool(photos, 'Mia', jan).map(x => x.id)).toEqual(['a']);
    expect(kidStory(photos, 'Mia', kidReplace(rec(), jan, 'b', 'a', 1))[1].photos[0].id).toBe('a');
    const out = kidRemove(rec(), jan, 'b', 1);
    expect(kidStory(photos, 'Mia', out)[1].photos[0].id).toBe('a');
    const first = kidStory(photos, 'Mia', confirmFirst(rec(), 'snow', 'snow', 1)).find(x => x.kind === 'first')!;
    const undone = kidRemove(confirmFirst(rec(), 'snow', 'snow', 1), first, 'snow', 2);
    expect(keys(kidStory(photos, 'Mia', undone))).toContain('m:2024-12');
  });
  it('luna aniversării nu repetă ziua: arată altceva sau nimic', () => {
    const list = [p('day', at(2024, 6, 10)), p('day2', at(2024, 6, 11)), p('may', at(2024, 5, 1))];
    expect(keys(kidStory(list, 'Mia', rec(), { month: 6, day: 10 }))).toEqual(['cover', 'm:2024-05', 'b:2024']);
    expect(keys(kidStory([...list, p('later', at(2024, 6, 25))], 'Mia', rec(), { month: 6, day: 10 }))).toEqual(['cover', 'm:2024-05', 'b:2024', 'm:2024-06']);
  });
  it('o poză mișcată intră doar când luna n-are alta', () => {
    expect(kidStory([p('blur', at(2024, 6, 1), { sharpness: 8, aiScore: 99 }), p('ok', at(2024, 6, 2), { aiScore: 40 })], 'Mia', rec())[1].photos[0].id).toBe('ok');
  });
  it('pozele cu cineva ascuns nu apar', () => {
    const list = [...photos, p('ex', at(2024, 8, 1), { personNames: ['Mia', 'Fostul'] })];
    setPersonHidden('Fostul', true);
    expect(keys(kidStory(withoutHidden(list), 'Mia', rec()))).not.toContain('m:2024-08');
  });
  it('fără poze: nicio pagină', () => { expect(kidStory([], 'Mia', rec())).toEqual([]); });
});
