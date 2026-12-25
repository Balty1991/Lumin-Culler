import { useCallback, useRef } from 'react';
import { hideBackgroundFromScreenReaders } from './useModalFocusTrap';

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Straturile pe tot ecranul din aplicația nouă (sortarea, vizualizatorul, foile, Asistentul):
 * focusul intră în strat, Tab nu iese din el, pagina de dedesubt dispare din arborele de
 * accesibilitate, iar la închidere focusul revine de unde a plecat (Muse val 11, K4-1).
 *
 * Ref-callback, nu efect: un strat își poate schimba elementul rădăcină (seria → seria mare),
 * iar fiecare element nou primește același tratament.
 *
 * Un `ref={el => …}` scris pe loc e o funcție nouă la fiecare redesenare, deci React cheamă ref(null), apoi
 * ref(același element). Tratat ca un strat nou, vizualizatorul își lua focusul înapoi la fiecare redesenare: câmpul
 * din „Scot numele…” îl pierdea exact când se ridica tastatura, iar tastatura se închidea singură (raportat cu
 * filmare). De aceea plecarea se face abia dacă elementul chiar nu se întoarce în aceeași clipă.
 */
export function useLayerA11y<T extends HTMLElement>(): (el: T | null) => void {
  const cleanup = useRef<(() => void) | null>(null);
  const at = useRef<T | null>(null);
  const leaving = useRef(false);
  return useCallback((el: T | null) => {
    if (!el) {
      leaving.current = true;
      queueMicrotask(() => { if (leaving.current) { leaving.current = false; at.current = null; cleanup.current?.(); cleanup.current = null; } });
      return;
    }
    leaving.current = false;
    if (el === at.current) return;
    cleanup.current?.();
    cleanup.current = null;
    at.current = el;
    const before = document.activeElement as HTMLElement | null;
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
    const restore = hideBackgroundFromScreenReaders(el);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const all = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (!all.length) return;
      const first = all[0], last = all[all.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    cleanup.current = () => {
      document.removeEventListener('keydown', onKey);
      restore();
      if (before && document.contains(before)) before.focus?.({ preventScroll: true });
    };
  }, []);
}
