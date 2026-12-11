import { describe, expect, it } from 'vitest';
import { DUPLICATE_MAX_DISTANCE, hashDistance, safeToDropForDuplicate } from './trustGuard';
import { seriesVerdict } from './seriesVerdict';

describe('plasa de siguranță a seriilor', () => {
  const h = '0000000000000000';
  it('o dublură adevărată, cu aceiași oameni, poate fi scoasă', () => {
    expect(safeToDropForDuplicate({ id: 'a', hash: h, faceCount: 1 }, { id: 'b', hash: '0000000000000003', faceCount: 1 })).toBe(true);
  });
  it('nu pierzi pe nimeni din cadru: are mai mulți oameni decât cea păstrată → nu se scoate', () => {
    expect(safeToDropForDuplicate({ id: 'a', hash: h, faceCount: 3 }, { id: 'b', hash: h, faceCount: 2 })).toBe(false);
  });
  it('o persoană numită care lipsește din cea păstrată → nu se scoate', () => {
    expect(safeToDropForDuplicate({ id: 'a', hash: h, faceCount: 1, persons: ['Bunica'] }, { id: 'b', hash: h, faceCount: 1, persons: ['Ana'] })).toBe(false);
  });
  it('„același moment”, dar altă poză (amprentă departe) → nu se scoate', () => {
    expect(hashDistance(h, 'ffffff0000000000')).toBeGreaterThan(DUPLICATE_MAX_DISTANCE);
    expect(safeToDropForDuplicate({ id: 'a', hash: h }, { id: 'b', hash: 'ffffff0000000000' })).toBe(false);
  });
  it('în serie, cadrul care nu e o dublură sigură ajunge „de decis”, nu la Nu păstrez', () => {
    const out = seriesVerdict([
      { id: 'best', score: 80, status: 'selected', hash: h, faceCount: 2 },
      { id: 'dup', score: 60, status: 'selected', hash: '0000000000000001', faceCount: 2 },
      { id: 'more', score: 55, status: 'selected', hash: h, faceCount: 3 }
    ], { reject: 35 });
    expect(out?.changes.get('dup')).toBe('rejected');
    expect(out?.changes.get('more')).toBe('review');
  });
});

import { defectConfirmed } from './importPipeline';
describe('al doilea judecător (CLIP) înainte de respingere', () => {
  const miscata = { faceCount: 0, sharpness: 5, exposure: 50, highlightClipping: 0, shadowClipping: 0, subjectInFocus: undefined, allEyesOpen: true, groupEyesOpenRatio: undefined } as never;
  it('fără vector CLIP (poze vechi), cusurul rămâne cusur', () => {
    expect(defectConfirmed(miscata)).toBe(true);
  });
  it('dacă CLIP nu vede poza mișcată, nu e scoasă singură', () => {
    expect(defectConfirmed({ ...(miscata as object), clipEmbedding: new Array(512).fill(0) } as never)).toBe(false);
  });
});

import { decidePhotoStatus } from './importPipeline';
describe('respingerea singură a unei poze fără față găsită', () => {
  const base = {
    faceCount: 0, knownFaceCount: 0, textCoverage: 0, subjectInFocus: undefined, sharpness: 5, exposure: 50,
    highlightClipping: 0, shadowClipping: 0, allEyesOpen: true, groupEyesOpenRatio: undefined
  };
  it('fără subiect recunoscut și scor mic: „Nu păstrez” (comportamentul vechi)', () => {
    expect(decidePhotoStatus(5, { ...base, sceneTags: [] } as never)).toBe('rejected');
  });
  it('etichetată „copil” sau „persoană”, chiar fără vector CLIP: niciodată „Nu păstrez” singură', () => {
    for (const tag of ['child', 'Person', 'baby'])
      expect(decidePhotoStatus(5, { ...base, sceneTags: [tag] } as never)).not.toBe('rejected');
  });
  it('fără amprentă și fără CLIP nu respinge pe motiv de dublură (audit P1-3)', () => {
    expect(safeToDropForDuplicate({ id: 'a', faceCount: 0 }, { id: 'b', faceCount: 0 })).toBe(false);
  });
});
