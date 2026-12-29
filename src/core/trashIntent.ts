/**
 * core/trashIntent.ts
 * Ce tocmai cerem să plece în coș, scris înainte de fereastra Android. Pe telefoanele cu puțină memorie
 * sistemul poate închide aplicația cât fereastra lui e deschisă: omul apăsa „Permite”, pozele plecau, iar
 * „Șterse recent” nu știa de ele, deci nu le mai putea pune înapoi din aplicație.
 * La pornirea următoare, lumin/gallerySync.ts trece în jurnal ce e chiar în coș.
 */
const KEY = 'cp.trash.pending';

export interface TrashIntent { uris: string[]; at: number }

/** Ștergerea pornită de pagina asta: o ține în seamă store.ts, nu recuperarea. */
let live = false;

export function markTrashIntent(uris: readonly string[], now = Date.now()): void {
  live = true;
  try { localStorage.setItem(KEY, JSON.stringify({ uris, at: now })); } catch { /* fără stocare: ca înainte */ }
}

/** S-a terminat și e în jurnal (sau omul a refuzat). */
export function clearTrashIntent(): void {
  live = false;
  try { localStorage.removeItem(KEY); } catch { /* fără stocare */ }
}

/** Fereastra Android n-a mai răspuns: nu știm dacă pozele au plecat, deci se verifică în coș. */
export function abandonTrashIntent(): void { live = false; }

/** Ce a rămas de verificat; `null` cât ștergerea e în curs sau când nu e nimic. */
export function interruptedTrash(): TrashIntent | null {
  if (live) return null;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as TrashIntent | null;
    return v && Array.isArray(v.uris) && v.uris.length && typeof v.at === 'number' ? v : null;
  } catch { return null; }
}
