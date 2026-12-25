import { describe, expect, it } from 'vitest';
import { childLevel, CHILD_FACE, groupFaces, likeness, weakFace, type GroupFace } from './faceSpace';

/**
 * Amprente făcute aici, fără fețele nimănui: fiecare om e o direcție proprie; copiii mici au în plus
 * o parte comună mare (axa copiilor) — exact ce făcea SFace să-i vadă pe toți la fel.
 */
const N = 128;
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
const dir = (): number[] => { const v = Array.from({ length: N }, rnd); const n = Math.hypot(...v); return v.map(x => x / n); };
const mix = (...parts: [readonly number[], number][]): number[] => Array.from({ length: N }, (_, i) => parts.reduce((s, [v, k]) => s + v[i] * k, 0));
/** Axa copiilor, citită din modul: cea mai „de copil” amprentă dintre versori. */
const axis = Array.from({ length: N }, (_, i) => childLevel(Array.from({ length: N }, (_, j) => (i === j ? 1 : 0))));
const raw = (a: readonly number[], b: readonly number[]) => a.reduce((s, x, i) => s + x * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b));
const face = (id: string, embedding: number[], x: Partial<GroupFace> = {}): GroupFace & { id: string } => ({ id, photoId: id, embedding, box: [0, 0, .2, .2], ...x });
const ids = (g: { id: string }[][]) => g.map(l => l.map(f => f.id.replace(/\d+$/, '')).sort().filter((x, i, a) => a.indexOf(x) === i).join('+'));

const ada = dir(), mia = dir(), luca = dir();
const child = (who: readonly number[], wobble = .35) => mix([who, 1], [axis, 1.1], [dir(), wobble]);

describe('copiii diferiți nu mai sunt „același om”', () => {
  it('amprenta brută îi confundă, asemănarea fără partea comună nu', () => {
    const a = child(ada), b = child(mia);
    expect(raw(a, b)).toBeGreaterThan(.42);
    expect(likeness(a, b)).toBeLessThan(.3);
    expect(likeness(child(ada), child(ada))).toBeGreaterThan(.7);
  });
  it('trei copii în 24 de poze: trei grupuri curate', () => {
    const all = [0, 1, 2, 3, 4, 5, 6, 7].flatMap(i => [face(`ada${i}`, child(ada)), face(`mia${i}`, child(mia)), face(`luca${i}`, child(luca))]);
    expect(ids(groupFaces(all, .44)).sort()).toEqual(['ada', 'luca', 'mia']);
  });
  it('copilul mic se recunoaște ca atare, adultul nu', () => {
    expect(childLevel(child(ada))).toBeGreaterThan(CHILD_FACE);
    expect(childLevel(dir())).toBeLessThan(CHILD_FACE);
  });
});

describe('gruparea', () => {
  it('A≈B≈C nu leagă A de C', () => {
    const u = [1, 0, 0], v = [Math.cos(1), Math.sin(1), 0], w = [Math.cos(2), Math.sin(2), 0];
    const g = groupFaces([face('a', u), face('b', v), face('c', w)], .44);
    expect(Math.max(...g.map(x => x.length))).toBe(2);
  });
  it('două fețe din aceeași poză nu sunt același om', () => {
    const g = groupFaces([face('a', [1, 0], { photoId: 'p' }), face('b', [1, .01], { photoId: 'p' })], .44);
    expect(g).toHaveLength(2);
  });
  it('o pereche singură cere puțin mai mult decât un grup', () => {
    const at = (c: number, k: number) => [c, k * Math.sqrt(1 - c * c)];
    expect(groupFaces([face('a', [1, 0]), face('b', at(.44, 1))], .42)).toHaveLength(2);
    expect(groupFaces([face('a', [1, 0]), face('b', at(.48, 1))], .42)).toHaveLength(1);
  });
  it('fețele slabe nu încep un grup, dar intră într-unul gata făcut', () => {
    const slaba = { quality: { px: 30, turn: .1, sharp: 300 } };
    expect(groupFaces([face('a', [1, 0], slaba), face('b', [1, 0], slaba)], .44)).toHaveLength(2);
    expect(groupFaces([face('a', [1, 0]), face('b', [1, .1]), face('c', [1, .2], slaba)], .44)[0]).toHaveLength(3);
  });
  it('ce înseamnă o față slabă', () => {
    const q = (px: number, turn: number, sharp: number) => weakFace({ embedding: [1], quality: { px, turn, sharp } });
    // 48 px și poza puțin mișcată se recunosc la fel de bine (măsurat); abia sub atât amprenta cade.
    expect([q(200, .1, 300), q(48, .1, 300), q(200, .1, 20), q(36, .1, 300), q(200, .6, 300), q(200, .1, 8)]).toEqual([false, false, false, true, true, true]);
    expect(weakFace({ embedding: [1], quality: { px: 200, turn: 0, sharp: 300, norm: 7.4 } })).toBe(true);
    expect(weakFace({ embedding: [1], blinking: true })).toBe(true);
    expect(weakFace({ embedding: [1], box: [0, 0, .03, .04] })).toBe(true);
  });
  it('ordinea pozelor nu schimbă grupurile', () => {
    const all = Array.from({ length: 6 }, (_, i) => [face(`ada${i}`, child(ada)), face(`mia${i}`, child(mia))]).flat();
    const key = (l: typeof all) => groupFaces(l, .44).map(g => g.map(f => f.id).sort().join()).sort();
    expect(key([...all].reverse())).toEqual(key(all));
  });
});
