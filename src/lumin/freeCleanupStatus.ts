/**
 * lumin/freeCleanupStatus.ts
 * Starea curățeniei mari gratuite din luna curentă, pentru rândul din Setări.
 *
 * Regula e cea din state/store.ts (gatePremium → takeFreeMonthlyCleanup /
 * settleFreeCleanup): cheia „cp.freeCleanup.month" ține luna ultimei curățenii
 * gratuite folosite, în formatul „2026-11" (anul-luna, luna FĂRĂ zero în față).
 * Dacă valoarea stocată e luna curentă, curățenia e folosită; se reface de la
 * sine pe 1 ale lunii următoare (ora locală), când cheia curentă nu mai
 * coincide cu cea stocată. Orice altă valoare (lipsă, lună veche) = disponibilă.
 *
 * ATENȚIE: cheia și formatul sunt duplicate aici pentru că store.ts nu le
 * exportă; dacă se schimbă acolo, se schimbă și aici.
 */
export const FREE_CLEANUP_STORAGE_KEY = 'cp.freeCleanup.month';

export type FreeCleanupStatus =
  | { state: 'available' }
  | { state: 'used'; refreshOn: Date };

/** Cheia lunii curente, exact formatul scris de settleFreeCleanup în store.ts. */
export function freeCleanupMonthKey(now: Date): string {
  return `${now.getFullYear()}-${now.getMonth() + 1}`;
}

/** Prima zi a lunii următoare, miezul nopții locale — ziua în care starea se reface. */
export function firstOfNextMonth(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth() + 1, 1);
}

/** Starea, din valoarea stocată brută (null = niciodată folosită). Funcție pură. */
export function freeCleanupStatus(storedMonth: string | null, now: Date): FreeCleanupStatus {
  return storedMonth === freeCleanupMonthKey(now)
    ? { state: 'used', refreshOn: firstOfNextMonth(now) }
    : { state: 'available' };
}

/**
 * Citirea din localStorage, o singură dată la afișare. Fără stocare lizibilă,
 * poarta reală (takeFreeMonthlyCleanup) refuză curățenia gratuită, deci starea
 * arătată e „folosită, se reface pe 1 ale lunii următoare" — oglinda porții,
 * nu o promisiune mai largă decât a ei.
 */
export function readFreeCleanupStatus(now = new Date()): FreeCleanupStatus {
  try {
    return freeCleanupStatus(localStorage.getItem(FREE_CLEANUP_STORAGE_KEY), now);
  } catch {
    return { state: 'used', refreshOn: firstOfNextMonth(now) };
  }
}
