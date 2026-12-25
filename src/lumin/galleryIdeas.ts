import { useEffect, useState } from 'react';
import { yieldToUi } from '../core/yieldToUi';
import type { PhotoView } from '../state/store';
import { inFolder, SMART_FOLDERS } from './smartFolders';

/**
 * lumin/galleryIdeas.ts
 * Propunerile de sub căutarea Galeriei (oamenii tăi, dosarele cu destule poze). Trec prin toată galeria,
 * iar lista se schimbă și din fundal: la 20.000 de poze, fiecare revenire în Galerie le recalcula înainte
 * să se vadă ceva. La o galerie mare se fac pe felii, după ce pozele sunt pe ecran; până atunci rămân
 * cele dinainte.
 */
export interface GalleryIdeas { folders: ReadonlyMap<string, number>; pairs: readonly (readonly [string, string])[]; top: readonly string[] }

function collector() {
  const folders = new Map<string, number>();
  const one = new Map<string, number>();
  const two = new Map<string, number>();
  return {
    add(p: PhotoView): void {
      for (const f of SMART_FOLDERS) if (inFolder(p, f)) folders.set(f.id, (folders.get(f.id) ?? 0) + 1);
      if (!p.personNames.length) return;
      const names = [...new Set(p.personNames)].sort();
      for (const n of names) one.set(n, (one.get(n) ?? 0) + 1);
      for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
        const k = `${names[i]}\u0000${names[j]}`;
        two.set(k, (two.get(k) ?? 0) + 1);
      }
    },
    done(): GalleryIdeas {
      const best = (m: Map<string, number>, n: number) => [...m].filter(e => e[1] >= 2).sort((a, b) => b[1] - a[1]).slice(0, n).map(e => e[0]);
      return { folders, top: best(one, 4), pairs: best(two, 2).map(k => k.split('\u0000') as [string, string]) };
    }
  };
}

const SLICE = 1000;
/** Până la atâtea poze, pe loc: costă câteva milisecunde și rândul nu apare după poze. */
export const IDEAS_AT_ONCE = 2000;
const made = new WeakMap<readonly PhotoView[], GalleryIdeas>();

export function ideasOf(photos: readonly PhotoView[]): GalleryIdeas {
  let r = made.get(photos);
  if (!r) { const c = collector(); for (const p of photos) c.add(p); r = c.done(); made.set(photos, r); }
  return r;
}

/** Aceeași socoteală, pe felii. `null` = lista s-a schimbat între timp. */
export async function ideasInSlices(photos: readonly PhotoView[], alive: () => boolean): Promise<GalleryIdeas | null> {
  const ready = made.get(photos);
  if (ready) return ready;
  const c = collector();
  for (let i = 0; i < photos.length; i += SLICE) {
    await yieldToUi();
    if (!alive()) return null;
    for (let k = i; k < Math.min(photos.length, i + SLICE); k++) c.add(photos[k]);
  }
  const r = c.done();
  made.set(photos, r);
  return r;
}

/** Cât așteaptă felia dintâi: intrarea în filă și desenarea pozelor trec înainte. */
const AFTER_PAINT_MS = 300;

/** `null` = încă nu s-au socotit niciodată. `active` = Galeria e pe ecran. */
export function useGalleryIdeas(photos: readonly PhotoView[], active: boolean): GalleryIdeas | null {
  const now = photos.length <= IDEAS_AT_ONCE ? ideasOf(photos) : made.get(photos) ?? null;
  const [last, setLast] = useState<GalleryIdeas | null>(now);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const timer = window.setTimeout(() => { void ideasInSlices(photos, () => alive).then(r => { if (alive && r) setLast(r); }); }, now ? 0 : AFTER_PAINT_MS);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [photos, active, now]);
  return now ?? last;
}
