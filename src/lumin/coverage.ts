import { useEffect, useMemo, useState } from 'react';
import { countGalleryPhotosSince, isNativeMediaLibraryAvailable, readGalleryDateRange } from '../core/nativeMediaLibrary';

/**
 * lumin/coverage.ts
 * Cât din galeria telefonului e sortat. Raportat: „nu știi ce ai sortat și ce
 * nu”. Pe luni: câte poze are galeria în luna aceea, câte a văzut AI-ul și
 * câte mai așteaptă o decizie.
 */
export interface CoveragePhoto {
  capturedAt?: number;
  importedAt: number;
  status: string;
  aside?: string;
}

export interface MonthCoverage {
  start: number;
  end: number;
  inGallery: number;
  seen: number;
  waiting: number;
}

/** Luna fiecărei zile, ținută minte: la 30.000 de poze, câte două date pentru fiecare țineau ecranul pe loc. */
const monthOfDay = new Map<number, { start: number; end: number }>();
export function monthStart(at: number): number {
  const day = Math.floor(at / 86_400_000), known = monthOfDay.get(day);
  // Ziua în care se schimbă luna are poze din amândouă: de aceea se verifică și marginile.
  if (known && at >= known.start && at < known.end) return known.start;
  const d = new Date(at), start = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  monthOfDay.set(day, { start, end: nextMonth(start) });
  return start;
}

function nextMonth(start: number): number {
  const d = new Date(start);
  return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
}

/** Lunile de la cea mai nouă la cea mai veche, cu ce a văzut AI-ul în fiecare. */
export function buildCoverage(galleryCounts: Map<number, number>, photos: readonly CoveragePhoto[]): MonthCoverage[] {
  const seen = new Map<number, { seen: number; waiting: number }>();
  for (const p of photos) {
    const m = monthStart(p.capturedAt ?? p.importedAt);
    const row = seen.get(m) ?? { seen: 0, waiting: 0 };
    row.seen++;
    if (!p.aside && (p.status === 'review' || p.status === 'pending' || p.status === 'candidate')) row.waiting++;
    seen.set(m, row);
  }
  const months = new Set([...galleryCounts.keys(), ...seen.keys()]);
  // Toată galeria citită (raportat: „a apărut 100%, dar situația galeriei arată nesortat”): lunile
  // din galerie se numără după data fișierului, ale noastre după data pozei (EXIF), deci o poză
  // descărcată pe WhatsApp cădea „neatinsă” într-o lună și „în plus” în alta. Cât am citit cel
  // puțin cât are galeria, nicio lună nu mai are poze „neatinse”.
  let inGalleryTotal = 0, seenTotal = 0;
  for (const n of galleryCounts.values()) inGalleryTotal += n;
  for (const r of seen.values()) seenTotal += r.seen;
  const allRead = inGalleryTotal > 0 && seenTotal >= inGalleryTotal * 0.98;
  return [...months].sort((a, b) => b - a).map(start => ({
    start,
    end: nextMonth(start),
    inGallery: allRead ? (seen.get(start)?.seen ?? 0) : Math.max(galleryCounts.get(start) ?? 0, seen.get(start)?.seen ?? 0),
    seen: seen.get(start)?.seen ?? 0,
    waiting: seen.get(start)?.waiting ?? 0
  })).filter(r => r.inGallery > 0);
}

/** Câte poze are galeria în fiecare lună (doar pe telefon; pe web, nimic). */
let cache: { key: number; at: number; counts: Map<number, number> } | null = null;
const CACHE_MS = 60_000;

/** Fără pozele private și cele din arhivă (useTuckedPhotos): ecranele nu le numără la „citite”, deci nici aici. */
export function withoutTucked(counts: Map<number, number>, tucked: readonly { capturedAt?: number; importedAt: number }[]): Map<number, number> {
  if (!tucked.length) return counts;
  const out = new Map(counts);
  for (const p of tucked) { const m = monthStart(p.capturedAt ?? p.importedAt), n = out.get(m); if (n) out.set(m, n - 1); }
  return out;
}

const NO_TUCKED: readonly { importedAt: number }[] = [];
export function useGalleryMonths(refresh: number, tucked: readonly { capturedAt?: number; importedAt: number }[] = NO_TUCKED): Map<number, number> | null {
  const [counts, setCounts] = useState<Map<number, number> | null>(() => (cache && cache.key === refresh ? cache.counts : null));
  useEffect(() => {
    if (!isNativeMediaLibraryAvailable()) { setCounts(new Map()); return; }
    if (cache && cache.key === refresh && Date.now() - cache.at < CACHE_MS) { setCounts(cache.counts); return; }
    let alive = true;
    void (async () => {
      const range = await readGalleryDateRange();
      if (!range.granted || range.earliestMs === undefined) { if (alive) setCounts(new Map()); return; }
      const out = new Map<number, number>();
      // „De la începutul lunii încoace”, apoi diferențe. Ultimii 3 ani, lună cu lună.
      // Mai vechi: un an gol e un singur apel; un an cu poze se umple lună cu lună,
      // ca procentul și „Sortează tot” să vadă toată galeria, nu doar 36 de luni.
      let start = monthStart(Date.now());
      const oldest = monthStart(range.earliestMs);
      let after = 0;
      let steps = 0;
      while (start >= oldest && steps < 180) {
        if (steps >= 36) {
          const back = new Date(start);
          const chunkStart = Math.max(oldest, new Date(back.getFullYear(), back.getMonth() - 11, 1).getTime());
          const probe = await countGalleryPhotosSince(chunkStart);
          if (!probe.granted) break;
          if (probe.count - after <= 0) {
            after = probe.count;
            if (chunkStart <= oldest) break;
            start = monthStart(chunkStart - 1);
            steps += 12;
            continue;
          }
          while (start >= chunkStart && steps < 180) {
            const since = await countGalleryPhotosSince(start);
            if (!since.granted) break;
            out.set(start, Math.max(0, since.count - after));
            after = since.count;
            steps++;
            if (start <= oldest) { start = oldest - 1; break; }
            start = monthStart(start - 1);
          }
          continue;
        }
        const since = await countGalleryPhotosSince(start);
        if (!since.granted) break;
        out.set(start, Math.max(0, since.count - after));
        after = since.count;
        steps++;
        if (start <= oldest) break;
        start = monthStart(start - 1);
      }
      cache = { key: refresh, at: Date.now(), counts: out };
      if (alive) setCounts(out);
    })().catch(() => { if (alive) setCounts(new Map()); });
    return () => { alive = false; };
  }, [refresh]);
  return useMemo(() => counts && withoutTucked(counts, tucked), [counts, tucked]);
}
