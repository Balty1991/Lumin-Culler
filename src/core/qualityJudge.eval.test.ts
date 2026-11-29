import { describe, expect, it } from 'vitest';
import fixture from './qualityEval.fixture.json';
import { blurDefect, exposureDefect, clippingDefect, landscapeCurve, DEFECT_SHARPNESS, DEFECT_EXPOSURE_OFF, DEFECT_CLIPPING } from './qualityJudge';

/**
 * Evaluarea pe poze reale (docs/real-photo-samples, licențe libere) și pe variante
 * stricate controlat din ele — măsurate cu aceeași matematică ca partea nativă de
 * scripts/quality-eval/measure.py. Aici trec prin judecata REALĂ din aplicație și
 * se compară cu regula de dinainte (claritatea medie, expunerea medie).
 *
 * Fără oameni în cadru (pozele de aici sunt în mare peisaje, interioare, mâncare):
 * exact cazul în care fundalul topit și noaptea erau judecate greșit.
 */
interface Row {
  image: string;
  variant: string;
  sharpness: number;
  peakSharpness: number;
  motionRatio: number;
  brightLevel: number;
  exposure: number;
  highlightClipping: number;
  shadowClipping: number;
}
const rows = (fixture as { rows: Row[] }).rows;

/** Regula de dinainte, copiată ca să se poată măsura diferența. */
function oldBlur(r: Row): boolean {
  return landscapeCurve(r.sharpness) < DEFECT_SHARPNESS;
}
function oldExposureOrClipping(r: Row): boolean {
  return Math.abs(r.exposure - 50) > DEFECT_EXPOSURE_OFF || r.highlightClipping > DEFECT_CLIPPING || r.shadowClipping > DEFECT_CLIPPING;
}
const signals = (r: Row) => ({ ...r, faceCount: 0 });
const newBlur = (r: Row) => blurDefect(signals(r));
const newExposureOrClipping = (r: Row) => exposureDefect(r) !== null || clippingDefect(r) !== null;

function rate(variant: string, f: (r: Row) => boolean): number {
  const v = rows.filter(r => r.variant === variant);
  return v.filter(f).length / v.length;
}

describe('judecata calității pe poze reale', () => {
  it('are toate variantele, pe 20 de poze', () => {
    const variants = new Set(rows.map(r => r.variant));
    expect([...variants].sort()).toEqual(['black', 'blur', 'bokeh', 'dark', 'darkBlur', 'night', 'original', 'shake', 'shakeDiagonal', 'shakeSmall']);
    for (const v of variants) expect(rows.filter(r => r.variant === v)).toHaveLength(20);
  });

  it('tabelul (vechi → nou), ca să se vadă în log', () => {
    const table = [...new Set(rows.map(r => r.variant))].map(v => ({
      variant: v,
      blurOld: rate(v, oldBlur),
      blurNew: rate(v, newBlur),
      exposureOld: rate(v, oldExposureOrClipping),
      exposureNew: rate(v, newExposureOrClipping)
    }));
    console.table(table.map(t => Object.fromEntries(Object.entries(t).map(([k, x]) => [k, typeof x === 'number' ? `${Math.round(x * 100)}%` : x]))));
    expect(table.length).toBe(10);
  });

  it('întunericul nu mai e citit ca neclaritate', () => {
    expect(rate('dark', oldBlur)).toBeGreaterThanOrEqual(0.6);
    expect(rate('dark', newBlur)).toBeLessThanOrEqual(0.25);
    // ...dar o poză întunecată ȘI neclară rămâne neclară
    expect(rate('darkBlur', newBlur)).toBe(1);
  });

  it('subiectul clar pe fundal topit nu mai e „neclar”', () => {
    expect(rate('bokeh', newBlur)).toBeLessThan(rate('bokeh', oldBlur) - 0.3);
    // pozele originale nu devin mai „neclare” decât erau
    expect(rate('original', newBlur)).toBeLessThanOrEqual(rate('original', oldBlur));
  });

  it('mișcatele și neclarele sunt prinse (și mai bine decât înainte la mișcate)', () => {
    expect(rate('blur', newBlur)).toBe(1);
    for (const v of ['shake', 'shakeSmall', 'shakeDiagonal']) {
      expect(rate(v, newBlur)).toBeGreaterThanOrEqual(0.9);
      expect(rate(v, newBlur)).toBeGreaterThanOrEqual(rate(v, oldBlur));
    }
    expect(rate('black', newBlur)).toBe(1);
  });

  it('noaptea cu luminile aprinse nu mai e „prost expusă”; întunericul fără lumini, da', () => {
    expect(rate('night', oldExposureOrClipping)).toBe(1);
    expect(rate('night', newExposureOrClipping)).toBeLessThanOrEqual(0.25);
    expect(rate('dark', newExposureOrClipping)).toBe(1);
    expect(rate('black', newExposureOrClipping)).toBe(1);
  });
});
