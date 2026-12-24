import type { PhotoView } from '../state/store';
import { photoTime } from './days';

/**
 * lumin/seriesIndex.ts
 * Cadrele fiecărei serii, dintr-o singură trecere prin galerie, ținute cât lista de poze e aceeași. În sortare,
 * după fiecare alegere se reciteau toate seriile din galerie (cu cadrul cel mai bun al fiecăreia) și toată lista
 * pentru fiecare poză din pachet, ca să se scrie motivul uneia singure.
 */
const cache = new WeakMap<readonly PhotoView[], Map<string, PhotoView[]>>();
const NONE: PhotoView[] = [];

function indexOf(photos: readonly PhotoView[]): Map<string, PhotoView[]> {
  let map = cache.get(photos);
  if (!map) {
    map = new Map();
    for (const p of photos) {
      if (!p.groupId || p.aside) continue;
      const g = map.get(p.groupId);
      if (g) g.push(p); else map.set(p.groupId, [p]);
    }
    cache.set(photos, map);
  }
  return map;
}

/** Cadrele seriei, în ordinea din galerie. */
export function membersOf(photos: readonly PhotoView[], groupId: string): readonly PhotoView[] {
  return indexOf(photos).get(groupId) ?? NONE;
}
/** Cadrele seriei, în ordinea în care au fost făcute. */
export function framesOf(photos: readonly PhotoView[], groupId: string): PhotoView[] {
  return [...membersOf(photos, groupId)].sort((a, b) => photoTime(a) - photoTime(b) || (a.id < b.id ? -1 : 1));
}

/** Un dicționar care își calculează valoarea abia când e întrebat, o dată pe cheie. */
export function lazyMap<V>(make: (key: string) => V | undefined): Pick<ReadonlyMap<string, V>, 'get'> {
  const seen = new Map<string, V | undefined>();
  return { get: key => { if (!seen.has(key)) seen.set(key, make(key)); return seen.get(key); } };
}
