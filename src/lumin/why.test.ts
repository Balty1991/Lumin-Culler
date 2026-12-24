import { describe, expect, it, vi } from 'vitest';
vi.mock('../core/learning/ContextEngine', () => ({ contextEngine: { keptSubjects: async () => [] } }));
import { personalWhy } from './why';
import { ro } from '../i18n/ro';

const tr = (k: string, v: Record<string, string | number> = {}) =>
  String((ro as Record<string, string>)[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ''));
const base = { sharpness: 80, exposure: 50, faceCount: 1, allEyesOpen: true, bestSmile: 0.8, aiScore: 90, sceneTags: [] as string[] };

describe('personalWhy', () => {
  it('vorbește despre omul la care ții', () => {
    const s = personalWhy({ ...base, status: 'selected', personNames: ['Angi'] }, { loved: [{ name: 'Angi', rate: 0.9 }], subjects: [] }, tr);
    expect(s).toMatch(/^Ai păstrat-o: e Angi — păstrezi 9 din 10 poze cu Angi/);
  });
  it('spune de ce n-ai păstra-o', () => {
    const s = personalWhy({ ...base, sharpness: 20, allEyesOpen: false, bestSmile: 0, aiScore: 20, status: 'rejected', personNames: [] }, { loved: [], subjects: [] }, tr);
    expect(s).toContain('Ai pus-o la Nu păstrez');
    expect(s).toContain('mișcată');
  });
  it('din serie: spune că e una mai clară, când chiar e', () => {
    const ctx = { loved: [], subjects: [], groupBest: new Map([['g', 90]]), groupBestSharp: new Map([['g', 85]]), groupSize: new Map([['g', 3]]) };
    const s = personalWhy({ ...base, sharpness: 50, aiScore: 40, status: 'rejected', aiDecided: true, groupId: 'g', personNames: [] }, ctx, tr);
    expect(s).toMatch(/^Am pus-o la Nu păstrez: e aproape la fel cu una mai clară/);
  });
  it('cea mai bună din serie e spusă ca motiv de păstrare', () => {
    const ctx = { loved: [], subjects: [], groupBest: new Map([['g', 90]]), groupBestSharp: new Map([['g', 80]]), groupSize: new Map([['g', 3]]) };
    const s = personalWhy({ ...base, status: 'selected', aiDecided: true, groupId: 'g', personNames: [] }, ctx, tr);
    expect(s).toMatch(/^Am păstrat-o: e cea mai reușită dintre pozele aproape la fel/);
  });
});

describe('cadrul mai reușit din serie, spus concret', () => {
  const ctx = (face: { faceCount: number; allEyesOpen: boolean; bestSmile: number }) => ({
    loved: [], subjects: [], groupBest: new Map([['g', 90]]), groupBestSharp: new Map([['g', 62]]), groupSize: new Map([['g', 3]]),
    groupBestFace: new Map([['g', face]])
  });
  it('spune că în celălalt cadru are ochii deschiși, o singură dată', () => {
    const s = personalWhy({ ...base, faceCount: 1, allEyesOpen: false, bestSmile: 0.2, sharpness: 60, aiScore: 40, status: 'rejected', aiDecided: true, groupId: 'g', personNames: [] },
      ctx({ faceCount: 1, allEyesOpen: true, bestSmile: 0.2 }), tr);
    expect(s).toContain(tr('lx.why2.twin.eyes'));
    expect(s).not.toContain(tr('lx.reason.eyesClosed.why'));
  });
  it('la mai mulți oameni: „toți au ochii deschiși”, fără „și unul singur clipește” lipit după', () => {
    const s = personalWhy({ ...base, faceCount: 4, allEyesOpen: false, groupEyesOpenRatio: 0.75, bestSmile: 0.2, sharpness: 60, aiScore: 40, status: 'rejected', aiDecided: true, groupId: 'g', personNames: [] },
      ctx({ faceCount: 4, allEyesOpen: true, bestSmile: 0.2 }), tr);
    expect(s).toContain(tr('v40.test.twin.eyes'));
    expect(s).not.toContain(tr('lx.reason.eyesMinor.why'));
  });
  it('spune că în celălalt cadru zâmbește', () => {
    const s = personalWhy({ ...base, faceCount: 1, allEyesOpen: true, bestSmile: 0.1, sharpness: 60, aiScore: 40, status: 'rejected', aiDecided: true, groupId: 'g', personNames: [] },
      ctx({ faceCount: 1, allEyesOpen: true, bestSmile: 0.8 }), tr);
    expect(s).toContain(tr('lx.why2.twin.smile'));
  });
  it('fără diferență pe fețe, cu claritatea un pic mai bună acolo: „un pic mai clară” (val 19, V12)', () => {
    const s = personalWhy({ ...base, faceCount: 1, allEyesOpen: true, bestSmile: 0.5, sharpness: 60, aiScore: 40, status: 'rejected', aiDecided: true, groupId: 'g', personNames: [] },
      ctx({ faceCount: 1, allEyesOpen: true, bestSmile: 0.5 }), tr);
    expect(s).toContain(tr('lx.why2.twin.slightlySharper'));
  });
});
