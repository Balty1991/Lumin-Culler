/**
 * core/trustGuard.ts
 * Plasa de siguranță a respingerii automate: motorul scoate singur o poză la „Nu păstrez”
 * DOAR când e sigur că nu se pierde nimic. Altfel o pune „de decis” și te întreabă.
 *
 * Cerut: „trebuie să aibă încredere utilizatorii… să nu ne trezim cu reclamații că a respins
 * poze importante”. O poză bună întrebată degeaba costă o secundă; o amintire respinsă greșit
 * costă încrederea. Erorile nu sunt simetrice, deci nici pragurile.
 *
 * Reguli pentru o poză dintr-o serie (alta e păstrată în locul ei):
 *  - e chiar o dublură: amprenta vizuală aproape identică (nu doar „același moment”);
 *  - pe poza păstrată se văd cel puțin la fel de mulți oameni (nu pierzi pe nimeni din cadru);
 *  - nu are o persoană numită care lipsește din cea păstrată.
 * Dacă una nu e îndeplinită → „de decis”, nu „Nu păstrez”.
 */

/** Peste atâtea diferențe în amprenta de 64 de biți, două poze sunt „același moment”, nu dubluri. */
export const DUPLICATE_MAX_DISTANCE = 18;

export interface GuardPhoto {
  id: string;
  /** Amprenta vizuală (dHash, hex). */
  hash?: string;
  faceCount?: number;
  /** Persoanele numite recunoscute în poză. */
  persons?: readonly string[];
}

export function hashDistance(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return Number.POSITIVE_INFINITY;
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) { d += x & 1; x >>= 1; }
  }
  return d;
}

/**
 * Are voie motorul să respingă `loser` pentru că `kept` rămâne în locul ei?
 * Fără amprente (date vechi) se judecă doar după oameni.
 */
export function safeToDropForDuplicate(loser: GuardPhoto, kept: GuardPhoto): boolean {
  if ((loser.faceCount ?? 0) > (kept.faceCount ?? 0)) return false;
  const keptPersons = new Set(kept.persons ?? []);
  if ((loser.persons ?? []).some(n => !keptPersons.has(n))) return false;
  if (loser.hash && kept.hash && hashDistance(loser.hash, kept.hash) > DUPLICATE_MAX_DISTANCE) return false;
  return true;
}

/** O poză din bibliotecă, cu numele câmpurilor din PhotoView (amprenta e `dHash`, persoanele `personNames`). */
export interface LibraryGuardPhoto {
  id: string;
  status?: string;
  dHash?: string;
  faceCount?: number;
  personNames?: readonly string[] | null;
}

/**
 * Poate fi propus la ștergere ca „în plus” într-o serie, lângă `best`? Doar dacă motorul sau omul
 * l-a scos deja, ori dacă e chiar o dublură a celui păstrat, cu aceiași oameni. Găsit la QA:
 * Curățenia săptămânii și „cadrele în plus” propuneau tocmai cadrele pe care regula seriei le
 * lăsase „de decis” fiindcă aveau alt om în ele.
 */
export function safeSeriesExtra(p: LibraryGuardPhoto, best: LibraryGuardPhoto): boolean {
  if (p.status === 'rejected') return true;
  return safeToDropForDuplicate(
    { id: p.id, hash: p.dHash, faceCount: p.faceCount, persons: p.personNames ?? [] },
    { id: best.id, hash: best.dHash, faceCount: best.faceCount, persons: best.personNames ?? [] }
  );
}
