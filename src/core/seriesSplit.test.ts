import { describe, expect, it } from 'vitest';
import { splitSeries } from './seriesSplit';

const v = (a: number) => [Math.cos(a), Math.sin(a)];
describe('seria judecată încă o dată, după ce CLIP a văzut pozele', () => {
  it('dansul, afișul și fetița care aleargă nu sunt „aproape la fel”', () => {
    expect(splitSeries([{ id: 'dans', clip: v(0) }, { id: 'afis', clip: v(1.2) }, { id: 'alearga', clip: v(2.4) }])).toEqual([['dans'], ['afis'], ['alearga']]);
  });
  it('rafala reală rămâne întreagă, iar cadrul străin iese', () => {
    expect(splitSeries([{ id: 'a', clip: v(0) }, { id: 'b', clip: v(0.2) }, { id: 'x', clip: v(1.5) }, { id: 'c', clip: v(0.35) }])).toEqual([['a', 'b', 'c'], ['x']]);
    expect(splitSeries([{ id: 'a', clip: v(0) }, { id: 'b', clip: v(0.3) }])).toBeNull();
  });
  it('fără vectori nu rupe nimic; copia identică rămâne orice ar zice CLIP', () => {
    expect(splitSeries([{ id: 'a' }, { id: 'b', clip: v(1) }])).toBeNull();
    expect(splitSeries([{ id: 'a', hash: '0000000011', clip: v(0) }, { id: 'b', hash: '0000000001', clip: v(2) }])).toBeNull();
  });
});
