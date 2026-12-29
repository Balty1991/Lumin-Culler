/**
 * lumin/yearStats.ts
 * „Anul tău în poze”: cifrele unui an din galerie, pentru cardul de sfârșit de an.
 * Doar din ce e pe telefon: câte poze, câte păstrate, luna cea mai plină, omul care
 * apare cel mai des și cele mai reușite cadre. Logică pură.
 */
import type { PhotoView } from '../state/store';
import { photoTime } from './days';
import { coverScore } from './beauty';
import { startOfDay } from '../core/todayDigest';

export interface YearStats { year: number; total: number; kept: number; days: number; topMonth: number | null; topPerson: string | null; best: PhotoView[] }

export function yearStats(photos: readonly PhotoView[], year: number): YearStats | null {
  // Marginile anului, o dată: un Date pentru fiecare poză din galerie se simțea la 30.000.
  const from = new Date(year, 0, 1).getTime(), to = new Date(year + 1, 0, 1).getTime();
  const list = photos.filter(p => !p.aside && photoTime(p) >= from && photoTime(p) < to);
  if (list.length < 20) return null;
  const kept = list.filter(p => p.status === 'selected');
  const months = new Array<number>(12).fill(0);
  const days = new Set<number>();
  const people = new Map<string, number>();
  for (const p of list) {
    months[new Date(photoTime(p)).getMonth()]++;
    days.add(startOfDay(photoTime(p)));
  }
  for (const p of kept) for (const n of p.personNames ?? []) people.set(n, (people.get(n) ?? 0) + 1);
  const top = [...people.entries()].sort((a, b) => b[1] - a[1])[0];
  // Cele mai bune trei, din luni diferite când se poate: anul, nu o singură zi.
  const sorted = [...(kept.length >= 3 ? kept : list)].sort((a, b) => coverScore(b) - coverScore(a));
  const best: PhotoView[] = [];
  const usedMonths = new Set<number>();
  for (const p of sorted) { const m = new Date(photoTime(p)).getMonth(); if (!usedMonths.has(m)) { usedMonths.add(m); best.push(p); } if (best.length === 3) break; }
  for (const p of sorted) { if (best.length === 3) break; if (!best.includes(p)) best.push(p); }
  return { year, total: list.length, kept: kept.length, days: days.size, topMonth: months.indexOf(Math.max(...months)), topPerson: top && top[1] >= 3 ? top[0] : null, best };
}

/** Sezonul în care „Anul tău” se arată singur pe Azi: 25 noiembrie – 15 ianuarie. Întoarce anul de rezumat. */
export function yearSeason(now = Date.now()): number | null {
  const d = new Date(now);
  const m = d.getMonth(), day = d.getDate();
  if (m === 11 || (m === 10 && day >= 25)) return d.getFullYear();
  if (m === 0 && day <= 15) return d.getFullYear() - 1;
  return null;
}
