import { db } from '../core/db';
import { unrecordFreed } from '../core/freedSpace';
import { useStore } from '../state/store';
import { readWholeGallery } from './galleryReader';

/**
 * lumin/restored.ts
 * După ce pozele au ieșit din coșul Android. Spațiul lor nu mai e „eliberat”, iar poza pe care omul a vrut-o
 * înapoi rămâne păstrată: recitită ca una nouă, ajungea iar la „Nu păstrez” și pleca la următoarea curățenie.
 */
export async function afterRestore(uris: readonly string[], kind?: 'video'): Promise<void> {
  const rows = await db.trashed.bulkGet([...uris]).catch(() => []);
  for (const r of rows) if (r?.bytes) unrecordFreed(r.bytes, r.at);
  await db.trashed.bulkDelete([...uris]).catch(() => undefined);
  if (kind === 'video') return;
  await readWholeGallery(true);
  await keepRestored(uris);
}

export async function keepRestored(uris: readonly string[]): Promise<void> {
  const back = new Set(uris);
  for (const p of useStore.getState().photos) {
    if (p.mediaUri && back.has(p.mediaUri) && !p.aside && !(p.status === 'selected' && p.aiDecided === false)) await useStore.getState().setStatus(p.id, 'selected', { implicit: true });
  }
}
