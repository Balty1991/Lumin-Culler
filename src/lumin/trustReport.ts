/**
 * lumin/trustReport.ts
 * „Raportul de încredere”: cifre care se pot verifica, nu promisiuni. Cercetarea de piață
 * (docs/cercetare/piata-2026.md) arată că aplicațiile de curățat pierd oamenii pe încredere
 * („a șters poze care nu semănau”), iar profesioniștii (Narrative, Lightroom) câștigă
 * arătând DE CE și lăsând decizia la om. Aici adunăm, din ce știe deja aplicația:
 *  - pozele cu oameni numiți scoase de AI, ținute departe de ștergerea în bloc (autopilotKeeps);
 *  - pozele la care AI-ul n-a fost sigur și le-a lăsat omului („De ales”);
 *  - respingerile verificate de om și câte a anulat (corecțiile: AI „nu”, omul „da”);
 *  - câte poze se mai pot pune înapoi din „Șterse recent”.
 * Funcție pură; citirile din baza de date le face componenta (TrustReport.tsx).
 */
import { autopilotKeeps } from '../state/batchOps';

export interface TrustPhoto {
  status?: string;
  aiDecided?: boolean;
  aside?: string | null;
  personNames?: readonly string[] | null;
}

export interface TrustCorrection {
  /** Ce propunea motorul: true = păstrează. */
  aiDecision: boolean;
  /** Ce a ales omul: true = păstrează. */
  userDecision: boolean;
}

export interface TrustReport {
  /** Poze cu oameni numiți la „Nu păstrez” puse de AI, pe care ștergerea în bloc le ocolește. */
  shielded: number;
  /** Poze lăsate de AI omului, fiindcă n-a fost sigur. */
  asked: number;
  /** Poze scoase de AI pe care omul le-a verificat. */
  checked: number;
  /** Dintre acestea, câte a salvat omul (respingeri anulate). */
  rescued: number;
  /** Poze încă recuperabile din „Șterse recent”. */
  recoverable: number;
}

export function trustReport(
  photos: readonly TrustPhoto[],
  corrections: readonly TrustCorrection[],
  recoverable: number
): TrustReport {
  let shielded = 0, asked = 0;
  for (const p of photos) {
    if (p.aiDecided === false) continue;
    if (p.status === 'rejected' && autopilotKeeps(p) === 'family') shielded++;
    else if (p.status === 'review') asked++;
  }
  const aiRejects = corrections.filter(c => c.aiDecision === false);
  const rescued = aiRejects.filter(c => c.userDecision === true).length;
  return { shielded, asked, checked: aiRejects.length, rescued, recoverable: Math.max(0, recoverable) };
}

/** Are raportul ceva de spus? Fără nicio cifră, cardul nu apare (o galerie abia pornită). */
export function trustReportHasData(r: TrustReport): boolean {
  return r.shielded + r.asked + r.checked + r.recoverable > 0;
}
