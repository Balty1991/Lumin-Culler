/**
 * state/lastTrash.ts
 * Ultimele poze mutate în coșul galeriei, ca să poată fi puse înapoi cu
 * „Anulează” câteva secunde (vezi lumin/UndoBar.tsx). Doar în memorie.
 */
export type LastTrash = {
  uris: string[]; at: number; kind: 'photo' | 'video';
  /** Mesajul obișnuit al aceleiași ștergeri: bara cu „Anulează” îl înlocuiește, nu se arată amândouă. */
  notice?: string;
  /** Ce mai e de spus pe scurt (favorite rămase, poze sărite). */
  extra?: string;
};
type Listener = (t: LastTrash | null) => void;
let last: LastTrash | null = null;
const listeners = new Set<Listener>();

/** `kind`: clipurile au alte texte în bara de anulare (nu „poze”, nu „le recitesc”). */
export function setLastTrash(uris: string[], kind: 'photo' | 'video' = 'photo'): void {
  last = uris.length ? { uris, at: Date.now(), kind } : null;
  listeners.forEach(l => l(last));
}
export function noteLastTrash(notice: string, extra = ''): void {
  if (!last) return;
  last = { ...last, notice, extra: extra.trim() || undefined };
  listeners.forEach(l => l(last));
}
export function clearLastTrash(): void { setLastTrash([]); }
export function onLastTrash(l: Listener): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

/**
 * Verificarea dinainte: când pleacă mai mult de câteva poze deodată, interfața
 * (lumin/TrashPreview.tsx) arată exemple și cere „Da”. Fără gardă înregistrată
 * (teste, vechea interfață), ștergerea merge ca înainte.
 */
/**
 * Răspunsul: `false` = nu atinge nimic; `true` = pleacă toate; `{ keep }` = pleacă toate în afară
 * de acestea (omul a atins o poză în previzualizare ca s-o păstreze).
 */
export type TrashVerdict = boolean | { keep: string[] };
/** `always`: previzualizarea se arată și sub prag (ideile din flux, val 9 Y3-2). */
export type TrashGuardOpts = { always?: boolean };
type Guard = (ids: string[], opts?: TrashGuardOpts) => Promise<TrashVerdict>;
let guard: Guard | null = null;
export function setTrashGuard(g: Guard | null): void { guard = g; }
export async function passTrashGuard(ids: string[], opts?: TrashGuardOpts): Promise<TrashVerdict> {
  return guard ? guard(ids, opts) : true;
}

/**
 * Cât omul e pe drumul curățeniei (sau se uită la rezultat), oferta de după curățenie așteaptă:
 * altfel se deschidea între doi pași ori peste „Ai eliberat 1,2 GB”.
 */
let offerHeld = false;
export function holdCleanupOffer(on: boolean): void { offerHeld = on; }
export function cleanupOfferHeld(): boolean { return offerHeld; }
