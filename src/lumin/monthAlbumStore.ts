import { db, type AlbumRecord } from '../core/db';
import { intlTag } from '../i18n';
import { useStore, type PhotoView } from '../state/store';
import { withoutHidden } from './hiddenPeople';
import { useLx } from './lxStore';
import { albumRange, albumView, albumWeek, ALBUM_MIN, draftAlbum, draftMonths, fits, frozen, monthBack, monthRange, samePages, viewIds, type Shape, type Shapes } from './monthAlbum';
import { spanTitle } from './monthAlbumText';
import { readBirthdays } from './birthdays';
import type { AlbumFacts } from './monthAlbumText';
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

/** Formele și amprentele pozelor, din bază: o citire, doar pentru pozele care contează. */
export async function readShapes(ids: readonly string[]): Promise<Shapes> {
  const out = new Map<string, Shape>();
  try {
    for (const r of await db.photos.bulkGet([...ids])) if (r) out.set(r.id, { ar: r.width > 0 && r.height > 0 ? r.width / r.height : 1, ...(r.dHash ? { hash: r.dHash } : {}) });
  } catch { /* bază ocupată: albumul se face și fără ele */ }
  return out;
}

/** Ciorna, cu tot ce trebuie știut din bază: formele pozelor și ce a fost deja în albumele de dinainte. */
async function draft(id: string, now: number, prev?: AlbumRecord): Promise<AlbumRecord | null> {
  const photos = albumPhotos(), range = albumRange({ id, from: monthBack(id, 2) });
  const near = photos.filter(p => fits(p, range));
  if (near.length < ALBUM_MIN) return null;
  const before = await db.albums.bulkGet([monthBack(id, 1), monthBack(id, 2)]).catch(() => []);
  const used = new Set(before.flatMap(a => a?.pages.flatMap(p => p.photoIds) ?? []));
  return draftAlbum(near, id, from => spanTitle(id, from, useStore.getState().locale), now, prev, { shapes: await readShapes(near.map(p => p.id)), used });
}

/** Ce se știe sigur despre pozele din album: zile de naștere scrise, premiere confirmate, răspunsuri scrise de om. */
export async function readAlbumFacts(): Promise<AlbumFacts> {
  const names = new Map(useStore.getState().persons.map(p => [`kid:${p.id}`, p.name]));
  const kids = await db.albums.where('kind').equals('kid').toArray().catch(() => []);
  const out: AlbumFacts = { birthdays: readBirthdays(), firsts: new Map(), said: [] };
  for (const k of kids) {
    const name = names.get(k.id);
    if (!name) continue;
    for (const p of k.pages) {
      if (p.key?.startsWith('f:') && p.photoIds[0]) out.firsts.set(p.photoIds[0], { key: p.key.slice(2), name });
      if (p.key?.startsWith('m:') && p.line?.trim()) out.said.push({ name, month: p.key.slice(2), line: p.line.trim() });
    }
  }
  return out;
}

/** Ciorna unei luni, la zi. Un album schimbat de om sau exportat rămâne neatins. */
export async function monthAlbum(id: string, now = Date.now()): Promise<AlbumRecord | null> {
  const prev = await db.albums.get(id);
  if (prev && frozen(prev)) return prev;
  const next = await draft(id, now, prev);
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
  await syncMonthAlbumNotif({ id: due, count: rec ? viewIds(albumView(rec, albumPhotos())).length : 0, ...(rec?.from ? { span: rec.title } : {}) }, now);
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
  const next = await draft(rec.id, now);
  if (!next) return null;
  const out = { ...next, seen: true, ...(rec.cover ? { cover: rec.cover } : {}), ...(rec.unlocked ? { unlocked: true } : {}) };
  await saveAlbum(out);
  return out;
}
