/**
 * core/proMonth.ts
 * Marginile lunii calendaristice, pentru „Pro luna asta” (ui/ProThisMonth.tsx).
 */
export function monthBounds(now: number): { start: number; end: number } {
  const d = new Date(now);
  return { start: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), end: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() };
}
