import { useStore } from '../state/store';
import { missingNativePhotos, trashedNativeList, type MovedPhoto } from '../core/nativeMediaLibrary';
import { clearTrashIntent, interruptedTrash } from '../core/trashIntent';
import { db } from '../core/db';
import { t } from '../i18n';

/**
 * lumin/gallerySync.ts
 * Ce ștergi din Galeria telefonului (sau din altă aplicație) dispare și din Cherrypic: la
 * pornire, la fiecare întoarcere în aplicație și când o ștergere eșuează. Raportat: „am șters
 * o poză din Galerie, dar în aplicație încă apare și nu o pot șterge”.
 */
let running = false;
let lastRun = 0;
/** Pozele văzute lipsă la o verificare: uitate abia dacă lipsesc și la următoarea (aici: id → când). */
const suspect = new Map<string, number>();
/** Cât așteaptă a doua verificare; o listare trecător incompletă (raportat pe emulator: toate cele
 *  8 poze uitate dintr-o dată) nu ține atât, o ștergere reală da. */
export const CONFIRM_MS = 8_000;
let recheck: ReturnType<typeof setTimeout> | null = null;

/**
 * O mutare în coș întreruptă (aplicația închisă cât fereastra Android era deschisă): ce a plecat totuși
 * intră în „Șterse recent”, cu miniatura ei, înainte ca poza să fie uitată mai jos.
 */
async function settleInterruptedTrash(): Promise<void> {
  const left = interruptedTrash();
  if (!left) return;
  const { photos: inTrash, complete } = await trashedNativeList();
  if (!complete) return; // coșul nu s-a putut citi: data viitoare
  const gone = new Set(inTrash.map(p => p.uri));
  const uris = left.uris.filter(u => gone.has(u));
  if (uris.length) {
    const byUri = new Map(useStore.getState().photos.map(p => [p.mediaUri, p]));
    const thumbs = await db.thumbnails.bulkGet(uris.map(u => byUri.get(u)?.id ?? ''));
    await db.trashed.bulkPut(uris.map((uri, k) => ({ uri, at: left.at, capturedAt: byUri.get(uri)?.capturedAt, thumb: thumbs[k]?.blob, bytes: byUri.get(uri)?.sizeBytes })));
  }
  clearTrashIntent();
}

/** Cardul SD s-a întors, iar galeria i-a dat pozei alt număr: aceeași poză, cu tot ce a hotărât omul despre ea. */
async function relink(moved: readonly MovedPhoto[]): Promise<void> {
  const photos = useStore.getState().photos;
  const at = new Map(photos.map(p => [p.mediaUri, p.id]));
  const to = new Map<string, string>();
  for (const m of moved) {
    // Citită între timp ca poză nouă: două rânduri pentru același fișier ar putea șterge unul poza păstrată de celălalt.
    const id = at.get(m.from);
    if (id && !at.has(m.to)) to.set(id, m.to);
  }
  if (!to.size) return;
  await db.transaction('rw', db.photos, async () => { for (const [id, mediaUri] of to) await db.photos.update(id, { mediaUri }); });
  useStore.setState(s => ({ photos: s.photos.map(p => (to.has(p.id) ? { ...p, mediaUri: to.get(p.id) } : p)) }));
}

export async function syncGalleryDeletions(onlyIds?: string[]): Promise<number> {
  if (running) return 0;
  running = true;
  try {
    await settleInterruptedTrash().catch(() => undefined);
    const st = useStore.getState();
    const only = onlyIds ? new Set(onlyIds) : null;
    const list = st.photos.filter(p => p.mediaUri && (!only || only.has(p.id)));
    if (!list.length) return 0;
    const missing = new Set(await missingNativePhotos(list.map(p => p.mediaUri!), relink));
    if (!missing.size) return 0;
    const ids = list.filter(p => missing.has(p.mediaUri!)).map(p => p.id);
    // Plasă de siguranță: dacă „lipsește” aproape toată galeria, e o problemă de permisiune,
    // nu o ștergere — nu scoatem nimic.
    if (!only && ids.length > Math.max(20, list.length * 0.5)) return 0;
    // A doua confirmare: fără ea, o singură listare incompletă scotea din evidență până la 20 de poze
    // (cu deciziile omului despre ele). După o ștergere eșuată (onlyIds) știm deja că poza e căutată.
    const now = Date.now();
    const confirmed = only ? ids : ids.filter(id => { const at = suspect.get(id); return at !== undefined && now - at >= CONFIRM_MS; });
    for (const id of [...suspect.keys()]) if (!ids.includes(id)) suspect.delete(id);
    for (const id of ids) if (!suspect.has(id)) suspect.set(id, now);
    if (confirmed.length < ids.length && !recheck) {
      recheck = setTimeout(() => { recheck = null; void syncGalleryDeletions(); }, CONFIRM_MS + 500);
    }
    if (!confirmed.length) return 0;
    for (const id of confirmed) suspect.delete(id);
    const n = await st.forgetGonePhotos(confirmed);
    if (n > 0) st.setNotice(t(st.locale, n === 1 ? 'lx.sync.goneOne' : 'lx.sync.gone', { count: n }));
    return n;
  } finally {
    running = false;
    lastRun = Date.now();
  }
}

/** La întoarcerea în aplicație, cel mult o dată la 20 de secunde. */
export function watchGalleryDeletions(): () => void {
  const onShow = () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastRun < 20_000) return;
    void syncGalleryDeletions();
  };
  document.addEventListener('visibilitychange', onShow);
  window.addEventListener('focus', onShow);
  void syncGalleryDeletions();
  return () => { document.removeEventListener('visibilitychange', onShow); window.removeEventListener('focus', onShow); };
}
