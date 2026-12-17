/**
 * lumin/postponed.ts
 * „Revin mâine” ține ce spune (Muse val 17, C-3): pozele amânate azi nu intră iar în lotul
 * „Un minut azi” din aceeași zi. Doar ziua de azi, local; a doua zi lista se golește singură.
 * În sortarea generală, comportamentul rămâne cel de până acum.
 */
import { startOfDay } from '../core/todayDigest';

const KEY = 'cp.postponed.v1';

function read(now: number): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { day: number; ids: string[] } | null;
    return raw && raw.day === startOfDay(now) && Array.isArray(raw.ids) ? new Set(raw.ids) : new Set();
  } catch { return new Set(); }
}

export function postponedToday(now = Date.now()): Set<string> { return read(now); }

export function markPostponed(id: string, now = Date.now()): void {
  const ids = read(now);
  ids.add(id);
  try { localStorage.setItem(KEY, JSON.stringify({ day: startOfDay(now), ids: [...ids] })); } catch { /* fără stocare */ }
}

export function unmarkPostponed(id: string, now = Date.now()): void {
  const ids = read(now);
  if (!ids.delete(id)) return;
  try { localStorage.setItem(KEY, JSON.stringify({ day: startOfDay(now), ids: [...ids] })); } catch { /* fără stocare */ }
}
