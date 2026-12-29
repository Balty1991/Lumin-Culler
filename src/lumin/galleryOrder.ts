import { useEffect, useMemo, useState } from 'react';
import { yieldToUi } from '../core/yieldToUi';
import type { PhotoView } from '../state/store';
import { ownPhoto } from './coverable';
import { buildCoverage, monthStart } from './coverage';
import { photoTime } from './days';
import { MINUTE_MIN, openMonths } from './minuteBatch';
import { monthsInOrder } from './pastMonth';
import { betterCover } from './TimeOverview';

/**
 * lumin/galleryOrder.ts
 * Fila „Ordine”: cât din galerie e în ordine, luna cu lună, și un singur lucru de făcut mai departe. O lună e
 * în ordine când e încheiată, citită toată și fără nicio poză de ales (monthsInOrder, pastMonth.ts). Cât
 * galeria nu e citită, sau e prea mică pentru asta, nu se spune despre nicio lună că e în ordine.
 */
/** `part` = citită doar în parte; `seen` = citită și fără întrebări, dar încă nu se poate spune „în ordine”; `now` = luna de acum. */
export type MonthState = 'done' | 'open' | 'unread' | 'part' | 'seen' | 'now';
export interface OrderMonth { start: number; total: number; ask: number; state: MonthState; cover?: PhotoView }
export interface OrderYear { year: number; months: OrderMonth[]; done: number; past: number }
export interface GalleryOrder {
  /** Anii, de la cel mai nou; lunile, ca în calendar. */
  years: OrderYear[];
  done: number;
  count: number;
  /** Galeria e citită și destul de mare: „12 din 37 de luni sunt în ordine” e adevărat. */
  sure: boolean;
  /** Câte poze are galeria și câte dintre ele nu sunt citite. `unread` = -1: încă nu se știe. */
  total: number;
  unread: number;
  /** Luna de pus în ordine acum: cea mai nouă încheiată care mai are destule poze de ales. */
  next: { start: number; ask: number } | null;
}

/** La fel ca în coverage.ts: atât necitit e diferența de dată dintre fișier și poză, nu poze sărite. */
const UNREAD_OK = 0.02;
/** Sub atâtea poze sau luni, „2 din 2 luni sunt în ordine” nu spune nimic. */
const SMALL = { photos: 30, months: 2 };

/** `counts`: câte poze are telefonul în fiecare lună; `null` = nu se știe (se numără acum sau nu s-a putut). */
export function galleryOrder(...from: Parameters<typeof orderSteps>): GalleryOrder {
  const steps = orderSteps(...from);
  for (;;) { const r = steps.next(); if (r.done) return r.value; }
}

/** Aceeași socoteală, pe bucăți: între ele, ecranul poate răspunde (useGalleryOrder). */
function* orderSteps(photos: readonly PhotoView[], counts: Map<number, number> | null, later: ReadonlySet<string> = new Set(), now = Date.now()): Generator<void, GalleryOrder> {
  const current = monthStart(now);
  const rows = buildCoverage(counts ?? new Map(), photos);
  yield;
  const open = openMonths(photos);
  yield;
  // Un afiș sau o felicitare primită nu ține locul lunii, dacă luna are și poze ale omului.
  const covers = new Map<number, { photo: PhotoView; own: boolean }>();
  let n = 0;
  for (const p of photos) {
    if (++n % SLICE === 0) yield;
    if (p.aside) continue;
    const m = monthStart(photoTime(p)), best = covers.get(m);
    if (best?.own && !betterCover(p, best.photo)) continue;
    const own = !p.poster && ownPhoto(p);
    if (!best || own || (!best.own && betterCover(p, best.photo))) covers.set(m, { photo: p, own });
  }
  let total = 0, unread = 0, unreadPast = 0;
  for (const r of rows) {
    total += r.inGallery;
    unread += r.inGallery - r.seen;
    if (r.start < current) unreadPast += r.inGallery - r.seen;
  }
  const { done, count } = monthsInOrder(rows, photos, now, open);
  const sure = counts !== null && unreadPast <= total * UNREAD_OK && count >= SMALL.months && total >= SMALL.photos;
  const years = new Map<number, OrderYear>();
  for (const r of [...rows].reverse()) {
    const ask = open.get(r.start)?.length ?? 0;
    const state: MonthState = ask ? 'open' : !r.seen ? 'unread' : r.seen < r.inGallery ? 'part' : r.start >= current ? 'now' : sure ? 'done' : 'seen';
    const year = new Date(r.start).getFullYear();
    const y = years.get(year) ?? { year, months: [], done: 0, past: 0 };
    y.months.push({ start: r.start, total: r.inGallery, ask, state, cover: covers.get(r.start)?.photo });
    if (r.start < current) { y.past++; if (state === 'done') y.done++; }
    years.set(year, y);
  }
  // Amânate azi cu „Revin mâine”: luna rămâne deschisă pe hartă, dar nu se mai cere azi.
  const asks = [...open].filter(([m]) => m < current).map(([start, l]) => ({ start, ask: l.filter(p => !later.has(p.id)).length })).filter(m => m.ask > 0).sort((a, b) => b.start - a.start);
  return { years: [...years.values()].reverse(), done, count, sure, total, unread: counts === null ? -1 : unread, next: asks.find(m => m.ask >= MINUTE_MIN) ?? asks[0] ?? null };
}

/** Până la atâtea poze, socoteala stă într-un cadru; peste, se face pe bucăți. */
const SLICE = 4000;
/** `null` = prima socoteală a unei galerii mari e în lucru; după aceea rămâne cea veche până vine cea nouă. */
export function useGalleryOrder(photos: readonly PhotoView[], counts: Map<number, number> | null, later: ReadonlySet<string>): GalleryOrder | null {
  const small = photos.length <= SLICE;
  const whole = useMemo(() => (small ? galleryOrder(photos, counts, later) : null), [small, photos, counts, later]);
  const [sliced, setSliced] = useState<GalleryOrder | null>(null);
  useEffect(() => {
    if (small) return;
    let alive = true;
    void (async () => {
      const steps = orderSteps(photos, counts, later);
      for (;;) {
        const r = steps.next();
        if (r.done) { setSliced(r.value); return; }
        await yieldToUi();
        if (!alive) return;
      }
    })();
    return () => { alive = false; };
  }, [small, photos, counts, later]);
  return small ? whole : sliced;
}

/** Ce a pus AI-ul la locul lui fără să întrebe: doar hotărârile rămase ale lui, nu și cele schimbate de om. */
export function doneByAi(photos: readonly PhotoView[]): { kept: number; dropped: number; aside: number } {
  const out = { kept: 0, dropped: 0, aside: 0 };
  for (const p of photos) {
    if (p.aside) out.aside++;
    else if (p.aiDecided === true && p.status === 'selected') out.kept++;
    else if (p.aiDecided === true && p.status === 'rejected') out.dropped++;
  }
  return out;
}

export type OrderStep = 'reading' | 'read' | 'month' | 'path' | 'waiting' | 'none';
/** Cât e necitit din galerie ca să fie primul lucru de făcut, înaintea oricărei luni. */
const UNREAD_FIRST = 0.2;

/**
 * Un singur lucru de făcut, în ordinea asta: galeria citită, o lună veche, pozele aproape la fel și ce poate pleca
 * (`path`, CleanPath.tsx), ce a rămas nehotărât din luna de acum.
 */
export function orderStep(o: Pick<GalleryOrder, 'next' | 'total' | 'unread' | 'sure'>, s: { reading: boolean; sampleOnly: boolean; path: boolean; waiting: boolean }): OrderStep {
  if (s.reading) return 'reading';
  if (s.sampleOnly || o.unread > o.total * UNREAD_FIRST) return 'read';
  if (o.next) return 'month';
  if (s.path) return 'path';
  if (s.waiting) return 'waiting';
  return o.unread > o.total * UNREAD_OK ? 'read' : 'none';
}
