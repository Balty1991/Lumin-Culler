import { create } from 'zustand';
import type { PhotoView } from '../state/store';
import { useLx } from './lxStore';
import { photoTime } from './days';

/**
 * lumin/pilotUi.ts
 * Ce ecran al Pilotului Pro e deschis (PilotCheck.tsx, PilotReport.tsx) și drumul spre „Albumul lunii”.
 */
interface PilotUi {
  open: 'check' | 'report' | null;
  /** Un lot anume, din jurnalul AI; fără el, tot ce a hotărât azi. */
  entryId: number | null;
  show: (open: 'check' | 'report', entryId?: number | null) => void;
  close: () => void;
}
export const usePilotUi = create<PilotUi>(set => ({
  open: null,
  entryId: null,
  show: (open, entryId = null) => set({ open, entryId }),
  close: () => set({ open: null, entryId: null })
}));

/** Povestea copilului: se oferă abia când e gata. */
export const KID_STORY_READY = false;

const ALBUM_MIN = 6;
const idOf = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

/** Luna de pus pe copertă: cea trecută, dacă are din ce; altfel cea mai nouă care are. `null` = nicio lună încă. */
export function albumMonth(photos: readonly PhotoView[], now = Date.now()): { id: string; at: number; photos: PhotoView[] } | null {
  const months = new Map<string, PhotoView[]>();
  for (const p of photos) {
    if (p.status !== 'selected' || p.aside || p.facesPending || p.capturedAt === undefined || p.capturedAtExact === false) continue;
    const id = idOf(p.capturedAt), l = months.get(id);
    if (l) l.push(p); else months.set(id, [p]);
  }
  const d = new Date(now), last = idOf(new Date(d.getFullYear(), d.getMonth(), 0).getTime());
  const ok = [...months.keys()].filter(id => months.get(id)!.length >= ALBUM_MIN).sort().reverse();
  const id = ok.includes(last) ? last : ok[0];
  if (!id) return null;
  const list = months.get(id)!;
  return { id, at: photoTime(list[0]), photos: list };
}

/** Deschide „Albumul lunii”. Ecranul lui e făcut separat; fără el, Creațiile. */
export function openMonthAlbum(photos: readonly PhotoView[], now = Date.now()): void {
  const d = new Date(now);
  const id = albumMonth(photos, now)?.id ?? idOf(new Date(d.getFullYear(), d.getMonth(), 0).getTime());
  const open = (useLx.getState() as { openMonthAlbum?: (id: string) => void }).openMonthAlbum;
  if (typeof open === 'function') open(id); else useLx.getState().setTab('brain');
}
