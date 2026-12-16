/**
 * core/blurryClean.ts
 * „Poze neclare" ca unealtă separată de curățenie: propune spre ștergere DOAR
 * cadrele foarte neclare care au un frate mai clar în aceeași serie. Restul
 * rămâne neatins — o propunere greșită aici costă o amintire, una ratată nu
 * costă nimic (poza rămâne în galerie, iar Curățenia pe criterii din
 * BulkClean o poate găsi dacă omul o cere explicit).
 *
 * Pragul: judecata de claritate e cea a aplicației (core/qualityJudge.ts —
 * judgedSharpness, cu corecția de întuneric și curba de peisaj), dar linia de
 * propunere e mult sub linia de defect. DEFECT_SHARPNESS = 45 spune „poza are
 * un defect de claritate" și e folosită la ETICHETARE (la import, în scor) —
 * acolo o etichetă în plus nu strică. Aici propunem ȘTERGEREA, deci pragul e
 * 25: puțin peste jumătate din linia de defect. Între 25 și 45 poza e
 * „neclară, dar discutabil" (un cadru mișcat ușor, o scenă moale) — zona aia
 * NU intră în propunerea automată. Sub 25 rămân cadrele ratate clar: aparat
 * tremurat tare sau focalizare complet pe lângă.
 *
 * Protecții (toate verificate înainte de prag):
 * - doar poze NEDecise: status 'pending' sau 'review'. Ce a hotărât omul
 *   (păstrat / respins / candidat) nu se repropose niciodată; ce a respins
 *   omul e deja treaba CleanupCard, nu a uneltei acesteia.
 * - fără stele (rating > 0 = semnal al omului că poza contează);
 * - fără oameni: nicio față detectată, nicio persoană numită, niciun animal
 *   numit (aceeași protecție ca o persoană) și subiectul nu e confirmat clar
 *   (subjectInFocus — un subiect clar pe fundal topit nu e o poză neclară);
 * - fără capturi/documente (aside) — au uneltele lor;
 * - doar poze cu mediaUri (fără el, ștergerea din telefon nu e posibilă);
 * - NICIODATĂ singura poză a momentului: poza trebuie să fie într-o serie
 *   (groupId) cu cel puțin încă un cadru. Și chiar atunci, din fiecare serie
 *   rămâne mereu nepropus cadrul cel mai clar: dacă toate cadrele seriei
 *   sunt sub prag, cel mai bun dintre ele e cruțat.
 *
 * Funcție pură: primește lista de poze (forma PhotoView din state/store,
 * structural) și întoarce propunerile, cele mai neclare întâi.
 */
import { judgedSharpness, personInFrame, type QualitySignals } from './qualityJudge';
import type { PhotoStatus } from './db';

/** Sub atât (claritate judecată, 0..100) o poză poate fi PROPUSĂ la ștergere. Vezi antetul. */
export const BLURRY_CLEAN_THRESHOLD = 25;

/** Forma minimă de care are nevoie selecția — PhotoView o satisface structural. */
export interface BlurryCleanInput extends QualitySignals {
  id: string;
  status: PhotoStatus;
  groupId?: string;
  aside?: string;
  personNames: readonly string[];
  petNames?: readonly string[];
  subjectInFocus?: boolean;
  rating?: number;
  mediaUri?: string;
  sizeBytes?: number;
}

export interface BlurryProposal {
  id: string;
  /** Claritatea judecată (0..100) — pentru ordonare și pentru explicații. */
  judged: number;
  sizeBytes: number;
}

/** Pragul, izolat ca să poată fi testat direct: strict sub 25, niciodată la limită. */
export function isSeverelyBlurred(judged: number): boolean {
  return Number.isFinite(judged) && judged < BLURRY_CLEAN_THRESHOLD;
}

export function findBlurryCleanups(photos: readonly BlurryCleanInput[]): BlurryProposal[] {
  // Mărimea seriilor se numără pe TOATĂ lista: un cadru păstrat de om tot
  // reprezintă momentul, chiar dacă el însuși nu poate fi propus.
  const groupSizes = new Map<string, number>();
  for (const p of photos) {
    if (p.groupId) groupSizes.set(p.groupId, (groupSizes.get(p.groupId) ?? 0) + 1);
  }

  type Cand = BlurryProposal & { groupId: string };
  const candidates: Cand[] = [];
  for (const p of photos) {
    if (!p.mediaUri) continue;
    if (p.aside) continue;
    if (p.status !== 'pending' && p.status !== 'review') continue;
    if ((p.rating ?? 0) > 0) continue;
    if (p.faceCount > 0) continue;
    // Om în cadru după etichete, fără față găsită (copilul din spate, fața întoarsă, seara):
    // nu se propune la ștergere. Era singurul drum al unei poze bune cu om spre coș (Muse val 6, W3-1).
    if (personInFrame(p)) continue;
    if (p.personNames.length > 0) continue;
    if ((p.petNames ?? []).length > 0) continue;
    if (p.subjectInFocus === true) continue;
    if (!p.groupId) continue;
    if ((groupSizes.get(p.groupId) ?? 0) < 2) continue;
    const judged = judgedSharpness(p);
    if (!isSeverelyBlurred(judged)) continue;
    candidates.push({ id: p.id, groupId: p.groupId, judged, sizeBytes: p.sizeBytes ?? 0 });
  }

  // Din fiecare serie rămâne mereu un cadru nepropus: dacă TOATE cadrele
  // seriei au ajuns candidate, îl cruțăm pe cel mai clar dintre ele (la
  // egalitate, primul după id — determinist).
  const memberCount = new Map<string, number>();
  for (const c of candidates) memberCount.set(c.groupId, (memberCount.get(c.groupId) ?? 0) + 1);
  const spared = new Set<string>();
  for (const [groupId, size] of groupSizes) {
    if ((memberCount.get(groupId) ?? 0) < size) continue;
    const inGroup = candidates.filter(c => c.groupId === groupId)
      .sort((a, b) => b.judged - a.judged || (a.id < b.id ? -1 : 1));
    if (inGroup.length) spared.add(inGroup[0].id);
  }

  return candidates
    .filter(c => !spared.has(c.id))
    .sort((a, b) => a.judged - b.judged || (a.id < b.id ? -1 : 1))
    .map(({ id, judged, sizeBytes }) => ({ id, judged, sizeBytes }));
}
