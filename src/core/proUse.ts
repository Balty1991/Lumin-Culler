/**
 * core/proUse.ts
 * Ce a folosit abonatul din Pro, pe luni: curățeniile mari, pozele hotărâte de „Decid tot”, creațiile
 * scoase fără semnătură și albumele. Se numără doar când s-a întâmplat, pe telefon; nu pleacă nicăieri.
 *
 * Separat de Pilot și de spațiul total eliberat: acelea lucrează și gratuit, iar rezumatul Pro nu are
 * voie să-și treacă în cont ceva ce omul avea oricum.
 */
import { isPremium } from './entitlement';
import { monthKey } from './freedSpace';

const KEY = 'v38.pro.use';
const KEEP_MONTHS = 14;
export interface ProUse { cleanups: number; cleanedPhotos: number; decided: number; creations: number; albums: number; monthAlbums: number }
const ZERO: ProUse = { cleanups: 0, cleanedPhotos: 0, decided: 0, creations: 0, albums: 0, monthAlbums: 0 };

function readAll(): Record<string, Partial<ProUse>> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Partial<ProUse>>;
    return v && typeof v === 'object' ? v : {};
  } catch { return {}; }
}

export function noteProUse(what: Partial<ProUse>, now = Date.now()): void {
  if (!isPremium()) return;
  const all = readAll();
  const k = monthKey(now);
  const cur = { ...ZERO, ...all[k] };
  for (const f of Object.keys(ZERO) as (keyof ProUse)[]) cur[f] = Math.max(0, cur[f] + (what[f] ?? 0));
  all[k] = cur;
  const keep = Object.keys(all).sort().slice(-KEEP_MONTHS);
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keep.map(m => [m, all[m]])))); } catch { /* fără stocare */ }
}

export function readProUse(at = Date.now()): ProUse {
  return { ...ZERO, ...readAll()[monthKey(at)] };
}

export function hasProUse(u: ProUse): boolean {
  return u.cleanups + u.decided + u.creations + u.albums + u.monthAlbums > 0;
}
