/**
 * lumin/firstWeek.ts
 * Prima săptămână, o singură dată, pe Azi (Muse val 18, C3): ziua 7 nu exista ca moment. Doar cifre
 * reale, din surse existente: câte poze ai hotărât tu, câte a hotărât AI-ul, spațiul eliberat, iar
 * drumul spre curățenia săptămânii. După închidere nu mai revine.
 */
import { freedSummary } from '../core/freedSpace';

const SEEN_KEY = 'cp.firstWeek.seen';
const DAY = 86_400_000;

function seen(): boolean { try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return true; } }

/** Ziua primei poze aduse în aplicație; null dacă nu e nimic. Exportat pentru test. */
export function firstWeekDue(importedAts: readonly number[], now = Date.now()): boolean {
  if (!importedAts.length) return false;
  const first = Math.min(...importedAts.filter(t => t > 0));
  return Number.isFinite(first) && now - first >= 7 * DAY;
}

/** Cifrele primei săptămâni, sau `null` (încă nu e momentul, sau a fost deja văzută). */
export function firstWeekSummary(photos: readonly { importedAt: number; aside?: unknown; status: string; aiDecided?: boolean }[]): { byYou: number; byAi: number; freed: number } | null {
  if (seen() || !firstWeekDue(photos.map(p => p.importedAt))) return null;
  const decided = photos.filter(p => !p.aside && (p.status === 'selected' || p.status === 'rejected'));
  if (!decided.length) return null;
  const byYou = decided.filter(p => p.aiDecided === false).length;
  return { byYou, byAi: decided.length - byYou, freed: freedSummary().total };
}
export function markFirstWeekSeen(): void {
  try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* fără stocare */ }
}
