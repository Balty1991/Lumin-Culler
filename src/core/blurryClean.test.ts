import { describe, expect, it } from 'vitest';
import { BLURRY_CLEAN_THRESHOLD, findBlurryCleanups, isSeverelyBlurred, type BlurryCleanInput } from './blurryClean';
import { blurDefect, judgedSharpness } from './qualityJudge';

/**
 * Poze fără oameni, la expunere normală (câștig de întuneric 1): claritatea
 * judecată e landscapeCurve(sharpness) = (s/100)^0,6 × 100.
 *   s=2  → ~9,6    (ratată clar, sub pragul de propunere 25)
 *   s=5  → ~16,6   (sub prag)
 *   s=15 → ~32,0   (defect după linia aplicației, 45 — dar în zona discutabilă:
 *                   unealta NU are voie s-o propună)
 *   s=60 → ~73,6   (clară)
 */
function photo(over: Partial<BlurryCleanInput> & { id: string }): BlurryCleanInput {
  return {
    status: 'pending',
    groupId: 'g1',
    personNames: [],
    faceCount: 0,
    sharpness: 60,
    exposure: 60,
    mediaUri: `content://media/${over.id}`,
    sizeBytes: 1_000_000,
    ...over,
  };
}
const ids = (list: readonly BlurryCleanInput[]) => findBlurryCleanups(list).map(p => p.id);

describe('pragul conservator', () => {
  it('pragul de propunere e mult sub linia de defect a aplicației (45)', () => {
    expect(BLURRY_CLEAN_THRESHOLD).toBeLessThan(45);
    expect(isSeverelyBlurred(BLURRY_CLEAN_THRESHOLD)).toBe(false);
    expect(isSeverelyBlurred(BLURRY_CLEAN_THRESHOLD - 0.1)).toBe(true);
  });

  it('o poză clară NU e propusă; una ratată clar, cu frați mai clari în serie, ESTE', () => {
    const list = [photo({ id: 'a', sharpness: 60 }), photo({ id: 'b', sharpness: 60 }), photo({ id: 'c', sharpness: 2 })];
    expect(ids(list)).toEqual(['c']);
  });

  it('zona discutabilă (defect după judgedSharpness, dar peste 25) NU e propusă', () => {
    const grey = photo({ id: 'grey', sharpness: 15 });
    // Poza CHIAR e „neclară" după judecata aplicației — testul pică dacă
    // selecția folosește blurDefect/45 în loc de pragul conservator.
    expect(blurDefect(grey)).toBe(true);
    expect(judgedSharpness(grey)).toBeGreaterThan(BLURRY_CLEAN_THRESHOLD);
    const list = [grey, photo({ id: 'a', sharpness: 60 }), photo({ id: 'b', sharpness: 60 })];
    expect(ids(list)).toEqual([]);
  });
});

describe('niciodată singura poză a momentului', () => {
  it('singura din serie (groupId unic) NU e propusă, oricât de neclară', () => {
    const list = [photo({ id: 'solo', groupId: 'singura', sharpness: 2 }), photo({ id: 'a', groupId: 'g2' }), photo({ id: 'b', groupId: 'g2' })];
    expect(ids(list)).toEqual([]);
  });

  it('fără serie deloc (fără groupId) NU e propusă', () => {
    const list = [photo({ id: 'lone', groupId: undefined, sharpness: 2 }), photo({ id: 'a' }), photo({ id: 'b' })];
    expect(ids(list)).toEqual([]);
  });

  it('dacă toată seria e sub prag, cadrul cel mai clar e cruțat', () => {
    const list = [photo({ id: 'w1', sharpness: 2 }), photo({ id: 'w2', sharpness: 3 }), photo({ id: 'w3', sharpness: 5 })];
    expect(ids(list)).toEqual(['w1', 'w2']);
  });

  it('un frate păstrat de om reprezintă momentul: restul poate fi propus', () => {
    const list = [photo({ id: 'kept', status: 'selected', sharpness: 60 }), photo({ id: 'bad', sharpness: 2 }), photo({ id: 'mid', sharpness: 3 })];
    expect(ids(list)).toEqual(['bad', 'mid']);
  });
});

describe('protecții: oameni, decizii, semnale ale omului', () => {
  const inGroup = (bad: BlurryCleanInput) => [photo({ id: 'a' }), photo({ id: 'b' }), bad];

  it('decisă de om (păstrată) NU e propusă', () => {
    expect(ids(inGroup(photo({ id: 'x', status: 'selected', sharpness: 2 })))).toEqual([]);
  });
  it('decisă de om (respinsă) NU e repro­pusă aici', () => {
    expect(ids(inGroup(photo({ id: 'x', status: 'rejected', sharpness: 2 })))).toEqual([]);
  });
  it('cu față detectată NU e propusă', () => {
    expect(ids(inGroup(photo({ id: 'x', faceCount: 1, sharpness: 2 })))).toEqual([]);
  });
  it('cu persoană numită NU e propusă', () => {
    expect(ids(inGroup(photo({ id: 'x', personNames: ['Ami'], sharpness: 2 })))).toEqual([]);
  });
  it('cu animal numit NU e propusă', () => {
    expect(ids(inGroup(photo({ id: 'x', petNames: ['Rex'], sharpness: 2 })))).toEqual([]);
  });
  it('cu subiectul confirmat clar (fundal topit intenționat) NU e propusă', () => {
    expect(ids(inGroup(photo({ id: 'x', subjectInFocus: true, sharpness: 2 })))).toEqual([]);
  });
  it('cu stele de la om NU e propusă', () => {
    expect(ids(inGroup(photo({ id: 'x', rating: 4, sharpness: 2 })))).toEqual([]);
  });
  it('captură de ecran NU e propusă (are unealta ei)', () => {
    expect(ids(inGroup(photo({ id: 'x', aside: 'screenshot', sharpness: 2 })))).toEqual([]);
  });
  it('fără mediaUri NU e propusă (nu poate fi ștearsă din telefon)', () => {
    expect(ids(inGroup(photo({ id: 'x', mediaUri: undefined, sharpness: 2 })))).toEqual([]);
  });
});

describe('om în cadru fără față găsită (Muse val 6, W3-1)', () => {
  it('copilul din spate, etichetat „child”, nu e propus la ștergere; controlul fără om, da', () => {
    const list = [
      photo({ id: 'om', groupId: 'g', sharpness: 5, sceneTags: ['child'] } as never),
      photo({ id: 'frate', groupId: 'g', sharpness: 90 }),
      photo({ id: 'zid', groupId: 'h', sharpness: 5 }),
      photo({ id: 'zid2', groupId: 'h', sharpness: 90 }),
    ];
    const r = ids(list);
    expect(r).not.toContain('om');
    expect(r).toContain('zid');
  });
});
