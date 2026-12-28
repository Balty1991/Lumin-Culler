/**
 * core/learning/reasons.ts
 * „Corectură cu motiv”: când omul nu e de acord cu o decizie fermă a AI-ului,
 * poate spune dintr-o atingere DE CE (e cu cineva drag, poza e mișcată...).
 * Păstrăm motivul lângă id-ul pozei și ce vedea AI-ul atunci (trăsăturile),
 * într-un jurnal mic, local, plafonat — ca perechile din pairs.ts.
 * Din motivele repetate ies reguli (learnedRules), pe care omul le vede și le poate opri în „AI-ul tău”.
 */

/** Omul a păstrat ce AI-ul ar fi aruncat. */
export const KEEP_REASONS = ['person', 'moment', 'memory', 'beautiful', 'funny', 'useful'] as const;
/** Omul a aruncat ce AI-ul ar fi păstrat. */
export const DROP_REASONS = ['screenshot', 'blurry', 'dark', 'looks', 'better', 'notMemory', 'stranger'] as const;
export type KeepReason = (typeof KEEP_REASONS)[number];
export type DropReason = (typeof DROP_REASONS)[number];
export type CorrectionReason = KeepReason | DropReason;
const ALL: readonly string[] = [...KEEP_REASONS, ...DROP_REASONS];

/** Ce vedea AI-ul la poză în clipa corecturii (fără nume de persoane: doar câte sunt). */
export interface ReasonFeatures {
  aiScore: number;
  faceCount: number;
  sharpness: number;
  bestSmile: number;
  people: number;
  /** Primele trăsături care au contat în scorul AI-ului. */
  factors: string[];
}
export interface ReasonEntry { id: string; r: CorrectionReason; kept: boolean; f: ReasonFeatures; t: number }

const KEY = 'cp.reasons.v1';
export const MAX_REASONS = 500;

export function isReason(x: unknown): x is CorrectionReason {
  return typeof x === 'string' && ALL.includes(x);
}
/** Motivele potrivite direcției: „de ce ai păstrat-o?” sau „de ce n-ai vrut-o?”. */
export function reasonsFor(kept: boolean): readonly CorrectionReason[] {
  return kept ? KEEP_REASONS : DROP_REASONS;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Instantaneul trăsăturilor, dintr-o poză (funcție pură, fără stocare). */
export function featuresOf(p: {
  aiScore?: number; faceCount?: number; sharpness?: number; bestSmile?: number;
  personNames?: readonly string[]; aiFactors?: readonly { feature: string }[];
}): ReasonFeatures {
  return {
    aiScore: num(p.aiScore),
    faceCount: num(p.faceCount),
    sharpness: num(p.sharpness),
    bestSmile: num(p.bestSmile),
    people: p.personNames?.length ?? 0,
    factors: (p.aiFactors ?? []).slice(0, 3).map(x => x.feature).filter(x => typeof x === 'string'),
  };
}

export function readReasons(): ReasonEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw)
      ? raw.filter(e => e && typeof e.id === 'string' && isReason(e.r) && typeof e.kept === 'boolean' && e.f && typeof e.f === 'object')
      : [];
  } catch { return []; }
}

/** Notează motivul. Un motiv nou pe aceeași poză îl înlocuiește pe cel vechi. */
export function recordReason(id: string, reason: CorrectionReason, features: ReasonFeatures, now = Date.now()): void {
  if (!id || !isReason(reason)) return;
  const kept = (KEEP_REASONS as readonly string[]).includes(reason);
  const list = readReasons().filter(e => e.id !== id);
  list.push({ id, r: reason, kept, f: features, t: now });
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_REASONS))); } catch { /* fără stocare */ }
}

/** „Înapoi” pe alegerea corectată: motivul ei pleacă odată cu ea, altfel ar ține o regulă dintr-o hotărâre anulată. */
export function forgetReason(id: string): void {
  try { localStorage.setItem(KEY, JSON.stringify(readReasons().filter(e => e.id !== id))); } catch { /* fără stocare */ }
}

/** Câte corecturi are fiecare motiv (toate motivele apar, cu 0 dacă lipsesc). */
export function reasonCounts(list: readonly ReasonEntry[] = readReasons()): Record<CorrectionReason, number> {
  const out = Object.fromEntries(ALL.map(r => [r, 0])) as Record<CorrectionReason, number>;
  for (const e of list) if (isReason(e.r)) out[e.r]++;
  return out;
}

/**
 * Cât cântărește o alegere în gustul personal, care vede doar CE e în poză. „E neclară” sau „am alta mai
 * bună” nu spune nimic despre subiect: poza nu mai strică gustul (0). „Nu e o amintire” sau „îmi place
 * momentul” e chiar despre subiect și valorează cât două alegeri fără motiv.
 */
const ABOUT_QUALITY: ReadonlySet<CorrectionReason> = new Set(['blurry', 'dark', 'better', 'looks', 'useful']);
export function tasteWeight(reason: CorrectionReason | undefined): 0 | 1 | 2 {
  return reason === undefined ? 1 : ABOUT_QUALITY.has(reason) ? 0 : 2;
}

// ── Reguli din motive ────────────────────────────────────────────────────────

/**
 * - loved: „e cu cineva drag” bate cusurul: o poză neclară cu un om drag, numit, poate fi păstrată de gust;
 * - strangers: pozele doar cu oameni nenumiți nu se mai păstrează singure, te întreb de ele.
 * Nicio regulă nu scoate vreo poză: prima păstrează în plus, a doua întreabă în plus.
 */
export const REASON_RULES = ['loved', 'strangers'] as const;
export type ReasonRule = (typeof REASON_RULES)[number];
/** Același motiv de atâtea ori, și de cel puțin două ori mai des decât cel opus. */
export const RULE_MIN = 3;
const OFF_KEY = 'cp.reasonRules.off';

/** Doar corecturile la poze cu oameni: „momentul” unui apus nu spune nimic despre cei dragi. */
export function rulesFrom(list: readonly ReasonEntry[]): ReasonRule[] {
  const n = (r: CorrectionReason) => list.filter(e => e.r === r && e.f.faceCount + e.f.people > 0).length;
  const out: ReasonRule[] = [];
  const loved = n('person');
  if (loved >= RULE_MIN && loved >= 2 * n('blurry')) out.push('loved');
  const strangers = n('stranger');
  if (strangers >= RULE_MIN && strangers >= 2 * list.filter(e => e.r === 'person' && e.f.people === 0).length) out.push('strangers');
  return out;
}

export function rulesOff(): ReadonlySet<string> {
  try { const raw = JSON.parse(localStorage.getItem(OFF_KEY) ?? '[]'); return new Set(Array.isArray(raw) ? raw : []); } catch { return new Set(); }
}
export function setRuleOff(rule: ReasonRule, off: boolean): void {
  const set = new Set(rulesOff());
  if (off) set.add(rule); else set.delete(rule);
  try { localStorage.setItem(OFF_KEY, JSON.stringify([...set])); } catch { /* fără stocare */ }
}
/** Regulile care chiar se aplică acum. */
export function activeRules(): ReadonlySet<ReasonRule> {
  const off = rulesOff();
  return new Set(rulesFrom(readReasons()).filter(r => !off.has(r)));
}
/** „Uită ce a învățat”: și motivele, și regulile. */
export function forgetReasons(): void {
  try { localStorage.removeItem(KEY); localStorage.removeItem(OFF_KEY); } catch { /* fără stocare */ }
}
