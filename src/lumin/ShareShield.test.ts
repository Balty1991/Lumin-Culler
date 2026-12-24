import { describe, expect, it } from 'vitest';
import { coverOf, joinFaces, spotAt, type Face } from './ShareShield';

const saved: Face[] = [{ box: [0.2, 0.2, 0.2, 0.2], known: true }];

describe('„Trimite protejat”', () => {
  it('adaugă fețele nevăzute la analiză și nu dublează una deja știută', () => {
    const out = joinFaces(saved, [[0.21, 0.22, 0.18, 0.18], [0.6, 0.5, 0.1, 0.1]]);
    expect(out).toHaveLength(2);
    expect(out[0].known).toBe(true);
    expect(out[1]).toEqual({ box: [0.6, 0.5, 0.1, 0.1], known: false });
  });
  it('ovalul acoperă mai mult decât fața și are același centru', () => {
    const o = coverOf([0.4, 0.4, 0.2, 0.2]);
    expect(o.left + o.width / 2).toBeCloseTo(0.5);
    expect(o.top + o.height / 2).toBeCloseTo(0.5);
    expect(o.width).toBeGreaterThan(0.2);
  });
  it('locul atins stă sub deget, cât o față din poză', () => {
    const f = spotAt(0.7, 0.3, saved, 0.75);
    expect(f.manual).toBe(true);
    expect(f.box[2]).toBeCloseTo(0.2);
    expect(f.box[0] + f.box[2] / 2).toBeCloseTo(0.7);
    expect(f.box[1] + f.box[3] / 2).toBeCloseTo(0.3);
  });
});
