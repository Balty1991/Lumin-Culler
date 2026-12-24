import { describe, expect, it } from 'vitest';
import { explainWhy, type WhySignals } from './whyText';
import { reasonsFor } from './reasons';
import { trashKind } from './trashBreakdown';
import { ro } from '../i18n/ro';
import { en } from '../i18n/en';

/** Valul 19, partea B: vocabularul unui fotograf (V1–V14) și frazele standard scoase (Z1–Z6). */
const tr = (k: string, v: Record<string, string | number> = {}) =>
  String((ro as Record<string, string>)[k] ?? `!${k}!`).replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ''));
const base: WhySignals = {
  status: 'selected', aiDecided: true, aiScore: 80, personNames: [],
  sharpness: 75, exposure: 50, faceCount: 1, allEyesOpen: true, bestSmile: 0.2
};
const none = { loved: [] };
const keys = (p: Parameters<typeof reasonsFor>[0]) => reasonsFor(p).map(r => r.key);

describe('val 19 B — vocabularul', () => {
  it('V1: bebelușul care doarme nu are „ochi închiși”', () => {
    // 4.0: „doarme” cere dovadă; „bebeluș cu ochii închiși” nu ajunge (core/evidence.test.ts).
    const k = keys({ ...base, allEyesOpen: false, sceneTags: ['baby', 'Bed'] });
    expect(k).toContain('lx.reason.sleeping');
    expect(k).not.toContain('lx.reason.eyesClosed');
    expect(explainWhy({ ...base, allEyesOpen: false, sceneTags: ['baby', 'Bed'] }, none, tr).sentence).toContain('doarme');
  });

  it('V2: râsul cu ochii strânși, la un singur om', () => {
    expect(keys({ ...base, allEyesOpen: false, bestSmile: 0.9 })).toContain('lx.reason.laughEyes');
    expect(keys({ ...base, faceCount: 3, allEyesOpen: false, bestSmile: 0.9 })).not.toContain('lx.reason.laughEyes');
  });

  it('V3: la grupul aproape reușit, „unul singur clipește”; sub 0,7 rămâne „ochi închiși”', () => {
    expect(keys({ ...base, faceCount: 4, allEyesOpen: false, groupEyesOpenRatio: 0.75 })).toContain('lx.reason.eyesMinor');
    expect(keys({ ...base, faceCount: 4, allEyesOpen: false, groupEyesOpenRatio: 0.5 })).toContain('lx.reason.eyesClosed');
    expect(trashKind({ ...base, id: 'x', faceCount: 4, allEyesOpen: false, groupEyesOpenRatio: 0.75 })).toBe('eyesClosed');
  });

  it('V4: un singur om: „are ochii închiși”, nu „cineva”', () => {
    const r = explainWhy({ ...base, status: 'rejected', aiScore: 20, allEyesOpen: false }, none, tr);
    expect(r.sentence).toContain('are ochii închiși');
    expect(r.sentence).not.toContain('cineva');
  });

  it('V5: orizontul strâmb măsurat se spune și la o poză păstrată cu laude', () => {
    const r = explainWhy({ ...base, bestSmile: 0.8, horizonTiltDeg: 5 }, none, tr);
    expect(r.sentence).toMatch(/deși orizontul e strâmb\.$/);
    expect(explainWhy({ ...base, bestSmile: 0.8, horizonTiltDeg: 1 }, none, tr).sentence).not.toContain('orizont');
  });

  it('V6: lumina o idee slabă, doar în banda 28–40 cu oameni', () => {
    expect(explainWhy({ ...base, bestSmile: 0.8, exposure: 35 }, none, tr).sentence).toContain('deși lumina e o idee slabă');
    expect(explainWhy({ ...base, bestSmile: 0.8, exposure: 45 }, none, tr).sentence).not.toContain('idee slabă');
  });

  it('V7: prea mișcată — nu se mai laudă zâmbetul sau ochii', () => {
    const k = keys({ ...base, sharpness: 10, bestSmile: 0.9 });
    expect(k).toContain('lx.reason.blurSevere');
    expect(k).not.toContain('lx.reason.smile');
    expect(k).not.toContain('lx.reason.eyesOpen');
    expect(trashKind({ ...base, id: 'x', sharpness: 10 })).toBe('blurry');
  });

  it('V8: cadrul aproape negru: „nu se distinge nimic”', () => {
    const k = keys({ ...base, faceCount: 0, exposure: 10, brightLevel: 8 });
    expect(k).toContain('lx.reason.noVisible');
    expect(k).not.toContain('lx.reason.dark');
  });

  it('V9: noaptea reușită are un motiv al ei', () => {
    const r = explainWhy({ ...base, faceCount: 0, exposure: 20, brightLevel: 85, sharpness: 60 }, none, tr);
    expect(r.sentence).toContain('luminile ies bine în întuneric');
  });

  it('V10: liniile din cadru se pot spune', () => {
    const r = explainWhy({ ...base, faceCount: 0, sharpness: 50, exposure: 70, leadingLinesDetected: true, aiFactors: [{ feature: 'leadingLines', contribution: 0.26 }] }, none, tr);
    expect(r.sentence).toContain('liniile din cadru îi dau adâncime');
  });

  it('V11: cascada cu apa mișcată nu e „mișcată” și nici „fără subiect”', () => {
    const r = explainWhy({ ...base, faceCount: 0, sharpness: 25, sceneTags: ['waterfall'] }, none, tr);
    expect(r.sentence).toContain('apa curge mișcată');
    expect(r.sentence).not.toContain(`deși ${tr('lx.reason.blurry.why')}`);
    expect(r.sentence).not.toContain(tr('lx.reason.sharp.why'));
    expect(r.chips.map(c => c.label)).not.toContain(tr('lx.reason.blurry'));
  });

  it('V13–V14: bonul și actul lizibil', () => {
    expect(explainWhy({ ...base, aside: 'document', sceneTags: ['receipt'] }, none, tr).sentence).toContain('e un bon');
    expect(explainWhy({ ...base, aside: 'document', sharpness: 70, textCoverage: 0.5 }, none, tr).sentence).toContain('se citește bine');
    expect(explainWhy({ ...base, aside: 'document', sharpness: 40, textCoverage: 0.5 }, none, tr).sentence).not.toContain('se citește');
  });
});

describe('val 19 B — zgomotul', () => {
  it('Z1: „un moment frumos” vine după ce se vede concret', () => {
    const r = explainWhy({ ...base, faceCount: 2, bestSmile: 0.9, sceneTags: ['christmas tree'] }, none, tr);
    const i = r.sentence.indexOf('moment frumos');
    expect(i === -1 || i > r.sentence.indexOf('zâmb')).toBe(true);
  });

  it('Z2: „lumina e echilibrată” nu e niciodată unicul motiv bun', () => {
    const r = explainWhy({ ...base, faceCount: 0, sharpness: 50, aiScore: 60, status: 'pending' }, none, tr);
    expect(r.sentence).not.toBe('Cred că ai păstra-o: lumina e echilibrată, fără zone arse.');
  });

  it('Z3: „oamenii sunt mici în cadru” nu e motiv de păstrare', () => {
    const r = explainWhy({ ...base, faceCount: 0, contentNotes: ['peopleFar'] }, none, tr);
    expect(r.sentence).not.toContain(tr('lx.note.peopleFar'));
  });

  it('Z4: fără nimic bun, nu „arată bine, deși e prea întunecată”', () => {
    const r = explainWhy({ ...base, faceCount: 0, exposure: 10, sharpness: 50 }, none, tr);
    expect(r.sentence).not.toContain(tr('lx.why.fallbackKeep'));
  });

  it('Z5: rezerva cu oameni nu mai pretinde o comparație de scor', () => {
    expect(ro['lx.why.peopleFallbackDrop']).not.toContain('scor');
    expect(en['lx.why.peopleFallbackDrop']).not.toContain('score');
  });

  it('Z6: „chipul de aproape” tace la un grup', () => {
    const r = explainWhy({ ...base, faceCount: 4, contentNotes: ['closeUp'] }, none, tr);
    expect(r.sentence).not.toContain(tr('lx.note.closeUp'));
  });

  it('toate cheile noi există în română și engleză', () => {
    const noi = ['lx.reason.sleeping', 'lx.reason.laughEyes', 'lx.reason.eyesMinor', 'lx.reason.blurSevere', 'lx.reason.noVisible']
      .flatMap(k => [k, `${k}.why`])
      .concat(['lx.reason.eyesClosed.whyOne', 'lx.why.mildDark', 'lx.why.nightLights', 'lx.whyUp.leadingLines', 'lx.why.waterMotion',
        'lx.why2.twin.slightlySharper', 'lx.why2.aside.receipt', 'lx.why2.aside.readable']);
    for (const k of noi) { expect(ro).toHaveProperty([k]); expect(en).toHaveProperty([k]); }
  });
});

describe('raportat cu video, 22 dec. — copiii cu Moș Crăciun', () => {
  const kids: WhySignals = { ...base, faceCount: 4, bestSmile: 0.5, sharpness: 85, goldenHourDetected: true, sceneTags: ['child', 'group photo', 'room'] };
  it('lumina caldă din casă nu e „apus”', () => {
    expect(keys(kids)).not.toContain('lx.reason.goldenHour');
    expect(keys({ ...kids, sceneTags: ['child'], capturedAt: new Date(2026, 6, 10, 20, 30).getTime() })).not.toContain('lx.reason.goldenHour');
    expect(keys({ ...kids, sceneTags: ['child', 'beach'], capturedAt: new Date(2026, 6, 10, 20, 30).getTime() })).toContain('lx.reason.goldenHour');
  });
  it('spune că sunt copiii, nu doar „e clară”', () => {
    expect(explainWhy({ ...kids, aiDescription: 'four children standing next to santa claus' }, none, tr).sentence).toContain('sunt copiii');
  });
  it('o singură dată despre lumină', () => {
    const r = explainWhy({ ...base, goldenHourDetected: true, sceneTags: ['beach'], capturedAt: new Date(2026, 6, 10, 20, 30).getTime(), exposure: 50 }, none, tr);
    expect(r.sentence).toContain('lumina caldă de apus');
    expect(r.sentence).not.toContain('lumina e echilibrată');
  });
  it('spectacolul și petrecerea se numesc', () => {
    expect(explainWhy({ ...kids, sceneTags: ['concert'] }, none, tr).sentence).toContain('la un spectacol');
  });
});

describe('raportat cu video, 23 dec. — „n-ai păstra-o: nu văd un cusur anume”', () => {
  it('nehotărâtă, cu oameni, fără cusur: „Nu sunt sigur … hotărăște tu”', () => {
    const r = explainWhy({ ...base, status: 'review', aiScore: 40, faceCount: 5, bestSmile: 0.1, allEyesOpen: true, sharpness: 50, exposure: 50, contentNotes: [] }, none, tr);
    expect(r.sentence).toBe('Nu sunt sigur: nu văd un cusur, dar nici ceva care s-o scoată în evidență — hotărăște tu.');
  });
});

describe('întâi ce vede, ca un om', () => {
  it('descrierea scenei deschide explicația', () => {
    const r = explainWhy({ ...base, bestSmile: 0.8 }, { ...none, scene: 'Imaginea arată doi copii în costume populare lângă Moș Crăciun.' }, tr);
    expect(r.sentence).toMatch(/^Văd doi copii în costume populare lângă Moș Crăciun\. Am păstrat-o: /);
  });
  it('fără descriere, explicația rămâne ca înainte', () => {
    expect(explainWhy({ ...base, bestSmile: 0.8 }, none, tr).sentence).toMatch(/^Am păstrat-o: /);
  });
  it('descrierea lungă se scurtează, nu se inventează din nimic', async () => {
    const { sceneLine } = await import('./whyText');
    expect(sceneLine('ok')).toBe('');
    expect(sceneLine('The image shows a girl hugging a cat on a sofa.')).toBe('a girl hugging a cat on a sofa');
    expect(sceneLine('x'.repeat(200)).length).toBeLessThanOrEqual(110);
  });
});

describe('poza largă de grup, fețe prea mici pentru detector', () => {
  it('nu mai e „fără subiect clar”', () => {
    const r = explainWhy({ ...base, status: 'review', aiScore: 40, faceCount: 0, bestSmile: 0, sharpness: 55, sceneTags: ['group photo'] }, none, tr);
    expect(r.sentence).not.toContain(tr('lx.why.fallbackDrop'));
  });
});
