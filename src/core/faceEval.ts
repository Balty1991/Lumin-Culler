import { db } from './db';
import { eachAnalysis } from './photoVectors';

/**
 * core/faceEval.ts — setul de evaluare al recunoașterii fețelor, construit din
 * corecturile omului, pe loc, în aplicație. Nimic nu pleacă nicăieri: nicio
 * rețea, niciun analytics — doar o numărătoare peste `db.analyses`, arătată în
 * Setări → Diagnostic. Scopul: pragurile de recunoaștere (SAME_PERSON /
 * AUTO_NAME din lumin/faceIdentity.ts) se calibrează din cifre reale, nu din
 * impresii — vezi constatarea P1-3 din audit (praguri SFace necalibrate).
 *
 * CE SE POATE MĂSURA DIN DATELE PĂSTRATE (și ce nu):
 *
 * O numire automată „încă în picioare” se recunoaște după mărcile pe care le
 * lasă căile care o fac: `autoNamed` (autoNameFaces → enrollFaceCluster cu
 * {auto:true}) sau `similarity` > 0 (potrivirea de la import/analiză,
 * backgroundIdentity / nativeAnalysis). Aceeași definiție largă o folosesc
 * deja readSfaceFaces și unsureFaces din faceIdentity.ts. `similarity: 0`
 * e valoarea „necunoscut” de pe calea nativă, nu un scor — nu numără.
 *
 * O corecție a omului lasă `notPersonIds` pe față. Dacă fața poartă încă
 * mărcile numirii automate, corecția e sigur a unei numiri automate:
 * correctPersonFaces (singurul drum prin care omul scoate un nume, din
 * FaceCheck și DaysScreen) șterge doar personId/personName, nu și mărcile.
 * Dacă mărcile lipsesc, respingerea poate fi: un „Nu” la sugestia „E tot X?”
 * (markNotPerson — fața n-a fost numită niciodată), o corecție a unei numiri
 * puse de om, sau o curățare automată (pruneMixedPeople șterge mărcile).
 * Astea trei nu se pot despărți din datele păstrate, deci stau într-o singură
 * categorie, numită cinstit „respingeri fără dovada numirii”.
 *
 * Confirmările („Da, e el/ea”) NU se pot număra separat: confirmFace șterge
 * mărcile numirii automate, deci o față confirmată arată exact ca una numită
 * de om. Ambele stau în `humanNamed`.
 *
 * Rata de eroare se calculează doar pe numirile automate cu dovadă păstrată
 * (în picioare + corectate). Numirile șterse de aplicație însăși la
 * re-amprentare (embedMissingFaces) sau de pruneMixedPeople nu lasă urmă
 * numărabilă — rata e deci o măsură pe dovezi supraviețuitoare, nu un
 * recensământ complet. E scris aici ca să n-o citească nimeni ca mai mult
 * decât e.
 */

/** Forma minimă a unei fețe, cum e păstrată în `AnalysisRecord.faces`. */
export interface FaceEvalFace {
  personId: string | null;
  personName?: string | null;
  autoNamed?: boolean;
  similarity?: number;
  notPersonIds?: string[];
}

export interface FaceEvalPersonRef {
  id: string;
  name: string;
}

export interface PersonFaceEval {
  personId: string;
  name: string;
  /** Numiri automate încă în picioare (cu sau fără scor păstrat). */
  autoNamed: number;
  /** Numiri automate corectate de om („Nu e X” pe o față numită automat). */
  autoCorrected: number;
  /** Respingeri fără dovada unei numiri automate (sugestii refuzate etc.). */
  rejected: number;
  /** Fețe numite de om sau confirmate de el (confirmările nu se pot despărți). */
  humanNamed: number;
  /** autoCorrected / (autoNamed + autoCorrected); null fără nicio dovadă. */
  errorRate: number | null;
}

export interface SimilarityBandEval {
  /** Capătul de jos al intervalului, inclusiv. */
  min: number;
  /** Capătul de sus, exclusiv; null = până la 1. */
  max: number | null;
  /** Numiri automate cu scor în interval, încă în picioare. */
  named: number;
  /** Numiri automate cu scor în interval, corectate de om. */
  corrected: number;
  errorRate: number | null;
}

export interface FaceEvalReport {
  persons: PersonFaceEval[];
  /** Intervalele de similaritate, pe toate persoanele la un loc. */
  bands: SimilarityBandEval[];
  /** Numirile automate fără scor păstrat (calea autoNameFaces nu scrie scorul). */
  unscored: { named: number; corrected: number; errorRate: number | null };
  totals: {
    autoNamed: number;
    autoCorrected: number;
    rejected: number;
    humanNamed: number;
    errorRate: number | null;
  };
  /** Destule numiri automate cu dovadă ca rata să însemne ceva. */
  enoughData: boolean;
}

/**
 * Intervalele urmăresc pragurile aplicației, ca citirea lor să spună direct
 * unde greșește recunoașterea: sub 0,42 (SAME_PERSON — sub pragul de „același
 * om”, n-ar trebui să existe numiri de aici), 0,42–0,56 (între SAME_PERSON și
 * AUTO_NAME — zona numirilor de la import / aceeași zi), 0,56–0,70 (peste
 * AUTO_NAME, dar aproape), peste 0,70 (încredere mare). Constante locale, nu
 * importate din lumin/faceIdentity: core nu depinde de lumin. Dacă pragurile
 * se schimbă acolo, intervalele se ajustează aici.
 */
export const SIMILARITY_BANDS: readonly { min: number; max: number | null }[] = [
  { min: 0, max: 0.42 },
  { min: 0.42, max: 0.56 },
  { min: 0.56, max: 0.7 },
  { min: 0.7, max: null }
];

/** Sub atâtea numiri automate cu dovadă (în picioare + corectate), rata nu se arată. */
export const FACE_EVAL_MIN_EVIDENCE = 10;

function rate(corrected: number, named: number): number | null {
  const total = corrected + named;
  return total > 0 ? corrected / total : null;
}

function bandIndex(similarity: number): number {
  return SIMILARITY_BANDS.findIndex(b => similarity >= b.min && (b.max === null || similarity < b.max));
}

/** Calculul pur: fețe + persoanele cunoscute → raportul de evaluare. */
export function computeFaceEval(faces: readonly FaceEvalFace[], persons: readonly FaceEvalPersonRef[]): FaceEvalReport {
  const byId = new Map<string, PersonFaceEval>();
  const ensure = (id: string, name?: string | null): PersonFaceEval => {
    let p = byId.get(id);
    if (!p) {
      p = { personId: id, name: name ?? '', autoNamed: 0, autoCorrected: 0, rejected: 0, humanNamed: 0, errorRate: null };
      byId.set(id, p);
    } else if (!p.name && name) {
      p.name = name;
    }
    return p;
  };
  for (const p of persons) ensure(p.id, p.name);

  const bands: SimilarityBandEval[] = SIMILARITY_BANDS.map(b => ({ ...b, named: 0, corrected: 0, errorRate: null }));
  const unscored = { named: 0, corrected: 0, errorRate: null as number | null };

  for (const f of faces) {
    // Scor real înseamnă > 0: pe calea nativă, 0 e valoarea „necunoscut”.
    const scored = typeof f.similarity === 'number' && f.similarity > 0;
    const autoMarked = f.autoNamed === true || scored;

    if (f.personId) {
      const p = ensure(f.personId, f.personName);
      if (autoMarked) {
        p.autoNamed++;
        if (scored) bands[bandIndex(f.similarity!)].named++;
        else unscored.named++;
      } else {
        p.humanNamed++;
      }
    }
    // Respingerea persoanei care ține fața acum nu e o corecție (fața a fost
    // denumită din nou după corecție) — se sare, ca numărătoarea să nu se contrazică.
    for (const id of f.notPersonIds ?? []) {
      if (id === f.personId) continue;
      const p = ensure(id);
      if (autoMarked) {
        p.autoCorrected++;
        if (scored) bands[bandIndex(f.similarity!)].corrected++;
        else unscored.corrected++;
      } else {
        p.rejected++;
      }
    }
  }

  const list = [...byId.values()];
  for (const p of list) p.errorRate = rate(p.autoCorrected, p.autoNamed);
  for (const b of bands) b.errorRate = rate(b.corrected, b.named);
  unscored.errorRate = rate(unscored.corrected, unscored.named);

  const totals = {
    autoNamed: list.reduce((s, p) => s + p.autoNamed, 0),
    autoCorrected: list.reduce((s, p) => s + p.autoCorrected, 0),
    rejected: list.reduce((s, p) => s + p.rejected, 0),
    humanNamed: list.reduce((s, p) => s + p.humanNamed, 0),
    errorRate: null as number | null
  };
  totals.errorRate = rate(totals.autoCorrected, totals.autoNamed);

  // Întâi persoanele cu activitate de recunoaștere, apoi alfabetic.
  list.sort((a, b) => (b.autoNamed + b.autoCorrected + b.rejected) - (a.autoNamed + a.autoCorrected + a.rejected) || a.name.localeCompare(b.name));

  return {
    persons: list,
    bands,
    unscored,
    totals,
    enoughData: totals.autoNamed + totals.autoCorrected >= FACE_EVAL_MIN_EVIDENCE
  };
}

/** Citește toate analizele + persoanele de pe loc și calculează raportul. Fără rețea. */
export async function loadFaceEval(): Promise<FaceEvalReport> {
  const faces: FaceEvalFace[] = [];
  await eachAnalysis(a => {
    for (const f of a.faces) {
      faces.push({
        personId: f.personId,
        personName: f.personName,
        autoNamed: (f as { autoNamed?: boolean }).autoNamed,
        similarity: f.similarity,
        notPersonIds: f.notPersonIds
      });
    }
  }, { lean: true });
  const persons = await db.persons.toArray();
  return computeFaceEval(faces, persons.map(p => ({ id: p.id, name: p.name })));
}
