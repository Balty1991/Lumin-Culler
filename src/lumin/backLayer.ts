/**
 * „Înapoi” al telefonului pe straturile care nu trec prin store (colaje, felicitări, foi de curățenie…).
 * Înainte, cu un colaj deschis pe Azi, „înapoi” ieșea din aplicație, fiindcă doar câteva straturi erau
 * cunoscute de ascultătorul din LuminApp. Aici stratul de deasupra se închide cu butonul lui, deci trece
 * prin aceeași ieșire ca o atingere (cu confirmările și salvările ei).
 */
const visible = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';

/** Dialogul chiar de deasupra: cel de sub centrul ecranului; fără layout, ultimul din pagină. */
export function topLayer(): HTMLElement | null {
  const hit = document.elementFromPoint?.(window.innerWidth / 2, window.innerHeight / 2)?.closest<HTMLElement>('[aria-modal="true"]');
  if (hit) return hit;
  const all = Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"]')).filter(visible);
  return all[all.length - 1] ?? null;
}

/** `true` dacă un strat a preluat „înapoi”. `closeLabels`: etichetele butoanelor de închidere, în limba curentă. */
export function closeTopLayer(closeLabels: readonly string[]): boolean {
  const layer = topLayer();
  if (!layer) {
    // Meniul „⋯” din Galerie nu e dialog, dar „înapoi” îl închide pe el, nu pleacă de pe ecran.
    const menu = document.querySelector<HTMLElement>('.rc-menu-backdrop');
    menu?.click();
    return !!menu;
  }
  const own = Array.from(layer.querySelectorAll<HTMLElement>('button'))
    .filter(b => b.closest('[aria-modal="true"]') === layer && !(b as HTMLButtonElement).disabled);
  const button = own.find(b => b.hasAttribute('data-back')) ?? own.find(b => closeLabels.includes(b.getAttribute('aria-label') ?? ''));
  if (button) { button.click(); return true; }
  // Primul pas al primei porniri: nimic de închis, telefonul face ce știe.
  if (layer.hasAttribute('data-back-exit')) return false;
  // Foile fără X se închid din fundal.
  const wrap = layer.closest<HTMLElement>('.lx-sheet-wrap');
  if (wrap) { wrap.click(); return true; }
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  return true;
}
