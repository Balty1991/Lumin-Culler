/**
 * core/shadowMode.ts
 * Modul umbră (F2.2 din foaia de parcurs a viziunii, 12 dec. 2026): AI-ul
 * calculează ce AR face singur — pe categoriile cele mai sigure, în ordinea
 * stabilită: duplicate exacte, apoi capturi de ecran vechi — și îi arată
 * omului propunerile, fără să atingă NIMIC. Omul spune „de acord" sau „nu",
 * iar acordul se măsoară pe categorie. Doar după umbra dovedită (≥14 zile,
 * ≥50 de decizii, acord ≥95% pe ultimele 100) poate veni autonomia cu
 * opt-in (F2.3) — pragurile sunt cele semnate în foaia de parcurs.
 *
 * Starea stă în localStorage (propuneri efemere + statistici mici), ca
 * geamănul (lumin/twin.ts). Propunerile ne-răspunse nu se regenerează la
 * fiecare deschidere: o cheie stabilă per propunere (categorie + pozele)
 * face ca aceeași propunere să nu apară de două ori, nici după răspuns.
 */
import { findExactDuplicates, type DuplicateCandidate } from './exactDuplicates';

export type ShadowCategory = 'exactDuplicates' | 'oldScreenshots';

export interface ShadowProposal {
  id: string;
  category: ShadowCategory;
  /** Pozele pe care AI-ul le-ar muta în coș. */
  photoIds: string[];
  /** La duplicate: copia care rămâne. */
  keeperId?: string;
  /** La duplicate: cât loc s-ar elibera. */
  wastedBytes?: number;
  createdAt: number;
}

export interface ShadowStats {
  agreed: number;
  disagreed: number;
  /** Ultimele cel mult 100 de verdicte (true = de acord), cele mai noi la coadă. */
  recent: boolean[];
  firstVerdictAt?: number;
}

export interface ShadowState {
  proposals: ShadowProposal[];
  stats: Record<ShadowCategory, ShadowStats>;
  /** Cheile propunerilor deja arătate (răspunse sau încă deschise) — nu se repetă. */
  seenKeys: string[];
  lastRunAt: number;
}

const KEY = 'cp.shadow.v1';
const MAX_PROPOSALS = 12;
const MAX_SEEN = 400;
const SCREENSHOT_AGE_MS = 90 * 86_400_000;

const emptyStats = (): ShadowStats => ({ agreed: 0, disagreed: 0, recent: [] });

export function emptyShadowState(): ShadowState {
  return { proposals: [], stats: { exactDuplicates: emptyStats(), oldScreenshots: emptyStats() }, seenKeys: [], lastRunAt: 0 };
}

export function readShadowState(): ShadowState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as ShadowState | null;
    if (!raw || !Array.isArray(raw.proposals) || !raw.stats) return emptyShadowState();
    return {
      proposals: raw.proposals,
      stats: {
        exactDuplicates: { ...emptyStats(), ...raw.stats.exactDuplicates },
        oldScreenshots: { ...emptyStats(), ...raw.stats.oldScreenshots }
      },
      seenKeys: Array.isArray(raw.seenKeys) ? raw.seenKeys : [],
      lastRunAt: typeof raw.lastRunAt === 'number' ? raw.lastRunAt : 0
    };
  } catch {
    return emptyShadowState();
  }
}

export function writeShadowState(state: ShadowState): void {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* fără stocare: umbra nu pornește, nimic nu se strică */ }
}

/** Cheia stabilă a unei propuneri: aceeași mulțime de poze = aceeași propunere, oricând ar fi recalculată. */
export function proposalKey(category: ShadowCategory, photoIds: string[]): string {
  return `${category}:${[...photoIds].sort().join(',')}`;
}

export interface ShadowPhotoInput extends DuplicateCandidate {
  aside?: 'document' | 'screenshot' | 'received';
  capturedAt?: number;
}

/**
 * Calculează propunerile noi peste starea curentă. Pură: nu citește/scrie
 * stocarea, nu atinge pozele. Propunerile deja văzute (deschise sau
 * răspunse) nu se regenerează; cele deschise rămân cum sunt.
 */
export function computeShadowProposals(state: ShadowState, photos: readonly ShadowPhotoInput[], now: number): ShadowState {
  const seen = new Set(state.seenKeys);
  for (const p of state.proposals) seen.add(proposalKey(p.category, p.photoIds));
  const fresh: ShadowProposal[] = [];

  // 1) Duplicate exacte: o propunere per grup, cele care eliberează cel mai mult loc întâi.
  const sets = findExactDuplicates(photos.filter(p => p.status !== 'rejected'));
  for (const set of sets) {
    const key = proposalKey('exactDuplicates', set.duplicateIds);
    if (seen.has(key)) continue;
    seen.add(key);
    fresh.push({
      id: key, category: 'exactDuplicates', photoIds: set.duplicateIds,
      keeperId: set.keepId, wastedBytes: set.wastedBytes, createdAt: now
    });
  }

  // 2) Capturi de ecran vechi (≥90 de zile), încă nedecise: o singură propunere-lot.
  // Doar capturile care n-au fost deja într-un lot arătat: altfel, când o captură
  // nouă trece de 90 de zile, lotul vechi (poate refuzat) revenea întreg cu una în
  // plus — omul răspundea de mai multe ori la aceleași poze, iar deciziile repetate
  // umflau numărătoarea spre pragul de autonomie.
  const shotsShown = new Set<string>();
  for (const k of seen) if (k.startsWith('oldScreenshots:')) for (const id of k.slice('oldScreenshots:'.length).split(',')) shotsShown.add(id);
  const oldShots = photos.filter(p =>
    p.aside === 'screenshot' && p.status === 'pending' && !shotsShown.has(p.id)
    && (p.capturedAt ?? p.importedAt) < now - SCREENSHOT_AGE_MS);
  if (oldShots.length) {
    const ids = oldShots.map(p => p.id).sort();
    const key = proposalKey('oldScreenshots', ids);
    if (!seen.has(key)) {
      seen.add(key);
      fresh.push({ id: key, category: 'oldScreenshots', photoIds: ids, createdAt: now });
    }
  }

  const proposals = [...state.proposals, ...fresh].slice(-MAX_PROPOSALS);
  return {
    ...state,
    proposals,
    // Cheile văzute rămân (și cele răspunse: altfel propunerea ar reapărea),
    // plafonate la cele mai noi — dincolo de plafon, o propunere foarte veche
    // ar putea reapărea o dată; compromis acceptat pentru o listă mărginită.
    seenKeys: [...seen].slice(-MAX_SEEN),
    lastRunAt: now
  };
}

/**
 * Scoate propunerile ale căror poze nu mai sunt toate în bibliotecă (șterse între
 * timp, din aplicație sau din galerie): un verdict pe ele n-ar mai măsura nimic.
 * Fără verdict — nu intră în statistică.
 */
export function pruneShadowProposals(state: ShadowState, existing: ReadonlySet<string>): ShadowState {
  const proposals = state.proposals.filter(p => p.photoIds.every(id => existing.has(id)) && (!p.keeperId || existing.has(p.keeperId)));
  return proposals.length === state.proposals.length ? state : { ...state, proposals };
}

/** Înregistrează verdictul omului: propunerea dispare, statistica categoriei crește. */
export function recordShadowVerdict(state: ShadowState, proposalId: string, agreed: boolean, now: number): ShadowState {
  const proposal = state.proposals.find(p => p.id === proposalId);
  if (!proposal) return state;
  const prev = state.stats[proposal.category];
  const stats: ShadowStats = {
    agreed: prev.agreed + (agreed ? 1 : 0),
    disagreed: prev.disagreed + (agreed ? 0 : 1),
    recent: [...prev.recent, agreed].slice(-100),
    firstVerdictAt: prev.firstVerdictAt ?? now
  };
  return {
    ...state,
    proposals: state.proposals.filter(p => p.id !== proposalId),
    stats: { ...state.stats, [proposal.category]: stats }
  };
}

export interface ShadowProgress {
  decisions: number;
  /** Zile de la primul verdict din categorie (0 = încă niciunul). */
  days: number;
  /** Acordul pe ultimele (cel mult) 100 de verdicte, 0..100 — null sub 10 verdicte (prea puține pentru un procent cinstit). */
  agreement: number | null;
  /** Pragul umbrei din foaia de parcurs: ≥14 zile, ≥50 decizii, acord ≥95%. */
  ready: boolean;
  /** Acordul pe ultimele 20 de verdicte (coada), null sub 10 — frâna rapidă (Muse val 6, W7-2). */
  recentAgreement: number | null;
}

export const SHADOW_MIN_DAYS = 14;
export const SHADOW_MIN_DECISIONS = 50;
export const SHADOW_MIN_AGREEMENT = 95;
/** Coada privită de frâna rapidă: 10 dezacorduri la rând după 95 de acorduri nu mai trec neobservate. */
export const RECENT_WINDOW = 20;
export const RECENT_AGREEMENT_FLOOR = 80;

export function shadowProgress(stats: ShadowStats, now: number): ShadowProgress {
  const decisions = stats.agreed + stats.disagreed;
  const days = stats.firstVerdictAt ? Math.floor((now - stats.firstVerdictAt) / 86_400_000) : 0;
  const agreement = stats.recent.length >= 10
    ? Math.round((stats.recent.filter(Boolean).length / stats.recent.length) * 100)
    : null;
  const tail = stats.recent.slice(-RECENT_WINDOW);
  const recentAgreement = tail.length >= 10 ? Math.round((tail.filter(Boolean).length / tail.length) * 100) : null;
  return {
    decisions, days, agreement, recentAgreement,
    ready: days >= SHADOW_MIN_DAYS && decisions >= SHADOW_MIN_DECISIONS
      && agreement !== null && agreement >= SHADOW_MIN_AGREEMENT
  };
}

/**
 * Anularea unei fapte a pilotului din jurnal e un dezacord (Muse val 6, W7-1): propunerile
 * categoriei pornite sunt consumate de autonomie înainte ca omul să le judece, deci fără asta
 * statistica rămânea înghețată la valoarea de la activare și frâna nu se putea declanșa.
 */
export function recordAutoUndone(state: ShadowState, category: ShadowCategory, now: number): ShadowState {
  const prev = state.stats[category];
  if (!prev) return state;
  return {
    ...state,
    stats: { ...state.stats, [category]: { ...prev, disagreed: prev.disagreed + 1, recent: [...prev.recent, false].slice(-100), firstVerdictAt: prev.firstVerdictAt ?? now } }
  };
}
