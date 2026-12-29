import { pilotMayTouch, planUnsure, type PilotRules } from '../core/pilot';
import type { PhotoView } from '../state/store';
import type { MonthCoverage } from './coverage';
import { monthStart } from './coverage';
import { openMonths } from './minuteBatch';
import { membersOf } from './seriesIndex';

/**
 * lumin/pastMonth.ts
 * „Iulie 2023 e gata. Mai ai 14 luni.”: unde a rămas o lună după întrebări și cum se închide. Restul lunii îl pune în
 * ordine AI-ul, la cererea omului: la „Nu păstrez” merge doar ce dovedesc alegerile lui de până acum (aceleași praguri
 * ca la Pilot), tot ce e la mijloc se păstrează. O poză cu oameni sau animale nu e scoasă niciodată, iar seriile
 * rămân întrebări: care cadru e cel bun spune omul.
 */
export interface PastMonth {
  /** Câte poze mai sunt de ales în luna asta. */
  open: number;
  /** Câte luni încheiate mai au poze de ales, în afara ei. */
  months: number;
  /** Ce ar face AI-ul cu restul lunii. */
  keep: string[];
  drop: string[];
}

/** `null` = luna de acum: încă se fac poze în ea, deci nu poate fi „gata”. */
export function pastMonth(photos: readonly PhotoView[], month: number, rules: PilotRules, skip: ReadonlySet<string>, now = Date.now()): PastMonth | null {
  const current = monthStart(now);
  if (month >= current) return null;
  const all = openMonths(photos, current);
  const open = all.get(month) ?? [];
  const mine = open.filter(p => pilotMayTouch(p, skip) && !(p.groupId && membersOf(photos, p.groupId).length > 1));
  const drop = new Set(planUnsure(mine, rules, skip).filter(k => k.to === 'rejected').map(k => k.id));
  return { open: open.length, months: all.size - Number(all.has(month)), keep: mine.filter(p => !drop.has(p.id)).map(p => p.id), drop: [...drop] };
}

/** „În ordine: 12 din 37 de luni”. Doar luni încheiate, citite până la capăt și fără nicio poză de ales. */
export function monthsInOrder(rows: readonly MonthCoverage[], photos: readonly PhotoView[], now = Date.now(), open: ReadonlyMap<number, unknown> = openMonths(photos, monthStart(now))): { done: number; count: number } {
  const current = monthStart(now);
  const past = rows.filter(r => r.start < current);
  return { done: past.filter(r => r.seen >= r.inGallery && !open.has(r.start)).length, count: past.length };
}
