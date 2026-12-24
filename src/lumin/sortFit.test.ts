import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { facePosition, fitPhoto, wholePosition } from './sortFit';

const W = 412, H = 892;
const px = (pos: string, k: 0 | 1) => Number(pos.split(' ')[k].replace('%', ''));

describe('cum stă poza la sortare', () => {
  it('umple ecranul doar când se pierde puțin; 3:4, pătrat și lat se văd întregi', () => {
    expect(fitPhoto({ aspect: 9 / 16, faces: [] }, W, H).mode).toBe('fill');
    for (const aspect of [3 / 4, 1, 4 / 3, 16 / 9]) expect(fitPhoto({ aspect, faces: [] }, W, H).mode).toBe('whole');
  });

  it('fețele rămân în cadru: fereastra se mută după ele', () => {
    const geo = { aspect: 9 / 16, faces: [[0.8, 0.3, 0.12, 0.1]] as const };
    const fit = fitPhoto(geo, W, H);
    expect(fit.mode).toBe('fill');
    expect(px(fit.position, 0)).toBe(100);
  });

  it('fețe pe ambele margini: nu încap la umplere, deci poza întreagă', () => {
    const geo = { aspect: 9 / 16, faces: [[0.0, 0.3, 0.1, 0.1], [0.9, 0.3, 0.1, 0.1]] as const };
    expect(facePosition(geo, W / H)).toBeNull();
    expect(fitPhoto(geo, W, H).mode).toBe('whole');
  });

  it('atingerea omului bate alegerea automată, în ambele sensuri', () => {
    expect(fitPhoto({ aspect: 9 / 16, faces: [] }, W, H, 'whole').mode).toBe('whole');
    expect(fitPhoto({ aspect: 4 / 3, faces: [] }, W, H, 'fill').mode).toBe('fill');
  });

  it('dimensiuni necunoscute: întreagă, niciodată tăiată din greșeală', () => {
    expect(fitPhoto(null, W, H)).toMatchObject({ mode: 'whole', canToggle: false });
  });

  it('poza înaltă stă lipită sus, cea lată sub butoanele de sus', () => {
    expect(wholePosition(3 / 4, W, H)).toBe('50% 0%');
    const y = (px(wholePosition(4 / 3, W, H), 1) / 100) * (H - W * 0.75);
    expect(y).toBeGreaterThan(104);
    expect(y + W * 0.75).toBeLessThan(H - 260);
  });
});
