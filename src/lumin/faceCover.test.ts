import { describe, expect, it } from 'vitest';
import { faceCrop, faceFrame, faceLoss, seatByFaces, type FaceBox } from './faceCover';

/** Fața e întreagă în decupaj? */
const holds = (c: { sx: number; sy: number; sw: number; sh: number }, W: number, H: number, f: FaceBox) =>
  f[0] * W >= c.sx - 1 && (f[0] + f[2]) * W <= c.sx + c.sw + 1 && f[1] * H >= c.sy - 1 && (f[1] + f[3]) * H <= c.sy + c.sh + 1;

describe('decupajul după fețe', () => {
  it('ține capul de sus al unei poze în picioare pusă într-un loc lat', () => {
    const f: FaceBox = [0.4, 0.05, 0.2, 0.15];
    const c = faceCrop(1000, 1500, 1600, 900, [f]);
    expect(holds(c, 1000, 1500, f)).toBe(true);
    // Din centru, fața ar fi pierdută: asta e greșeala reparată.
    expect((1500 - c.sh) / 2).toBeGreaterThan((f[1] + f[3]) * 1500);
  });
  it('ține fetița de la marginea selfie-ului când toți încap', () => {
    const list: FaceBox[] = [[0.02, 0.4, 0.14, 0.18], [0.35, 0.3, 0.16, 0.2]];
    const c = faceCrop(1600, 1000, 900, 1000, list);
    for (const f of list) expect(holds(c, 1600, 1000, f)).toBe(true);
  });
  it('când nu încap toți, nu taie pe nimeni în două dacă poate ține pe cineva întreg', () => {
    const list: FaceBox[] = [[0.05, 0.3, 0.2, 0.3], [0.75, 0.3, 0.2, 0.3]];
    const c = faceCrop(1600, 1000, 500, 1000, list);
    expect(list.filter(f => holds(c, 1600, 1000, f))).toHaveLength(1);
  });
  it('un trecător mic din fundal nu trage decupajul după el', () => {
    const child: FaceBox = [0.6, 0.3, 0.25, 0.35];
    const c = faceCrop(1600, 1000, 700, 1000, [child, [0.02, 0.4, 0.02, 0.03]]);
    expect(holds(c, 1600, 1000, child)).toBe(true);
    expect(c.sx).toBeGreaterThan(400);
  });
  it('fără fețe: treimea de sus pe verticală, centrul pe orizontală', () => {
    expect(faceCrop(1000, 1600, 1000, 1000)).toEqual({ sx: 0, sy: 200, sw: 1000, sh: 1000 });
    expect(faceCrop(1600, 1000, 1000, 1000)).toEqual({ sx: 300, sy: 0, sw: 1000, sh: 1000 });
  });
  it('lasă fețele deasupra textului de jos', () => {
    const f: FaceBox = [0.4, 0.55, 0.2, 0.12];
    const c = faceCrop(1000, 2000, 1000, 1250, [f], { bottom: 0.35 });
    expect((f[1] + f[3]) * 2000).toBeLessThanOrEqual(c.sy + c.sh * 0.65);
  });
  it('rămâne mereu în poză, orice cutii ar primi', () => {
    for (const faces of [[[0, 0, 1, 1]], [[0.9, 0.9, 0.3, 0.3]], [[0, 0, 0, 0]], [[-0.1, -0.1, 0.3, 0.3], [0.8, 0.8, 0.2, 0.2]]] as FaceBox[][]) {
      for (const [w, h] of [[100, 900], [900, 100], [500, 500]]) {
        const c = faceCrop(1200, 800, w, h, faces);
        expect(c.sx).toBeGreaterThanOrEqual(0); expect(c.sy).toBeGreaterThanOrEqual(0);
        expect(c.sx + c.sw).toBeLessThanOrEqual(1200.01); expect(c.sy + c.sh).toBeLessThanOrEqual(800.01);
        expect(c.sw / c.sh).toBeCloseTo(w / h, 3);
      }
    }
  });
});

describe('când oamenii nu încap', () => {
  const four: FaceBox[] = [[0.16, 0.1, 0.25, 0.2], [0.5, 0.15, 0.25, 0.2], [0.3, 0.55, 0.2, 0.17], [0.5, 0.6, 0.2, 0.16]];
  it('îngustează poza în loc să taie capul părinților', () => {
    const c = faceFrame(900, 1200, 800, 300, four);
    expect(c.dw).toBeLessThan(1); expect(c.dh).toBe(1);
    for (const f of four) expect(holds(c, 900, 1200, f)).toBe(true);
    // Fără deformare: aceeași scară pe ambele laturi.
    expect(c.dw * 800 / c.sw).toBeCloseTo(300 / c.sh, 3);
  });
  it('la fel pentru o poză lată într-un ecran vertical', () => {
    const wide: FaceBox[] = [[0.05, 0.3, 0.12, 0.25], [0.8, 0.3, 0.12, 0.25]];
    const c = faceFrame(1600, 900, 1080, 1920, wide);
    expect(c.dh).toBeLessThan(1);
    for (const f of wide) expect(holds(c, 1600, 900, f)).toBe(true);
    expect(1080 / c.sw).toBeCloseTo(c.dh * 1920 / c.sh, 3);
  });
  it('umple locul când încap toți', () => {
    expect(faceFrame(900, 1200, 900, 1100, four)).toMatchObject({ dw: 1, dh: 1, dx: 0, dy: 0 });
  });
});

describe('locul fiecărei poze', () => {
  const family = { w: 1600, h: 1000, faces: [[0.05, 0.3, 0.15, 0.24], [0.4, 0.3, 0.15, 0.24], [0.8, 0.3, 0.15, 0.24]] as FaceBox[] };
  const cup = { w: 1600, h: 1000, faces: [] as FaceBox[] };
  it('mută selfie-ul lat din dala îngustă în cea lată', () => {
    expect(faceLoss(1600, 1000, 300, 900, family.faces)).toBeGreaterThan(0.5);
    expect(seatByFaces([family, cup], [{ w: 300, h: 900 }, { w: 1000, h: 625 }])).toEqual([1, 0]);
  });
  it('nu schimbă ordinea când nu se pierde nimeni', () => {
    expect(seatByFaces([cup, family, cup], [{ w: 300, h: 900 }, { w: 1000, h: 625 }, { w: 500, h: 500 }])).toEqual([0, 1, 2]);
  });
});
