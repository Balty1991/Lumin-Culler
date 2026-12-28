/**
 * core/closedMonths.ts
 * Lunile puse în ordine de om (lumin/pastMonth.ts). O lună gata rămâne gata: reevaluările din fundal nu mai mută
 * înapoi la „de ales” pozele ei, altfel „Iulie 2023 e gata” ar fi fals a doua zi. Pozele aduse după aceea în lună
 * se judecă normal, iar plasa pentru oameni (protectNamedPeople) rămâne. Se ține doar luna și clipa, pe telefon.
 */
const KEY = 'cp.closedMonths.v1';
type Closed = Record<string, number>;
const monthOf = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${d.getMonth()}`; };

export function readClosedMonths(): Closed {
  try { const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v as Closed : {}; } catch { return {}; }
}
export function setMonthClosed(month: number, on: boolean, now = Date.now()): void {
  const v = readClosedMonths();
  if (on) v[monthOf(month)] = now; else delete v[monthOf(month)];
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* fără stocare */ }
}
/** Hotărâtă deja, într-o lună închisă după ce poza a intrat în aplicație. */
export function inClosedMonth(p: { status: string; capturedAt?: number; importedAt: number }, closed: Closed): boolean {
  return (p.status === 'selected' || p.status === 'rejected') && p.importedAt <= (closed[monthOf(p.capturedAt ?? p.importedAt)] ?? -1);
}
