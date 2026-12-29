import { createContext, startTransition, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useStore, type PhotoView } from '../state/store';
import { useArchive } from './archive';
import { useLx } from './lxStore';
import { photoTime } from './days';
import { holdBackground } from './heldPhotos';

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
/**
 * `true` cât fila e acoperită de sortare, de poza mare sau de o poveste, și încă un desen după închidere.
 * La 30.000 de poze, fila de dedesubt își refăcea toate cifrele înainte ca sortarea să dispară: „X” părea
 * mort peste o secundă. Acum întâi se închide, apoi se recalculează (cu aceleași rezultate).
 */
export function useCovered(open: boolean): boolean {
  const held = useRef(open);
  if (open) held.current = true;
  const [, uncover] = useState(0);
  useEffect(() => {
    if (open || !held.current) return;
    let timer = 0;
    const go = () => { timer = window.setTimeout(() => { held.current = false; startTransition(() => uncover(n => n + 1)); }, 0); };
    // Cu aplicația ascunsă nu se desenează nimic, deci n-are ce aștepta.
    const frame = document.visibilityState === 'visible' ? requestAnimationFrame(go) : (go(), 0);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(timer); };
  }, [open]);
  return held.current;
}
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
function show(next: PhotoView[]): void {
  if (shown === next) return;
  shown = next;
  lastFlush = Date.now();
  for (const l of listeners) l();
}
function flush(): void {
  if (timer) { clearTimeout(timer); timer = null; }
  show(live);
}
/** Ce hotărăște dacă o schimbare trece pe loc cât se citește galeria: exportat pentru teste. */
export function passesNow(busy: boolean, sameLength: boolean, sinceFlush: number): boolean {
  return !busy || sameLength || sinceFlush >= THROTTLE_MS;
}
/** Atât după o apăsare, ce se schimbă e socotit răspunsul la ea. Derularea nu e apăsare. */
const OWN_TAP_MS = 4000;
let tappedAt = -Infinity;
if (typeof window !== 'undefined') {
  window.addEventListener('click', () => { tappedAt = Date.now(); }, { capture: true, passive: true });
  // Plecat din aplicație: la întoarcere, totul e la zi.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') flush(); });
}
/** Tot ce aștepta ajunge pe ecran: omul a cerut-o anume (reanaliza) sau tocmai a schimbat ecranul. */
export const showLatestPhotos = flush;

useStore.subscribe(s => {
  if (s.photos === live) return;
  const prev = live;
  live = s.photos;
  // Cât se citește galeria, omul vede că se lucrează: cifrele cresc, cu ritmul de mai sus.
  if (reading()) {
    const since = Date.now() - lastFlush;
    if (passesNow(true, live.length === shown.length, since)) flush();
    else if (!timer) timer = setTimeout(flush, THROTTLE_MS - since);
    return;
  }
  // Niciun ecran nu le arată încă: nu e nimic de ținut pe loc.
  if (timer || !shown.length || !listeners.size) { flush(); return; }
  show(holdBackground(shown, prev, live, Date.now() - tappedAt < OWN_TAP_MS) as PhotoView[]);
});
/** Legat la primul ecran, nu la încărcarea fișierului: lxStore ajunge, prin autoSort, înapoi aici. */
let watching = false;
function watchScreens(): void {
  if (watching) return;
  watching = true;
  useLx.subscribe((s, p) => {
    if (s.tab !== p.tab || s.galleryView !== p.galleryView || s.openDay !== p.openDay || s.workMode !== p.workMode || s.sampleResult !== p.sampleResult
      || !!s.viewer !== !!p.viewer || !!s.sortIds !== !!p.sortIds || !!s.story !== !!p.story || !!s.monthAlbum !== !!p.monthAlbum || !!s.kidStory !== !!p.kidStory || (!s.reader && !!p.reader)) flush();
  });
}
function subscribe(cb: () => void): () => void {
  watchScreens();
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

const NONE: PhotoView[] = [];
/** Ce ascunde `hide`: citit, dar nevăzut pe ecrane. Se scade din ce are telefonul, altfel ar părea poze necitite (coverage.ts). */
export function useTuckedPhotos(): PhotoView[] {
  const photos = usePacedPhotos();
  const vault = useStore(s => s.collections).find(c => c.isPrivate)?.memberIds;
  const archived = useArchive(s => s.ids);
  return useMemo(() => {
    if (!vault?.length && !archived.size) return NONE;
    const ids = new Set(vault);
    return photos.filter(p => p.mediaUri && (ids.has(p.id) || archived.has(p.id)));
  }, [photos, vault, archived]);
}

/** La fel, în afara componentelor (widget, notificări, acțiuni din notificare). */
export function visiblePhotos(): PhotoView[] {
  const { photos, collections } = useStore.getState();
  return hide(photos, collections, useArchive.getState().ids);
}
