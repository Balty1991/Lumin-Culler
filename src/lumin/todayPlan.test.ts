import { describe, expect, it } from 'vitest';
import type { PhotoView } from '../state/store';
import { groupDays } from './days';
import { startOfDay } from '../core/todayDigest';
import { coverFrom, heroAsksOlder, heroMode, quietWeight, splitQuiet, todayNumbers, type PlanInput, type QuietKind } from './todayPlan';

const now = new Date(2026, 11, 24, 20, 0).getTime();
const p = (id: string, extra: Partial<PhotoView> = {}): PhotoView => ({
  id, importedAt: now, capturedAt: now - 3_600_000, personNames: [], faceCount: 0, aiScore: 50, status: 'selected', aiDecided: true, ...extra
} as unknown as PhotoView);
const day = (photos: PhotoView[]) => groupDays(photos).find(d => d.start === startOfDay(now));
const input = (photos: PhotoView[], extra: Partial<PlanInput> = {}): PlanInput => ({
  photos, today: day(photos), busy: false, reading: false, sampling: false, sampleShown: false, inGallery: 0, ritualDone: false, training: false, minute: 0, ...extra
});
const old = (id: string) => p(id, { capturedAt: now - 40 * 86_400_000, status: 'review' });

describe('Azi: un singur răspuns la „ce am de făcut acum?”', () => {
  it('fără poze: gol sau în citire', () => {
    expect(heroMode(input([]))).toBe('empty');
    expect(heroMode(input([], { reading: true }))).toBe('reading');
    expect(heroMode(input([p('a')], { busy: true }))).toBe('reading');
  });
  it('citirea din fundal nu ia locul zilei de azi', () => {
    const list = [p('a'), p('b'), p('c')];
    expect(heroMode(input(list, { reading: true }))).toBe('choose');
    expect(heroMode(input(list, { reading: true, sampling: true }))).toBe('reading');
  });
  it('pozele de azi: de ales, apoi gata', () => {
    const list = [p('a'), p('b'), p('c', { status: 'review' })];
    expect(heroMode(input(list))).toBe('choose');
    // Minutul făcut, dar a rămas una nehotărâtă: tot de ales.
    expect(heroMode(input(list, { ritualDone: true }))).toBe('choose');
    expect(heroMode(input([p('a'), p('b'), p('c')], { ritualDone: true }))).toBe('done');
    expect(heroMode(input(list.map(x => ({ ...x, status: 'selected', aiDecided: false }) as PhotoView)))).toBe('done');
  });
  it('fără poze azi: antrenament, apoi minutul (o dată pe zi), apoi liniște', () => {
    const list = Array.from({ length: 6 }, (_, i) => old(`o${i}`));
    expect(heroMode(input(list, { training: true, minute: 6 }))).toBe('train');
    expect(heroMode(input(list, { minute: 6 }))).toBe('minute');
    expect(heroMode(input(list, { minute: 6, ritualDone: true }))).toBe('rest');
    expect(heroMode(input([p('s', { aside: 'screenshot' } as Partial<PhotoView>)]))).toBe('captures');
  });
});

describe('„merită păstrate” doar când AI-ul e sigur', () => {
  it('păstrarea cu fețele nemăsurate trece la „nu sunt sigur”', () => {
    const n = todayNumbers(day([p('a'), p('b', { facesPending: true }), p('c', { status: 'review' }), p('d', { facesPending: true, aiDecided: false }), p('bon', { aside: 'document' } as Partial<PhotoView>)]));
    expect(n.made).toBe(4);
    expect(n.worth.map(x => x.id).sort()).toEqual(['a', 'd']);
    expect(n.unsure.map(x => x.id).sort()).toEqual(['b', 'c']);
  });
  it('o captură nu ajunge poza mare', () => {
    expect(coverFrom([p('s', { aside: 'screenshot' } as Partial<PhotoView>)])).toBeNull();
  });
});

describe('rândurile liniștite', () => {
  const item = (kind: QuietKind) => ({ kind });
  it('cel mult trei, iar restul nu se pierde', () => {
    const all = (['minute', 'space', 'memory', 'payIssue', 'guess'] as QuietKind[]).map(item);
    const { shown, rest } = splitQuiet(all, 3, now);
    expect(shown.map(i => i.kind)).toEqual(['payIssue', 'memory', 'guess']);
    expect(rest.map(i => i.kind)).toEqual(['space', 'minute']);
    expect(splitQuiet(all, -1, now).rest).toHaveLength(5);
  });
  it('lunea, aceleași poze se cer o singură dată, iar întrebările vin pe rând', () => {
    const all = [{ kind: 'weekOrder', asks: 'choose' }, { kind: 'morning', asks: 'choose' }, { kind: 'event', asks: 'answer' }, { kind: 'lesson', asks: 'answer' }, { kind: 'memory' }, { kind: 'space' }] as const;
    const { shown, rest } = splitQuiet(all, 3, now);
    expect(shown.map(i => i.kind)).toEqual(['event', 'weekOrder', 'memory']);
    expect(rest.map(i => i.kind)).toEqual(['lesson', 'morning', 'space']);
  });
  it('butonul mare cere deja pozele mai vechi: niciun rând nu le mai cere', () => {
    const all = [{ kind: 'weekOrder' }, { kind: 'morning', asks: 'choose' }, { kind: 'return', asks: 'choose' }, { kind: 'space' }] as const;
    expect(splitQuiet(all, 3, now, heroAsksOlder('minute')).shown.map(i => i.kind)).toEqual(['weekOrder', 'space']);
    expect(heroAsksOlder('rest')).toBe(false);
  });
  it('săptămâna urcă duminica, anul după Crăciun', () => {
    const sunday = new Date(2026, 9, 4, 10).getTime(), wednesday = new Date(2026, 9, 7, 10).getTime();
    expect(quietWeight('week', sunday)).toBeGreaterThan(quietWeight('space', sunday));
    expect(quietWeight('week', wednesday)).toBeLessThan(quietWeight('space', wednesday));
    expect(quietWeight('year', now)).toBeGreaterThan(quietWeight('year', wednesday));
  });
});
