import { describe, expect, it } from 'vitest';
import type { PhotoView } from '../state/store';
import { holdBackground } from './heldPhotos';

const ph = (id: string, over: Partial<PhotoView> = {}): PhotoView => ({ id, status: 'pending', aiDecided: true, ...over } as PhotoView);

describe('cifrele nu se schimbă sub ochii omului', () => {
  const a = ph('a'), b = ph('b'), shown = [a, b];

  it('ce schimbă fundalul așteaptă, aceeași listă rămâne pe ecran', () => {
    const live = [ph('a', { status: 'selected' }), b];
    expect(holdBackground(shown, shown, live, false)).toBe(shown);
  });
  it('hotărârea omului și luarea ei înapoi trec pe loc', () => {
    const mine = ph('a', { status: 'rejected', aiDecided: false });
    const next = holdBackground(shown, shown, [mine, b], false);
    expect(next[0]).toBe(mine);
    expect(holdBackground(next, next, shown, false)[0]).toBe(a);
  });
  it('un nume dat sau o editare trec pe loc', () => {
    const named = ph('a', { personNames: ['Ana'] });
    expect(holdBackground(shown, shown, [named, b], false)[0]).toBe(named);
  });
  it('după o atingere trece doar ce s-a schimbat acum, nu și ce aștepta dinainte', () => {
    const waiting = ph('b', { status: 'selected' });
    const answer = ph('a', { status: 'selected' });
    const next = holdBackground(shown, [a, waiting], [answer, waiting], true);
    expect(next).toEqual([answer, b]);
  });
  it('pozele noi apar, cele șterse dispar', () => {
    const c = ph('c');
    expect(holdBackground(shown, shown, [a, b, c], false)).toEqual([a, b, c]);
    expect(holdBackground(shown, shown, [b], false)).toEqual([b]);
  });
});
