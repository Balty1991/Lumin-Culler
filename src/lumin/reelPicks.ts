/**
 * lumin/reelPicks.ts
 * Pozele pentru un Reel / TikTok: cele mai bune păstrate din ultima săptămână (sau
 * din ultima lună, dacă săptămâna are prea puține), puse apoi în ordinea în care
 * au fost făcute — un film are poveste, nu clasament.
 */
import type { PhotoView } from '../state/store';
import { photoTime } from './days';
import { beautyScore } from './beauty';
import { withoutHidden } from './hiddenPeople';

const DAY = 86_400_000;

export function reelPicks(allPhotos: readonly PhotoView[], max = 12, now = Date.now()): string[] {
  const photos = withoutHidden(allPhotos);
  const kept = photos.filter(p => p.status === 'selected' && !p.aside);
  const within = (days: number) => kept.filter(p => photoTime(p) >= now - days * DAY);
  let pool = within(7);
  if (pool.length < 6) pool = within(30);
  if (pool.length < 6) pool = kept;
  return bestForReel(pool, max);
}

/**
 * „Săptămâna ta”, gata făcută pe Creații: cele mai bune poze păstrate din ultimele 7 zile, una din
 * fiecare serie. Doar săptămâna asta (fără pozele vechi aduse ca umplutură); sub 3, nimic.
 */
export function weekPicks(allPhotos: readonly PhotoView[], max = 6, now = Date.now()): string[] {
  const kept = withoutHidden(allPhotos).filter(p => p.status === 'selected' && !p.aside && photoTime(p) >= now - 7 * DAY);
  const ids = bestForReel(kept, max);
  return ids.length >= 3 ? ids : [];
}

/** Cele mai bune `max` dintr-o listă (una din fiecare serie), în ordinea timpului. */
export function bestForReel(pool: readonly PhotoView[], max = 12): string[] {
  const score = (p: PhotoView) => (p.status === 'selected' ? 1 : 0) + beautyScore(p) + (p.faceCount > 0 ? 0.6 : 0) + (p.bestSmile ?? 0);
  // Din serii, o singură poză: altfel Reel-ul arată de trei ori același cadru.
  const seenGroup = new Set<string>();
  const best = [...pool].filter(p => p.status !== 'rejected' && !p.aside).sort((a, b) => score(b) - score(a)).filter(p => {
    if (!p.groupId) return true;
    if (seenGroup.has(p.groupId)) return false;
    seenGroup.add(p.groupId);
    return true;
  }).slice(0, max);
  return best.sort((a, b) => photoTime(a) - photoTime(b)).map(p => p.id);
}
