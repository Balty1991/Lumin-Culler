import { describe, expect, it } from 'vitest';
import { contrast, phoneRcVars } from './palette';

const tones = (t: Record<string, string>) => ({ '100': t['100'], '200': t['200'], '300': '#888888', '400': '#777777', '500': '#666666', '600': t['600'], '700': t['700'] });

describe('phoneRcVars — accentele designului nou din culorile telefonului', () => {
  it('un tonal Material tipic dă pastilă și accent cu contrast ≥ 4,5:1', () => {
    const a1 = tones({ '100': '#d6e3ff', '200': '#aac7ff', '600': '#3a5f94', '700': '#1f477b' });
    const v = phoneRcVars({ accent1: a1, accent2: a1, accent3: a1 });
    expect(v['--rcp-pill']).toBe('#1f477b');
    expect(contrast('#ffffff', v['--rcp-pill'])).toBeGreaterThanOrEqual(4.5);
    expect(v['--rcp-accent']).toBe('#aac7ff');
    expect(contrast(v['--rcp-accent-ink'], v['--rcp-accent'])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(v['--rcp-accent-dim'], v['--rcp-accent'])).toBeGreaterThanOrEqual(4.5);
    expect(v['--rcp-pill-rgb']).toBe('31 71 123');
  });

  it('tonuri fără contrast sau invalide nu se aplică — rămâne cireașa', () => {
    const pale = tones({ '100': '#ffffff', '200': '#202020', '600': '#eeeeee', '700': '#f0f0f0' });
    expect(phoneRcVars({ accent1: pale, accent2: pale, accent3: pale })).toEqual({});
    const bad = tones({ '100': 'x', '200': 'nope', '600': 'x', '700': 'red' });
    expect(phoneRcVars({ accent1: bad, accent2: bad, accent3: bad })).toEqual({});
  });
});
