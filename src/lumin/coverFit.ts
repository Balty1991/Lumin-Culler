import { useLayoutEffect } from 'react';

/**
 * lumin/coverFit.ts
 * Coperta primei luni se termină deasupra scării „Ani · Luni · Zile · Toate”, oricâte rânduri sunt peste ea și
 * oricât de înalte sunt barele telefonului. O înălțime ghicită din CSS mergea în browser, iar pe telefon scara
 * stătea chiar peste „Decembrie 2026” (raportat cu filmare).
 */
export const COVER_MIN = 180, COVER_MAX = 520;
/** `top` = unde începe coperta cu pagina sus; `pill` = marginea de sus a scării; în px de ecran. `unit` = textul mărit. */
export function coverHeight(top: number, pill: number, unit = 1): number | null {
  const room = (pill - 14 - top) / unit;
  // Coperta începe prea jos ca să mai încapă: rămâne la mărimea ei, scara nu mai are ce acoperi la deschidere.
  return room < COVER_MIN ? null : Math.round(Math.min(COVER_MAX, room));
}

export function useCoverFit(key: unknown): void {
  useLayoutEffect(() => {
    const fit = () => {
      const el = document.querySelector<HTMLElement>('.lx-wall-month.covered .v38-cover'), pill = document.querySelector('.v38-scale');
      if (!el || !pill || !el.offsetHeight) return;
      const box = el.getBoundingClientRect(), scrolled = document.body.scrollTop || document.scrollingElement?.scrollTop || 0;
      const h = coverHeight(box.top + scrolled, pill.getBoundingClientRect().top, box.height / el.offsetHeight);
      if (h) document.documentElement.style.setProperty('--cover-h', `${h}px`); else document.documentElement.style.removeProperty('--cover-h');
    };
    fit();
    // Rândul cu propuneri apare după prima desenare și împinge coperta.
    const id = window.setTimeout(fit, 400);
    window.addEventListener('resize', fit);
    return () => { window.clearTimeout(id); window.removeEventListener('resize', fit); };
  }, [key]);
}
