/**
 * lumin/minuteBatch.ts
 * „Un minut azi”: din pozele vechi rămase nehotărâte, 10 pe zi — cele mai noi întâi
 * (se țin minte mai bine). Așa galeria nu se mai adună, fără o sesiune lungă.
 */
import type { PhotoView } from '../state/store';
import { startOfDay } from '../core/todayDigest';
import { photoTime } from './days';
import { postponedToday } from './postponed';
import { hiddenPeople } from './hiddenPeople';

export const MINUTE_BATCH = 10;
/** Câte poze din aceeași zi a altui an fac o amintire de promis. */
const MEMORY_MIN = 2;
const WAITING = new Set(['review', 'pending', 'candidate']);

export function minuteBatch(photos: readonly PhotoView[], now = Date.now()): { ids: string[]; left: number } {
  const today = startOfDay(now);
  // Amânate azi cu „Revin mâine”: nu revin în aceeași zi (Muse val 17, C-3).
  const later = postponedToday(now);
  const old = photos.filter(p => !p.aside && WAITING.has(p.status) && !later.has(p.id) && startOfDay(photoTime(p)) < today);
  old.sort((a, b) => photoTime(b) - photoTime(a));
  return { ids: old.slice(0, MINUTE_BATCH).map(p => p.id), left: old.length };
}

/**
 * Ce găsește omul mâine pe Azi, dintr-o frază: amintirea zilei de mâine, dacă are una, altfel până la zece poze de ales.
 * Doar ce e sigur că va fi acolo; fără nimic pregătit, spune doar că pozele noi apar aici.
 */
export function tomorrowText(photos: readonly PhotoView[], tr: (key: string, params?: Record<string, string | number>) => string, now = Date.now()): string {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  const byYears = new Map<number, number>();
  const hidden = hiddenPeople();
  for (const p of photos) {
    if (p.aside || p.status === 'rejected' || p.personNames.some(n => hidden.has(n))) continue;
    const t = new Date(photoTime(p));
    const years = d.getFullYear() - t.getFullYear();
    if (years > 0 && t.getMonth() === d.getMonth() && t.getDate() === d.getDate()) byYears.set(years, (byYears.get(years) ?? 0) + 1);
  }
  const memory = [...byYears].filter(([, n]) => n >= MEMORY_MIN).sort((a, b) => a[0] - b[0])[0];
  if (memory) return tr(memory[0] === 1 ? 'v41.tomorrow.memory.one' : 'v41.tomorrow.memory', { years: memory[0], count: memory[1] });
  // Tot ce e nehotărât acum, și cele de azi: mâine sunt toate „mai vechi”.
  const left = photos.filter(p => !p.aside && WAITING.has(p.status)).length;
  // Sub cinci, Azi nu mai cere minutul (todayPlan.ts).
  return left >= 5 ? tr('v41.tomorrow.minute', { count: Math.min(left, MINUTE_BATCH) }) : tr('v41.tomorrow.none');
}
