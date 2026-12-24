import { createContext, useContext, useMemo, useRef, useSyncExternalStore } from 'react';
import { useStore, type PhotoView } from '../state/store';
import { useArchive } from './archive';
import { useLx } from './lxStore';
import { photoTime } from './days';
import { analysisPool } from '../core/workerPool';

/**
 * lumin/useLxPhotos.ts
 * Pozele pe care le arată Cherrypic: toate, mai puțin cele ascunse în „Poze
 * private” (dosarul privat, cu PIN). Ele nu apar pe Azi, în Galerie, în
 * momente, în curățenie sau pe widget — doar în ecranul lor, după PIN.
 */
/**
 * Lista de poze, cum ajunge la ecrane. În timpul citirii galeriei, lista crește cu
 * fiecare poză analizată, iar fiecare creștere redesena Azi, Galeria și tot ce
 * numără poze — pe o galerie de peste o mie, ecranul rămânea blocat secunde întregi
 * (văzut în înregistrare: galeria înghețată, „Nu azi” fără răspuns). Acum, cât se
 * citește, pozele NOI ajung pe ecran cel mult o dată la două secunde; o decizie a
 * omului (aceeași listă, alt status) trece pe loc, ca butonul să răspundă imediat.
 */
/** Se vede ecranul acesta acum? Filele îl pun pe `false` cât sunt ascunse; în afara lor e `true`. */
export const PaneActive = createContext(true);
/** Filtrul pe dată al Galeriei (lumin/galleryWhen.ts): doar în ecranele din interiorul ei. */
export const PhotoRange = createContext<[number, number] | null>(null);

const THROTTLE_MS = 2000;
let live = useStore.getState().photos;
let shown = live;
let lastFlush = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function reading(): boolean {
  const s = useStore.getState();
  return !!useLx.getState().reader || s.supervisorImporting || (!!s.progress && s.progress.phase !== 'finalizat');
}
function flush(): void {
  if (timer) { clearTimeout(timer); timer = null; }
  if (shown === live) return;
  shown = live;
  lastFlush = Date.now();
  for (const l of listeners) l();
}
/** O galerie mare: fiecare listă nouă costă Azi sute de ms pe un telefon mediu. */
const LARGE = 3000;
/** Atât după ultima atingere, o schimbare e socotită răspunsul la ea și trece pe loc. */
const OWN_TOUCH_MS = 1500;
/** Cât așteaptă o schimbare pe care omul n-a cerut-o el acum (la o galerie mare). */
const SETTLE_MS = 1200;
/**
 * Ce hotărăște dacă o schimbare trece pe loc: exportat pentru teste. `quiet` = galerie mare și omul n-a
 * atins nimic: la pornire, completările din fundal (oameni fără față, note, momente) schimbau lista de
 * 5–6 ori la rând, iar Azi se recalcula întreg de fiecare dată, blocând ecranul (măsurat la 20.000).
 */
export function passesNow(busy: boolean, sameLength: boolean, sinceFlush: number, quiet = false): boolean {
  if (quiet) return sinceFlush >= SETTLE_MS;
  return !busy || sameLength || sinceFlush >= THROTTLE_MS;
}
useStore.subscribe(s => {
  if (s.photos === live) return;
  live = s.photos;
  const since = Date.now() - lastFlush;
  // Prima listă (galeria abia citită din bază) apare mereu pe loc.
  const quiet = shown.length >= LARGE && analysisPool.msSinceTouch() > OWN_TOUCH_MS;
  if (passesNow(reading(), live.length === shown.length, since, quiet)) flush();
  else if (!timer) timer = setTimeout(flush, Math.max(0, (quiet ? SETTLE_MS : THROTTLE_MS) - since));
});
function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
/** Pozele din magazin, cu ritmul de mai sus. Pentru ecranele care doar le arată. */
export function usePacedPhotos(): PhotoView[] {
  // Un ecran care nu se vede (altă filă, sau fila de sub poza deschisă) rămâne pe lista pe care
  // o avea: nu-și recalculează nimic până nu e arătat din nou. Măsurat pe 1.500 de poze: o
  // atingere pe „Nu azi” ținea ecranul 200–300 ms, fiindcă toate cele patru file se refăceau.
  const active = useContext(PaneActive);
  const frozen = useRef(shown);
  if (active) frozen.current = shown;
  return useSyncExternalStore(subscribe, () => (active ? shown : frozen.current));
}

export function useLxPhotos(): PhotoView[] {
  const photos = usePacedPhotos();
  const collections = useStore(s => s.collections);
  const archived = useArchive(s => s.ids);
  const range = useContext(PhotoRange);
  return useMemo(() => {
    const list = hide(photos, collections, archived);
    if (!range) return list;
    // Aceeași dată după care Galeria pune poza în lună (fără dată în fișier: ziua importului);
    // altfel o poză văzută la „Decembrie” dispărea la „Luna asta”.
    return list.filter(p => { const t = photoTime(p); return t >= range[0] && t < range[1]; });
  }, [photos, collections, archived, range]);
}

/** Fără „Poze private” și fără Arhivă (lumin/archive.ts). */
function hide(photos: PhotoView[], collections: { isPrivate?: boolean; memberIds: string[] }[], archived: ReadonlySet<string>): PhotoView[] {
  const vault = collections.find(c => c.isPrivate);
  if (!vault?.memberIds.length && archived.size === 0) return photos;
  const hidden = new Set(vault?.memberIds ?? []);
  return photos.filter(p => !hidden.has(p.id) && !archived.has(p.id));
}

/** La fel, în afara componentelor (widget, notificări, acțiuni din notificare). */
export function visiblePhotos(): PhotoView[] {
  const { photos, collections } = useStore.getState();
  return hide(photos, collections, useArchive.getState().ids);
}
