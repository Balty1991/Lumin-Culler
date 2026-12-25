/**
 * core/seriesVerdict.ts
 * Dintr-o serie rămâne o singură poză: cea cu scorul cel mai mare.
 *
 * Raportat pe telefon: patru poze aproape identice cu fetița în curte și două
 * selfie-uri identice, toate păstrate; din seria de sub copac, trei păstrate și
 * respinsă tocmai cea cu 93. Gruparea doar retrogada la „de verificat” ce era
 * păstrat și nu-l urca niciodată pe cel mai bun, iar „cel mai bun” se alegea
 * după o ierarhie de criterii, nu după scorul pe care îl vede omul.
 *
 * Regula de acum, pe pozele hotărâte de motor (nu atinge ce a decis omul):
 * - cea cu scorul cel mai mare e păstrată (sau de verificat, dacă scorul ei e
 *   sub pragul de respingere: nu se aruncă tot momentul, dar nici nu se laudă);
 * - celelalte sunt respinse.
 * Egalitățile se rup după alegerea grupării (`preferredId`), apoi după id.
 *
 * Două excepții, fiindcă într-o rafală scorul diferă adesea din zgomot:
 * - un cadru cu cusur numit (ochii închiși, mișcat, subiectul neclar) nu
 *   păstrează momentul când un cadru curat are scorul cel mult FLAW_MARGIN
 *   mai mic — altfel câștiga seria cel cu ochii închiși, cu 2 puncte în plus;
 * - la cel mult NOISE_MARGIN puncte de primul, câștigă alegerea grupării
 *   (`preferredId`: ochii, zâmbetul, claritatea, gustul tău — vezi
 *   core/groupSelection.ts), nu o zecimală de scor.
 * Documentele și capturile nu intră în serii (vezi asideOf).
 *
 * Fără dependințe de DB: primește membri, întoarce statusurile noi.
 */
import type { PhotoStatus } from './db';
import { safeToDropForDuplicate } from './trustGuard';

export interface SeriesMember {
  id: string;
  score: number;
  status: PhotoStatus;
  /** false = l-a decis omul; nu se schimbă. Absent = motorul. */
  aiDecided?: boolean;
  /** Are un cusur numit (vezi hasNamedDefect). Absent = fără cusur cunoscut. */
  flawed?: boolean;
  /** Mișcată sau îndoielnică (photoVerdict.shaky): poate rămâne cadrul seriei, dar nu „păstrată” singură. */
  shaky?: boolean;
  /** Amprenta vizuală, oamenii din cadru și persoanele numite: plasa de siguranță (core/trustGuard.ts). */
  hash?: string;
  faceCount?: number;
  persons?: readonly string[];
  clipEmbedding?: readonly number[];
}

/** Cu cât poate fi mai mic scorul unui cadru curat ca să-l înlocuiască pe primul, care are un cusur. */
export const FLAW_MARGIN = 12;
/**
 * Sub atâtea puncte, diferența de scor dintr-o rafală e zgomot: decide alegerea grupării (ochi, zâmbet, claritate).
 * 3 → 15 (24 dec.): pe seriile de evaluare, 52 → 62 alegeri corecte din 67 ziua și 12 → 13 din 15 noaptea.
 */
export const NOISE_MARGIN = 15;

export interface SeriesOutcome {
  keepId: string;
  /** Doar membrii al căror status se schimbă. */
  changes: Map<string, PhotoStatus>;
}

export function seriesVerdict(
  members: readonly SeriesMember[],
  thresholds: { reject: number },
  preferredId?: string
): SeriesOutcome | null {
  if (members.length < 2) return null;
  const ranked = [...members].sort((a, b) =>
    b.score - a.score
    || (a.id === preferredId ? -1 : b.id === preferredId ? 1 : 0)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
  // Un cadru mișcat nu ține seria cât există unul nemișcat, oricât de mare i-ar fi nota.
  const steady = ranked.filter(m => !m.shaky);
  let keep = (steady.length ? steady : ranked)[0];
  if (keep.flawed) {
    const clean = ranked.find(m => !m.flawed && !m.shaky && m.score >= keep.score - FLAW_MARGIN);
    if (clean) keep = clean;
  }
  const preferred = preferredId !== undefined ? ranked.find(m => m.id === preferredId) : undefined;
  if (preferred && preferred !== keep && preferred.score >= keep.score - NOISE_MARGIN && (!preferred.flawed || keep.flawed) && (!preferred.shaky || keep.shaky)) {
    keep = preferred;
  }
  const changes = new Map<string, PhotoStatus>();
  for (const m of members) {
    if (m.aiDecided === false) continue;
    // Celelalte cadre se scot doar când chiar rămâne unul păstrat. Altfel o serie întreagă
    // ajungea la „Nu păstrez”, cu cel mai bun cadru doar „de văzut” (raportat: o lună cu
    // fetița, 24 de poze, 0 păstrate). Cât cel mai bun e nesigur, fiecare rămâne cu verdictul ei.
    const keepSelected = keep.score > thresholds.reject && !keep.shaky;
    // Fără cadru păstrat, celelalte nu sunt împinse nicăieri: își păstrează verdictul lor.
    if (!keepSelected && m.id !== keep.id) continue;
    // Scoasă doar dacă e chiar o dublură a celei păstrate, cu aceiași oameni; altfel te întreb.
    const next: PhotoStatus = m.id === keep.id
      ? (keepSelected ? 'selected' : 'review')
      : safeToDropForDuplicate(m, keep) ? 'rejected' : (m.status === 'selected' ? 'review' : m.status === 'rejected' ? 'rejected' : 'review');
    if (next !== m.status) changes.set(m.id, next);
  }
  return { keepId: keep.id, changes };
}
