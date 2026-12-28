import { plural, intlTag } from '../i18n';
import type { Day } from './days';

type Tr = (key: string, params?: Record<string, string | number>) => string;

/** „Miercuri, 28 octombrie”: doar prima literă mare (lunile se scriu cu literă mică în română). */
export function capitalizeFirst(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/**
 * Formatarea datelor (Intl) costă: fiecare `toLocaleDateString` cu opțiuni își face un
 * formatator nou. Galeria cere aceleași etichete la fiecare randare (zeci de zile și luni),
 * deci rezultatul se păstrează pe (dată, limbă, fel). Puține valori distincte: plafon simplu.
 */
const labelCache = new Map<string, string>();
function cachedLabel(key: string, make: () => string): string {
  let v = labelCache.get(key);
  if (v === undefined) {
    if (labelCache.size > 4000) labelCache.clear();
    v = make();
    labelCache.set(key, v);
  }
  return v;
}

export function dayLabel(start: number, locale: string, month: 'long' | 'short' = 'long'): string {
  return cachedLabel(`d${start}|${locale}|${month}`, () => capitalizeFirst(new Date(start).toLocaleDateString(intlTag(locale), { weekday: 'long', day: 'numeric', month })));
}

export function monthLabel(start: number, locale: string): string {
  return cachedLabel(`m${start}|${locale}`, () => capitalizeFirst(new Date(start).toLocaleDateString(intlTag(locale), { month: 'long', year: 'numeric' })));
}

/** Luna în mijlocul propoziției: „din iulie 2023”, „from July 2023”. */
export function monthInText(start: number, locale: string): string {
  return cachedLabel(`t${start}|${locale}`, () => new Date(start).toLocaleDateString(intlTag(locale), { month: 'long', year: 'numeric' }));
}

/**
 * „9 poze: 2 păstrate · 3 de decis · 4 la „Nu păstrez” · + 1 captură”: toate cifrele care fac
 * totalul (raportat: „5 poze: una păstrată” — și celelalte patru unde sunt?).
 */
export function daySummary(d: Day, tr: Tr): string {
  const memories = d.photos.length - d.aside.length;
  const parts: string[] = [];
  if (memories > 0) {
    parts.push(`${tr(plural(memories, 'lx.count.photos.one', 'lx.count.photos'), { count: memories })}: ${dayBreakdown(d, tr)}`);
  }
  // Capturile nu intră în „poze”: spuse ca un plus, să nu pară că nu se adună.
  if (d.aside.length > 0) parts.push(`+ ${tr(plural(d.aside.length, 'lx.count.docs.one', 'lx.count.docs'), { count: d.aside.length })}`);
  return parts.join(' · ');
}

/** „1 păstrată · 10 de decis · 4 la Nu păstrez”: cele trei care fac totalul zilei. */
export function dayBreakdown(d: Day, tr: Tr): string {
  const parts: string[] = [];
  // „0 păstrate” nu spune nimic lângă celelalte cifre; rămâne doar când e singura.
  if (d.kept.length || d.waiting.length + d.rejected.length === 0) parts.push(tr(plural(d.kept.length, 'lx.count.kept.one', 'lx.count.kept'), { count: d.kept.length }));
  if (d.waiting.length) parts.push(tr('lx.count.waiting', { count: d.waiting.length }));
  if (d.rejected.length) parts.push(tr('lx.count.out', { count: d.rejected.length }));
  return parts.join(' · ');
}
