/**
 * core/trashedList.ts
 * Ce arată „Șterse recent”: jurnalul Cherrypic (ce a mutat aplicația în coș), intersectat cu
 * coșul Android când se poate citi. Funcție pură, extrasă din lumin/RecentlyTrashed.tsx.
 *
 * Clipurile (val 9, Y3-3): interogarea nativă a coșului citește doar pozele, deci un clip
 * lipsește mereu din ea — absența lui nu înseamnă „pus înapoi”. Clipurile se judecă doar după
 * vârstă (30 de zile, cât ține și jurnalul) și nu se șterg niciodată din jurnal din cauza asta.
 */
import type { TrashedRecord } from './db';

export const TRASHED_WINDOW_MS = 30 * 86_400_000;

export interface TrashedItem {
  uri: string;
  at: number;
  kind?: 'video';
  nativeThumb?: string;
  thumb?: Blob;
}

export function combineTrashed(
  mine: readonly TrashedRecord[],
  native: readonly { uri: string; thumb?: string }[],
  now: number,
  /** Lista coșului e întreagă: doar atunci absența din ea înseamnă „pus înapoi” (val 15, C-1). */
  nativeComplete = true
): { items: TrashedItem[]; purgeUris: string[] } {
  const nativeBy = new Map(native.map(n => [n.uri, n]));
  const since = now - TRASHED_WINDOW_MS;
  const items: TrashedItem[] = [];
  const purgeUris: string[] = [];
  for (const m of mine) {
    if (m.kind === 'video') {
      if (m.at >= since) items.push({ uri: m.uri, at: m.at, kind: 'video', thumb: m.thumb });
      continue;
    }
    const n = nativeBy.get(m.uri);
    if (native.length) {
      // Pus înapoi sau golit de Android: nu apare, iar rândul iese din jurnal.
      if (!n) {
        // Listă trunchiată: absența nu dovedește nimic — rândul rămâne cât e în fereastra de 30 de zile.
        if (nativeComplete) { purgeUris.push(m.uri); continue; }
        if (m.at < since) continue;
      }
    } else if (m.at < since) {
      continue;
    }
    items.push({ uri: m.uri, at: m.at, nativeThumb: n?.thumb, thumb: m.thumb });
  }
  items.sort((a, b) => b.at - a.at);
  return { items, purgeUris };
}
