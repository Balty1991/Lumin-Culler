import { describe, expect, it } from 'vitest';
import { receivedGraphicText, type TextBlock } from './received';

/** Rândurile citite de OCR pe pozele de probă: [stânga, sus, lățime, înălțime] ca părți din cadru, apoi textul. */
const blocks = (rows: [number, number, number, number, string][]): TextBlock[] =>
  rows.map(([x, y, w, h, text]) => ({ text, box: { left: x * 960, top: y * 1280, width: w * 960, height: h * 1280 } }));
const seen = (rows: [number, number, number, number, string][], a: Partial<Parameters<typeof receivedGraphicText>[0]> = {}) =>
  receivedGraphicText({ faceCount: 0, ...a }, blocks(rows), 960, 1280);

const CARD: [number, number, number, number, string][] = [[.354, .409, .488, .089, 'aciuun'], [.248, .488, .629, .148, 'Ferucit!'], [.264, .71, .546, .038, 'Să aveți sărbători pline de bucurie,'], [.384, .747, .282, .034, 'sănătate și liniște']];
const MEME: [number, number, number, number, string][] = [[.083, .012, .84, .116, 'CÂND DESCHIZI'], [.191, .137, .626, .095, 'FRIGIDERUL'], [.175, .771, .668, .105, 'ȘI NU MAI E'], [.192, .884, .629, .098, 'NIMIC BUN']];

describe('imaginile primite', () => {
  it('felicitarea și meme-ul, și când pisica e luată drept față', () => {
    expect(seen(CARD)).toBe(true);
    expect(seen(MEME)).toBe(true);
    expect(seen(MEME, { faceCount: 1 })).toBe(true);
    // Un singur bloc cu mai multe rânduri, cum le dă ML Kit.
    expect(seen([[.1, .3, .8, .24, 'Crăciun\nFericit!']])).toBe(true);
  });
  it('o poză făcută cu un aparat sau cu cineva cunoscut nu pleacă deoparte, orice ar scrie în ea', () => {
    expect(seen(CARD, { cameraMake: 'Xiaomi' })).toBe(false);
    expect(seen(CARD, { iso: 200 })).toBe(false);
    expect(seen(MEME, { faceCount: 1, knownFaceCount: 1 })).toBe(false);
  });
  it('text adevărat în cadru: bannerul de la serbare, magazinul, mașina cu reclame', () => {
    expect(seen([[.2, .08, .6, .05, 'LA MULȚI ANI'], [.35, .14, .3, .03, 'Grupa mare']])).toBe(false);
    expect(seen([[.2, .1, .6, .09, 'LA MULȚI ANI'], [.35, .2, .3, .08, 'Mia']], { faceCount: 1 })).toBe(false);
    expect(seen([[.195, .085, .606, .078, 'AFTER HOUR'], [.205, .852, .542, .055, 'DEPOSITORY']])).toBe(false);
    expect(seen([[.065, .628, .925, .25, 'Kodak'], [.376, .879, .434, .102, 'Mobil1']], { faceCount: 2 })).toBe(false);
    expect(seen([[.09, 0, .428, .066, 'Exchange'], [.542, 0, .456, .072, 'Exchange'], [.3, .2, .4, .06, 'Policy']])).toBe(false);
  });
});
