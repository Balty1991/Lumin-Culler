import { db, type AlbumRecord } from '../core/db';
import { intlTag } from '../i18n';
import { useStore, type PhotoView } from '../state/store';
import { withoutHidden } from './hiddenPeople';
import { useLx } from './lxStore';
import { albumView, albumWeek, ALBUM_MIN, draftAlbum, draftMonths, frozen, monthRange, samePages, viewIds } from './monthAlbum';
import { visiblePhotos } from './useLxPhotos';
import { monthAlbumDue, syncMonthAlbumNotif } from './monthAlbumNotif';

/**
 * lumin/monthAlbumStore.ts
 * Albumele lunii în bază: ciorna făcută în liniște, după citire, și ce salvează ecranul.
 */
export const albumPhotos = (): PhotoView[] => withoutHidden(visiblePhotos());

export function monthTitle(id: string, locale: string, year = true): string {
  return new Date(monthRange(id)[0]).toLocaleDateString(intlTag(locale), { month: 'long', ...(year ? { year: 'numeric' } : {}) }).replace(/^./, c => c.toUpperCase());
}

/** Ciorna unei luni, la zi. Un album schimbat de om sau exportat rămâne neatins. */
export async function monthAlbum(id: string, now = Date.now()): Promise<AlbumRecord | null> {
  const prev = await db.albums.get(id);
  if (prev && frozen(prev)) return prev;
  const next = draftAlbum(albumPhotos(), id, monthTitle(id, useStore.getState().locale), now, prev);
  // Nu se șterge nimic: o ciornă care nu se mai poate face rămâne, iar ecranul o arată doar dacă are destule poze.
  if (!next) return null;
  if (prev && samePages(prev, next) && !!prev.seen === !!next.seen) return prev;
  await db.albums.put(next);
  return next;
}

/** La deschiderea aplicației, în liniște: ciorna lunii trecute (și a celei curente, în ultimele două zile). */
export async function ensureMonthAlbum(now = Date.now()): Promise<void> {
  for (const id of draftMonths(now)) await monthAlbum(id, now);
  useLx.getState().setReadyAlbum(await readyMonthAlbum(now));
  // Notificarea „Decembrie e gata”: luna care urmează să fie anunțată, cu câte poze are acum.
  const due = monthAlbumDue(now);
  const rec = await monthAlbum(due, now);
  await syncMonthAlbumNotif({ id: due, count: rec ? viewIds(albumView(rec, albumPhotos())).length : 0 }, now);
}

/** Albumul de arătat pe Azi și în Creații: al lunii trecute, în zilele 1–7, cu destule poze. */
export async function readyMonthAlbum(now = Date.now()): Promise<AlbumRecord | null> {
  if (!albumWeek(now)) return null;
  const rec = await db.albums.get(draftMonths(now)[0]);
  return rec && viewIds(albumView(rec, albumPhotos())).length >= (frozen(rec) ? 1 : ALBUM_MIN) ? rec : null;
}

export async function saveAlbum(rec: AlbumRecord): Promise<void> {
  await db.albums.put(rec);
  const ready = useLx.getState().readyAlbum;
  if (ready?.id === rec.id) useLx.getState().setReadyAlbum(rec);
}

/** Deschis sau închis de pe Azi: rândul nu mai revine. */
export async function markAlbumSeen(id: string): Promise<void> {
  await db.albums.update(id, { seen: true });
  const ready = useLx.getState().readyAlbum;
  if (ready?.id === id) useLx.getState().setReadyAlbum({ ...ready, seen: true });
}

/** Alegerea luată de la capăt, cerută de om: ce a scris și ce a scos se uită, dreptul la export rămâne. */
export async function restartAlbum(rec: AlbumRecord, now = Date.now()): Promise<AlbumRecord | null> {
  const next = draftAlbum(albumPhotos(), rec.id, monthTitle(rec.id, useStore.getState().locale), now);
  if (!next) return null;
  const out = { ...next, seen: true, ...(rec.unlocked ? { unlocked: true } : {}) };
  await saveAlbum(out);
  return out;
}
