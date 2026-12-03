/**
 * lumin/galleryWhen.ts
 * Filtrul pe dată al Galeriei (cerut: „un filtru pe dată, să le găsești mai ușor… în toate”).
 * Logică pură: intervalul [de la, până la) pentru fiecare alegere.
 */
export const WHEN = ['any', 'today', 'week', 'month', 'year', 'older'] as const;
export type When = (typeof WHEN)[number];

export function rangeOf(w: When, now = new Date()): [number, number] | null {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yearStart = new Date(now.getFullYear(), 0, 1).getTime();
  if (w === 'today') return [day, Infinity];
  if (w === 'week') return [day - 6 * 86_400_000, Infinity];
  if (w === 'month') return [new Date(now.getFullYear(), now.getMonth(), 1).getTime(), Infinity];
  if (w === 'year') return [yearStart, Infinity];
  if (w === 'older') return [-Infinity, yearStart];
  return null;
}
