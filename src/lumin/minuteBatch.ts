/**
 * lumin/minuteBatch.ts
 * „Un minut azi”: anii vechi, pe rând. Dintre pozele rămase nehotărâte, una singură pe zi: luna cea mai nouă care
 * mai are ceva de ales (se ține minte mai bine), cu cel mult zece întrebări, cele mai nesigure întâi. Ce rămâne din
 * lună se închide la final, dintr-o atingere (pastMonth.ts), deci omul termină ceva, nu ciupește dintr-o grămadă.
 */
import type { PhotoView } from '../state/store';
import { startOfDay } from '../core/todayDigest';
import { photoTime } from './days';
import { postponedToday } from './postponed';
import { hiddenPeople } from './hiddenPeople';
import { hasLife } from '../core/life';
import { PILOT_MIDPOINT } from '../core/pilot';
import { ownPhoto } from './coverable';
import { monthStart } from './coverage';
import { membersOf } from './seriesIndex';

export const MINUTE_BATCH = 10;
/** Cu tot cu vecinele din serii (sortarea le aduce pe toate), atâtea carduri încap într-un minut. */
const MAX_CARDS = 12;
/** Sub atâtea poze de văzut, minutul nu se cere. */
export const MINUTE_MIN = 5;
/** Câte poze din aceeași zi a altui an fac o amintire de promis. */
const MEMORY_MIN = 2;
const WAITING = new Set(['review', 'pending', 'candidate']);

export interface Minute {
  ids: string[];
  /** Câte poze mai vechi sunt nehotărâte în toată galeria. */
  left: number;
  /** Câte carduri aduce lotul, cu tot cu celelalte cadre ale seriilor. */
  cards: number;
  /** Luna din care e tot lotul; `null` = au rămas doar poze răzlețe, din mai multe luni. */
  month: number | null;
}

/** De ales de om: nehotărâtă, și nu o captură, o hârtie sau un afiș. Un tricou cu scris pe copil nu e o hârtie. */
export function askable(p: PhotoView): boolean {
  return WAITING.has(p.status) && !p.aside && !p.poster && ownPhoto(hasLife(p) ? { ...p, textCoverage: 0 } : p);
}

/** Pozele de ales, pe luni, dintr-o singură trecere. `before` = doar cele făcute înainte de clipa asta. */
export function openMonths(photos: readonly PhotoView[], before = Infinity): Map<number, PhotoView[]> {
  const out = new Map<number, PhotoView[]>();
  for (const p of photos) {
    if (photoTime(p) >= before || !askable(p)) continue;
    const m = monthStart(photoTime(p));
    const list = out.get(m);
    if (list) list.push(p); else out.set(m, [p]);
  }
  return out;
}

/** Cele mai nesigure întâi: de acolo învață AI-ul cel mai mult. Cele încă neanalizate, la urmă. */
const byDoubt = (a: PhotoView, b: PhotoView) => Number(a.status === 'pending') - Number(b.status === 'pending')
  || Math.abs(a.aiScore - PILOT_MIDPOINT) - Math.abs(b.aiScore - PILOT_MIDPOINT) || photoTime(b) - photoTime(a);

/** Întrebările, în ordinea primită: un singur cadru din fiecare serie, atâtea cât încap într-un minut. */
function questions(list: readonly PhotoView[], photos: readonly PhotoView[]): { ids: string[]; cards: number } {
  const ids: string[] = [], series = new Set<string>();
  let cards = 0;
  // O lună mică se termină dintr-o dată, nu rămâne cu două poze pe altă zi.
  const most = list.length <= MAX_CARDS ? MAX_CARDS : MINUTE_BATCH;
  for (const p of list) {
    if (ids.length >= most) break;
    if (p.groupId && series.has(p.groupId)) continue;
    const n = p.groupId ? Math.max(1, membersOf(photos, p.groupId).length) : 1;
    if (ids.length && cards + n > MAX_CARDS) continue;
    if (p.groupId) series.add(p.groupId);
    ids.push(p.id); cards += n;
  }
  return { ids, cards };
}

/** Întrebările dintr-o lună aleasă de om (Galerie, „Cât e sortat”). */
export const monthQuestions = (photos: readonly PhotoView[], month: number): string[] =>
  questions((openMonths(photos).get(month) ?? []).sort(byDoubt), photos).ids;

export function minuteBatch(photos: readonly PhotoView[], now = Date.now()): Minute {
  // Amânate azi cu „Revin mâine”: nu revin în aceeași zi (Muse val 17, C-3).
  const later = postponedToday(now);
  const months = [...openMonths(photos, startOfDay(now))].map(([start, all]) => ({ start, list: all.filter(p => !later.has(p.id)) })).sort((a, b) => b.start - a.start);
  const left = months.reduce((n, m) => n + m.list.length, 0);
  const month = months.find(m => m.list.length >= MINUTE_MIN);
  const list = month ? month.list.sort(byDoubt) : months.flatMap(m => m.list).sort((a, b) => photoTime(b) - photoTime(a));
  return { ...questions(list, photos), left, month: month?.start ?? null };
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
  // Chiar lotul de mâine, cu tot cu pozele de azi rămase nehotărâte. Sub cinci, Azi nu mai cere minutul (todayPlan.ts).
  const next = minuteBatch(photos, d.getTime());
  return next.cards >= MINUTE_MIN ? tr('v41.tomorrow.minute', { count: next.ids.length }) : tr('v41.tomorrow.none');
}
