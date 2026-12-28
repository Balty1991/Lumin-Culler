import type { PhotoView } from '../state/store';
import { photoTime } from './days';
import { monthStart } from './coverage';

/** Câte poze intră într-un lot: cât se alege în câteva minute, nu toată luna deodată. */
export const BATCH = 20;

/**
 * lumin/nextBatch.ts
 * „Continuă cu…” de la finalul sortării: cea mai nouă lună care mai are poze de ales, în afara
 * lotului abia terminat. Sub 3 poze nu merită propus.
 */
export function nextMonthBatch(photos: readonly PhotoView[], done: ReadonlySet<string>, tag: string): { ids: string[]; waiting: number; label: string; month: number } | null {
  const months = new Map<number, PhotoView[]>();
  for (const p of photos) {
    if (done.has(p.id) || p.aside || !(p.status === 'review' || p.status === 'pending')) continue;
    const m = monthStart(photoTime(p));
    const list = months.get(m);
    if (list) list.push(p); else months.set(m, [p]);
  }
  const start = [...months.entries()].filter(([, l]) => l.length >= 3).map(([m]) => m).sort((a, b) => b - a)[0];
  if (start === undefined) return null;
  const list = months.get(start)!.sort((a, b) => photoTime(a) - photoTime(b));
  const sameYear = new Date(start).getFullYear() === new Date().getFullYear();
  const label = new Date(start).toLocaleDateString(tag, sameYear ? { month: 'long' } : { month: 'long', year: 'numeric' });
  return { ids: list.slice(0, BATCH).map(p => p.id), waiting: list.length, label, month: start };
}
