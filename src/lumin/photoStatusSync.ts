import { db, type PhotoRecord } from '../core/db';
import { useStore } from '../state/store';

/**
 * lumin/photoStatusSync.ts
 * Aduce în store starea pozelor schimbată direct în bază, din fundal
 * (autonomia, anularea din jurnal). Fără asta, ecranele arătau starea veche
 * până la repornire: pozele trecute de autonomie la „Nu păstrez” nu apăreau
 * acolo, iar „Anulează” părea să nu facă nimic.
 */
export async function syncPhotoStatuses(ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  const rows = await db.photos.bulkGet([...ids]);
  const fresh = new Map<string, { status: PhotoRecord['status']; aiDecided?: boolean }>();
  for (const r of rows) if (r) fresh.set(r.id, { status: r.status, aiDecided: r.aiDecided });
  if (!fresh.size) return;
  useStore.setState(s => ({
    photos: s.photos.map(p => {
      const f = fresh.get(p.id);
      return f ? { ...p, status: f.status, aiDecided: f.aiDecided } : p;
    })
  }));
}
