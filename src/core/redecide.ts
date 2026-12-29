/**
 * core/redecide.ts
 * Reia etichetele motorului pe toată biblioteca (severitatea schimbată, re-scorarea),
 * cu ACELEAȘI reguli ca importul: decidePhotoStatus pentru fiecare poză, apoi regula
 * seriei (core/seriesVerdict.ts) peste fiecare serie.
 *
 * De ce: severitatea și re-scorarea treceau doar prin decidePhotoStatus, poză cu poză.
 * Găsit la QA: după o schimbare de severitate, rafala cu un singur cadru păstrat avea iar
 * patru „păstrate”, iar capturile de ecran și bonurile de la „Deoparte” primeau „Nu păstrez”
 * (decidePhotoStatus nu știe de „deoparte”), deci intrau la ștergere.
 *
 * Nu atinge: ce a hotărât omul (lockedFromAutoDecision), documentele și capturile (rămân
 * „de decis”, la „Deoparte”), și seriile în care omul a păstrat deja un cadru.
 * Fără DB: primește pozele cu analiza lor, întoarce doar statusurile care se schimbă.
 */
import { cryingIn } from './evidence';
import type { AnalysisRecord, PhotoRecord, PhotoStatus } from './db';
import { decidePhotoStatus, hasNamedDefect } from './importPipeline';
import { saidIn } from './likes';
import { shaky } from './photoVerdict';
import { seriesVerdict, type SeriesMember } from './seriesVerdict';
import { facesNotMeasured } from './lightAnalysis';
import { pickBestInGroup } from './groupSelection';
import type { Thresholds } from './scoreThresholds';

export interface RedecideItem {
  record: Pick<PhotoRecord, 'id' | 'status' | 'aiDecided' | 'aside' | 'groupId' | 'dHash'>;
  analysis: AnalysisRecord;
  /** Scorul de folosit (cel nou, la re-scorare). Implicit analysis.aiScore. */
  score?: number;
  /** true = eticheta e a omului; nu se schimbă. */
  locked: boolean;
  /** Verdictul pozei singure, dacă a fost deja calculat (ownVerdict); null = nu se schimbă. */
  own?: PhotoStatus | null;
}

/** Verdictul pozei singure, fără serie. null = nu hotărăște motorul nimic nou la ea. */
export function ownVerdict(it: Pick<RedecideItem, 'record' | 'analysis' | 'score' | 'locked'>, thresholds: Thresholds): PhotoStatus | null {
  if (it.locked || it.record.aside) return null;
  // Fără fețe căutate nu hotărăsc nimic nou: o poză întunecată cu oameni ajungea la „Nu păstrez” fără
  // să se fi uitat cineva după ei. O re-hotărăște analiza completă (importPipeline, lumin/resumeFaces.ts).
  if (facesNotMeasured(it.analysis)) return null;
  return it.score !== undefined ? decidePhotoStatus(it.score, it.analysis, thresholds)
    : decidePhotoStatus(it.analysis.aiScore, it.analysis, thresholds, saidIn(it.analysis.aiFactors));
}

export function redecideLibrary(items: readonly RedecideItem[], thresholds: Thresholds): Map<string, PhotoStatus> {
  const next = new Map<string, PhotoStatus>();
  for (const it of items) {
    const own = it.own !== undefined ? it.own : ownVerdict(it, thresholds);
    if (own) next.set(it.record.id, own);
  }
  const groups = new Map<string, RedecideItem[]>();
  for (const it of items) {
    const g = it.record.groupId;
    if (!g || it.record.aside) continue;
    const list = groups.get(g);
    if (list) list.push(it); else groups.set(g, [it]);
  }
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    // Omul a ales deja cadrul păstrat: celelalte rămân cum erau (ca la applyMoments).
    if (members.some(m => m.locked && m.record.status === 'selected')) {
      for (const m of members) if (!m.locked) next.delete(m.record.id);
      continue;
    }
    const series: SeriesMember[] = members.map(m => ({
      id: m.record.id,
      score: m.score ?? m.analysis.aiScore,
      status: next.get(m.record.id) ?? m.record.status,
      aiDecided: m.locked ? false : true,
      flawed: hasNamedDefect(m.analysis),
      shaky: shaky(m.analysis),
      hash: m.record.dHash,
      faceCount: m.analysis.faceCount,
      crying: cryingIn(m.analysis),
      persons: Array.from(new Set(m.analysis.faces.map(f => f.personName).filter((n): n is string => !!n)))
    }));
    const outcome = seriesVerdict(series, thresholds, pickBestInGroup(members.map(m => ({ ...m.analysis, id: m.record.id, aiScore: m.score ?? m.analysis.aiScore }))));
    for (const [id, status] of outcome?.changes ?? []) next.set(id, status);
  }
  const changed = new Map<string, PhotoStatus>();
  for (const it of items) {
    const s = next.get(it.record.id);
    if (s !== undefined && s !== it.record.status) changed.set(it.record.id, s);
  }
  return changed;
}
