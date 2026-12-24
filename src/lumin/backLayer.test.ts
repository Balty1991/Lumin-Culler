import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeTopLayer } from './backLayer';

const layer = (html: string) => {
  document.body.insertAdjacentHTML('beforeend', html);
  // jsdom nu are layout: elementele din test se declară vizibile.
  document.querySelectorAll('[aria-modal]').forEach(el => { el.getClientRects = () => [{}] as unknown as DOMRectList; });
};
afterEach(() => { document.body.innerHTML = ''; });

describe('„înapoi” al telefonului pe straturi', () => {
  it('fără niciun strat, lasă aplicația să hotărască', () => {
    expect(closeTopLayer(['Închide'])).toBe(false);
  });
  it('apasă X-ul stratului de deasupra, nu al celui de dedesubt', () => {
    layer('<div aria-modal="true"><button id="a" aria-label="Închide"></button></div><div aria-modal="true"><button id="b" aria-label="Închide"></button></div>');
    const a = vi.fn(), b = vi.fn();
    document.getElementById('a')!.onclick = a; document.getElementById('b')!.onclick = b;
    expect(closeTopLayer(['Închide'])).toBe(true);
    expect(b).toHaveBeenCalledTimes(1); expect(a).not.toHaveBeenCalled();
  });
  it('foaia fără X se închide din fundal', () => {
    layer('<div class="lx-sheet-wrap" aria-modal="true"><p>text</p></div>');
    const f = vi.fn(); document.querySelector<HTMLElement>('.lx-sheet-wrap')!.onclick = f;
    expect(closeTopLayer(['Închide'])).toBe(true); expect(f).toHaveBeenCalledTimes(1);
  });
  it('butonul marcat trece înaintea X-ului, iar primul ecran lasă ieșirea', () => {
    layer('<div aria-modal="true"><button aria-label="Închide"></button><button data-back id="d"></button></div>');
    const d = vi.fn(); document.getElementById('d')!.onclick = d;
    closeTopLayer(['Închide']); expect(d).toHaveBeenCalled();
    document.body.innerHTML = ''; layer('<div aria-modal="true" data-back-exit></div>');
    expect(closeTopLayer(['Închide'])).toBe(false);
  });
  it('meniul „⋯” deschis se închide înainte de a pleca de pe ecran', () => {
    layer('<button class="rc-menu-backdrop"></button>');
    const m = vi.fn(); document.querySelector<HTMLElement>('.rc-menu-backdrop')!.onclick = m;
    expect(closeTopLayer(['Închide'])).toBe(true); expect(m).toHaveBeenCalledTimes(1);
  });
});
