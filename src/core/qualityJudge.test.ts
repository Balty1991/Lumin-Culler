import { describe, expect, it } from 'vitest';
import { blurDefect, cameraShake, clippingDefect, darkGain, exposureDefect, judgedSharpness, landscapeCurve, lowKeyWithLights } from './qualityJudge';
import { landscapeSharpness } from './learning/ContextEngine';
import { hasNamedDefect } from './importPipeline';

const base = { faceCount: 0, sharpness: 50, exposure: 50 };

describe('qualityJudge', () => {
  it('fără câmpurile noi și la expunere normală judecă exact ca înainte', () => {
    for (const s of [5, 20, 30, 45, 70, 100]) {
      expect(judgedSharpness({ ...base, sharpness: s })).toBeCloseTo(landscapeSharpness(s) * 100, 6);
      expect(judgedSharpness({ ...base, faceCount: 1, sharpness: s })).toBe(s);
    }
    expect(landscapeCurve(30)).toBeCloseTo(landscapeSharpness(30) * 100, 6);
  });

  it('întunericul nu e neclaritate: claritatea se raportează la lumină, plafonat', () => {
    expect(darkGain(50)).toBe(1);
    expect(darkGain(20)).toBe(2);
    expect(darkGain(5)).toBe(2.5);
    // un portret la lumina lumânării: măsurat 30, dar luminozitatea e 20
    expect(blurDefect({ faceCount: 1, sharpness: 30, exposure: 20 })).toBe(false);
    expect(blurDefect({ faceCount: 1, sharpness: 30, exposure: 50 })).toBe(true);
    // ...iar o poză întunecată ȘI neclară rămâne neclară
    expect(blurDefect({ faceCount: 1, sharpness: 8, exposure: 15 })).toBe(true);
  });

  it('subiectul clar pe fundal topit (fără oameni) nu e neclar; poza neclară peste tot, da', () => {
    expect(blurDefect({ ...base, sharpness: 18 })).toBe(true); // regula veche: 18 → neclar
    expect(blurDefect({ ...base, sharpness: 18, peakSharpness: 60, motionRatio: 0.4 })).toBe(false);
    expect(blurDefect({ ...base, sharpness: 5, peakSharpness: 9, motionRatio: 0.4 })).toBe(true);
  });

  it('aparatul tremurat: muchiile paralele cu mișcarea nu salvează poza', () => {
    const shaken = { ...base, sharpness: 40, peakSharpness: 80, motionRatio: 0.08 };
    expect(cameraShake(shaken)).toBe(true);
    expect(blurDefect(shaken)).toBe(true);
    // o textură clară pe o singură direcție (jaluzele) nu e mișcare
    expect(cameraShake({ ...shaken, sharpness: 85 })).toBe(false);
    // fața clară față de fundal: aparatul a stat
    expect(cameraShake({ ...shaken, faceCount: 1, subjectInFocus: true })).toBe(false);
    // fără măsurătoare: nu se presupune nimic
    expect(cameraShake({ ...base, sharpness: 40 })).toBe(false);
  });

  it('noaptea cu luminile aprinse nu e subexpusă; întunericul fără lumini și cadrul negru, da', () => {
    const night = { exposure: 14, brightLevel: 100, highlightClipping: 0.01, shadowClipping: 0.2 };
    expect(lowKeyWithLights(night)).toBe(true);
    expect(exposureDefect(night)).toBeNull();
    expect(clippingDefect(night)).toBeNull(); // cerul negru nu e „umbre înfundate”
    expect(exposureDefect({ exposure: 14, brightLevel: 30, highlightClipping: 0 })).toBe('dark');
    expect(exposureDefect({ exposure: 2, brightLevel: 70, highlightClipping: 0.01 })).toBe('dark');
    // fără brightLevel (analiză veche), luminile arse încă se văd
    expect(exposureDefect({ exposure: 20, highlightClipping: 0.004 })).toBeNull();
    expect(exposureDefect({ exposure: 20 })).toBe('dark');
  });

  it('luminoasă fără să fie arsă (zăpadă, plajă) nu e un defect; arsă, da', () => {
    expect(exposureDefect({ exposure: 72, highlightClipping: 0.01 })).toBeNull();
    expect(exposureDefect({ exposure: 72, highlightClipping: 0.05 })).toBe('bright');
    expect(exposureDefect({ exposure: 85, highlightClipping: 0 })).toBe('bright');
    expect(exposureDefect({ exposure: 72 })).toBe('bright'); // nemăsurat: ca înainte
  });

  it('hasNamedDefect folosește judecata: noaptea clară nu mai are „defect”, poza mișcată da', () => {
    const portrait = { faceCount: 1, allEyesOpen: true, groupEyesOpenRatio: 1 };
    expect(hasNamedDefect({ ...portrait, sharpness: 32, exposure: 18, brightLevel: 95, highlightClipping: 0.01, shadowClipping: 0.15 })).toBe(false);
    expect(hasNamedDefect({ ...portrait, sharpness: 32, exposure: 18, brightLevel: 30, highlightClipping: 0, shadowClipping: 0 })).toBe(true);
    expect(hasNamedDefect({ faceCount: 0, allEyesOpen: true, sharpness: 40, exposure: 50, peakSharpness: 80, motionRatio: 0.05 })).toBe(true);
  });
});
