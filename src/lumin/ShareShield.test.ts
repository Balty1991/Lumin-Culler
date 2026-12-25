import { describe, expect, it } from 'vitest';
import { coverOf, joinFaces, spotAt, type Face, faceAt, ringOf } from './ShareShield';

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

describe('ce față a atins degetul (4.0.1)', () => {
  // Măsurat pe filmare: poza de 311 × 415 px, copilul de jos-stânga și ovalul pus greșit sub bărbia lui.
  const W = 311, H = 415;
  const f = (x: number, y: number, w: number, h: number) => ({ box: [x, y, w, h] as [number, number, number, number], known: false });
  const faces = [f(.2, .3, .25, .2), f(.44, .37, .18, .17), f(.42, .67, .15, .13), f(.71, .62, .16, .13)];
  it('lângă fața copilului tot copilul e, nu un loc nou', () => {
    expect(faceAt(.55 * W, .82 * H, faces, W, H)).toBe(2);
  });
  it('între două fețe câștigă cea mai apropiată', () => {
    expect(faceAt(.40 * W, .42 * H, faces, W, H)).toBe(0);
    expect(faceAt(.47 * W, .45 * H, faces, W, H)).toBe(1);
  });
  it('o față mică are ținta de 48 px, iar departe de toate se pune un loc nou', () => {
    const tiny = [f(.5, .5, .02, .02)];
    expect(faceAt(.51 * W + 22, .51 * H, tiny, W, H)).toBe(0);
    expect(faceAt(.51 * W + 30, .51 * H, tiny, W, H)).toBe(-1);
    expect(faceAt(.1 * W, .95 * H, faces, W, H)).toBe(-1);
  });
  it('ovalele neascunse ale doi oameni alăturați nu se mai suprapun', () => {
    const [a, b] = [ringOf([.2, .3, .2, .2]), ringOf([.44, .37, .18, .17])];
    expect(a.left + a.width).toBeLessThanOrEqual(b.left);
  });
});
