/**
 * lumin/readFindings.ts
 * Ce se spune în timpul citirii: cât e gata și ce s-a găsit sigur până acum. Raportat cu filmare: bara
 * stătea ~8 s la „150 din 150, 100%”, iar cifrele scădeau („4 dubluri” → nimic, „ochi închiși” 4 → 3 → 2),
 * fiindcă numărau verdicte provizorii. Aici intră doar pozele cu analiza completă și seriile hotărâte.
 */
import type { PhotoView } from '../state/store';
import { selectBlinks, selectBlurry } from '../state/batchOps';
import { seriesExtras } from './LumiFeed';

export interface ReadFindings { ids: ReadonlySet<string>; faces: number; series: number; blurry: number; blinks: number }
export const NO_FINDINGS: ReadFindings = { ids: new Set(), faces: 0, series: 0, blurry: 0, blinks: 0 };

/** Adaugă pozele unui lot terminat. Ce s-a numărat o dată nu se mai scade: era măsurat, nu ghicit. */
export function addFindings(prev: ReadFindings, photos: readonly PhotoView[], lot: ReadonlySet<string>): ReadFindings {
  const ids = new Set(prev.ids);
  for (const id of lot) ids.add(id);
  if (ids.size === prev.ids.size) return prev;
  const sure = photos.filter(p => ids.has(p.id) && !p.aside);
  // `faces` = poze cu oameni, nu fețe adunate: „168 fețe” se citea ca 168 de oameni diferiți (raportat).
  const fresh = (p: PhotoView) => !prev.ids.has(p.id);
  return {
    ids,
    faces: prev.faces + sure.filter(p => fresh(p) && p.faceCount > 0).length,
    series: Math.max(prev.series, seriesExtras(sure).extras.length),
    blurry: prev.blurry + selectBlurry(sure).filter(fresh).length,
    blinks: prev.blinks + selectBlinks(sure).filter(fresh).length
  };
}

/** Partea din bară pentru verdicte (fețe, ochi, serii): cea mai grea jumătate, și vine după citirea rapidă. */
const VERDICTS_SHARE = 0.5;

/** Procentul arătat: 100 abia când rezultatul chiar e gata. `ready` = partea de poze cu verdictul final. */
export function readPct(r: { done: number; total: number; ready?: number }): number {
  if (!r.total) return 0;
  const read = Math.min(1, r.done / r.total);
  const part = r.ready === undefined ? read : read * (1 - VERDICTS_SHARE) + Math.min(1, r.ready) * VERDICTS_SHARE;
  return Math.min(99, Math.floor(part * 100));
}

/** Cât din lot e făcut, din faza importului. Analizele complete ale seriilor sunt cam jumătate din muncă. */
export function lotShare(p: { phase: string; done: number; total: number; upgradesDone?: number; upgradesTotal?: number }, firstLook: boolean): number {
  if (!p.total) return 0;
  const read = Math.min(1, p.done / p.total);
  if (firstLook) return read;
  return p.upgradesTotal ? 0.5 * read + 0.5 * Math.min(1, (p.upgradesDone ?? 0) / p.upgradesTotal) : 0.5 * read;
}
