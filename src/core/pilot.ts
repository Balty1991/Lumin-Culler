/**
 * core/pilot.ts
 * „Decid tot” (Pro), pe dovezi. Aici stă ce știe și ce ține minte, fără să atingă vreo poză:
 *  - etapa A: ce are dovada chiar pe poză (dublura unei poze păstrate, cu aceiași oameni; copia identică);
 *  - jurnalul verificărilor pe pozele NESIGURE și pragurile care ies din el (etapa B);
 *  - ce a pus omul înapoi, ca să nu mai fie atins.
 *
 * De ce separat de lumin/twin.ts: acolo se măsoară respingerile FERME ale AI-ului, iar „Decid tot”
 * lucra pe pozele nesigure. O dovadă despre unele nu spune nimic despre celelalte.
 */
import { saidIn, withoutSaid } from './likes';
import { findExactDuplicates, identicalDuplicateSets, type DuplicateCandidate } from './exactDuplicates';
import { cryingSeen, type FaceSignals } from './evidence';
import { hasAnimal, hasLife, type LifeInput } from './life';
import { REJECT_THRESHOLD, SELECT_THRESHOLD } from './scoreThresholds';
import { safeToDropForDuplicate } from './trustGuard';
import type { PhotoRecord } from './db';

/** Ce crede AI-ul despre o poză nesigură: de aici în sus ar păstra-o (aceeași linie ca în sortare). */
export const PILOT_MIDPOINT = (SELECT_THRESHOLD + REJECT_THRESHOLD) / 2;
/** Spre ce înclină AI-ul la o poză nesigură: nota împreună cu gustul, unde există un model validat; altfel doar nota. */
export const leansKeep = (p: { aiScore: number; tasteP?: number }): boolean => (p.tasteP ?? p.aiScore / 100) * 100 >= PILOT_MIDPOINT;
/** Câte verificări cere etapa B. */
export const PILOT_CHECKS = 15;
/** Sub atâtea verificări pe o parte (păstrat / scos), partea aceea nu se atinge. */
export const PILOT_MIN_SIDE = 6;
export const PILOT_AGREEMENT = 0.85;
/** Pozele cu oameni sau animale: doar păstrate, niciodată scoase, și cu o dovadă mai mare. */
export const PILOT_LIFE_CHECKS = 10;
export const PILOT_LIFE_AGREEMENT = 0.9;
/** Lângă prag, din ultimele 4 verificări cel puțin 3 trebuie să fie de acord. */
const EDGE = 4;
const EDGE_MISS = 1;

export type PilotWhy = 'dup' | 'copy' | 'keep' | 'drop';
export interface PilotPick {
  id: string;
  to: 'selected' | 'rejected';
  why: PilotWhy;
  /** Poza care rămâne în locul ei (dublură, copie). */
  keptId?: string;
  /** Dovada etapei B: în câte din câte verificări a fost omul de acord pe partea asta. */
  hits?: number;
  of?: number;
  /** Poză cu oameni sau animale: poate fi doar păstrată. */
  life?: boolean;
}

// ── Jurnalul verificărilor ───────────────────────────────────────────────────

export interface PilotVerdict { id: string; at: number; score: number; keep: boolean; via: 'check' | 'undo'; /** Avea oameni sau animale: se judecă separat. */ life?: boolean }
const LOG_KEY = 'cp.pilot.log.v1';
const SKIP_KEY = 'cp.pilot.skip.v1';
const DAY_KEY = 'cp.pilot.day.v1';
const TOLD_KEY = 'cp.pilot.told.v1';
const MAX_LOG = 160;
const MAX_SKIP = 4000;

function read<T>(key: string, ok: (v: unknown) => v is T, empty: T): T {
  try { const v: unknown = JSON.parse(localStorage.getItem(key) ?? 'null'); return ok(v) ? v : empty; } catch { return empty; }
}
const write = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* fără stocare */ } };
const isList = (v: unknown): v is PilotVerdict[] => Array.isArray(v) && v.every(e => e && typeof e.id === 'string' && typeof e.score === 'number' && typeof e.keep === 'boolean');
const isIds = (v: unknown): v is string[] => Array.isArray(v);

export const readPilotLog = (): PilotVerdict[] => read(LOG_KEY, isList, []);

/** Părerea omului despre o poză nesigură; a doua părere despre aceeași poză o înlocuiește pe prima. */
export function recordPilotVerdicts(list: readonly Omit<PilotVerdict, 'at'>[], now = Date.now()): void {
  if (!list.length) return;
  const ids = new Set(list.map(e => e.id));
  const all: PilotVerdict[] = [...readPilotLog().filter(e => !ids.has(e.id)), ...list.map(e => ({ ...e, at: now }))];
  // Fiecare fel cu plafonul lui: o vacanță cu o sută de poze cu copiii nu are voie să șteargă dovada despre celelalte.
  write(LOG_KEY, [...all.filter(e => !e.life).slice(-MAX_LOG), ...all.filter(e => e.life).slice(-MAX_LOG)]);
}
/** „Înapoi” în verificare: părerea se șterge odată cu hotărârea. */
export function forgetPilotVerdict(id: string): void {
  const log = readPilotLog();
  if (log.some(e => e.id === id)) write(LOG_KEY, log.filter(e => e.id !== id));
}

/** „Uită ce a învățat”: dovada era despre notele de dinainte, deci Pilotul își cere din nou verificările. */
export function forgetPilotLog(): void { try { localStorage.removeItem(LOG_KEY); } catch { /* fără stocare */ } }

export const readPilotSkip = (): ReadonlySet<string> => new Set(read(SKIP_KEY, isIds, []));
export function skipForPilot(ids: readonly string[]): void {
  if (ids.length) write(SKIP_KEY, [...new Set([...read(SKIP_KEY, isIds, []), ...ids])].slice(-MAX_SKIP));
}

// ── Pragurile etapei B ───────────────────────────────────────────────────────

export interface PilotSide {
  /** Păreri pe partea asta și câte au fost la fel. */
  n: number;
  hits: number;
  /** De la ce notă încolo are voie să hotărască. `null` = nu are destulă dovadă, partea nu se atinge. */
  at: number | null;
  /** Dovada din dreptul pragului. */
  proof?: { hits: number; of: number };
}
export interface PilotRules {
  checks: number;
  /** Câte verificări mai lipsesc până la cele 15. */
  missing: number;
  keep: PilotSide;
  drop: PilotSide;
  /** Pozele cu oameni sau animale pe care le poate păstra. Scoatere pentru ele nu există. */
  life: PilotSide;
  /** Are voie măcar pe o parte (fără `life`, care are dovada ei). */
  ready: boolean;
}

/** De la capătul cel mai sigur spre mijloc: până unde ține acordul măsurat. */
function sideOf(entries: readonly PilotVerdict[], agrees: (e: PilotVerdict) => boolean, min = PILOT_MIN_SIDE, agreement = PILOT_AGREEMENT): PilotSide {
  const out: PilotSide = { n: entries.length, hits: entries.filter(agrees).length, at: null };
  let hits = 0;
  entries.forEach((e, i) => {
    if (agrees(e)) hits++;
    // Aceeași notă se judecă la un loc: pragul nu poate tăia prin mijlocul ei.
    if (entries[i + 1]?.score === e.score) return;
    const n = i + 1;
    const near = entries.slice(Math.max(0, n - EDGE), n).filter(x => !agrees(x)).length;
    if (n >= min && hits / n >= agreement && near <= EDGE_MISS && agrees(e)) {
      out.at = e.score;
      out.proof = { hits, of: n };
    }
  });
  return out;
}

export function pilotRulesFrom(all: readonly PilotVerdict[]): PilotRules {
  const log = all.filter(e => !e.life);
  const high = (l: readonly PilotVerdict[]) => l.filter(e => e.score >= PILOT_MIDPOINT).sort((a, b) => b.score - a.score || Number(b.keep) - Number(a.keep));
  const up = high(log);
  const life = sideOf(high(all.filter(e => e.life)), e => e.keep, PILOT_LIFE_CHECKS, PILOT_LIFE_AGREEMENT);
  const down = log.filter(e => e.score < PILOT_MIDPOINT).sort((a, b) => a.score - b.score || Number(a.keep) - Number(b.keep));
  const keep = sideOf(up, e => e.keep);
  const drop = sideOf(down, e => !e.keep);
  // O anulare e o dovadă împotrivă, nu o verificare: nu grăbește cele 15.
  const missing = Math.max(0, PILOT_CHECKS - log.filter(e => e.via === 'check').length);
  // Până la cele 15 nu se deschide nicio parte, oricât de bine ar arăta primele șase.
  if (missing > 0) { keep.at = null; drop.at = null; }
  return { checks: log.length, missing, keep, drop, life, ready: keep.at !== null || drop.at !== null };
}
export const readPilotRules = (): PilotRules => pilotRulesFrom(readPilotLog());

// ── Ce ar hotărî ─────────────────────────────────────────────────────────────

/** Câmpurile din PhotoView de care are nevoie; fără import din state/, ca regulile să se testeze singure. */
export interface PilotPhoto extends LifeInput {
  id: string;
  status: string;
  aiDecided?: boolean;
  aside?: string | null;
  facesPending?: boolean;
  groupId?: string;
  aiScore: number;
  aiFactors?: readonly { feature: string; contribution: number }[];
  rating?: number;
  sizeBytes?: number;
  capturedAt?: number;
  importedAt: number;
  fileName?: string;
}
/** Ce nu e în PhotoView: amprentele din bază. */
export interface PilotRow { dHash?: string; sha256?: string; clipEmbedding?: readonly number[] }

/** Nehotărâtă, fără semn că omul s-a atins de ea și cu fețele deja căutate. */
export function pilotMayTouch(p: PilotPhoto, skip: ReadonlySet<string>): boolean {
  return p.status === 'review' && !p.aside && p.aiDecided !== false && !p.facesPending && !((p.rating ?? 0) > 0) && !skip.has(p.id);
}

/**
 * Oamenii pozei scoase se văd toți și în cea păstrată. Un om fără față găsită (copilul din spate, cineva
 * departe) sau un animal nu se poate număra, deci nu se poate dovedi: poza rămâne a omului.
 */
export function samePeople(loser: PilotPhoto, kept: PilotPhoto): boolean {
  if (!hasLife(loser)) return true;
  if (cryingSeen({ ...loser, faceCount: loser.faceCount ?? 0 } as FaceSignals)) return false;
  if (hasAnimal(loser) || (loser.contentNotes ?? []).includes('peopleFar')) return false;
  const faces = loser.faceCount ?? 0;
  return faces > 0 && faces <= (kept.faceCount ?? 0) && (loser.personNames ?? []).every(n => (kept.personNames ?? []).includes(n));
}

/** Pozele ale căror amprente trebuie citite din bază: serii cu o poză păstrată și mărimi egale. */
export function pilotNeedsRows(photos: readonly PilotPhoto[], skip: ReadonlySet<string>): string[] {
  const bySize = new Map<number, PilotPhoto[]>(), byGroup = new Map<string, PilotPhoto[]>();
  for (const p of photos) {
    if (p.aside) continue;
    if (p.sizeBytes) { const l = bySize.get(p.sizeBytes); if (l) l.push(p); else bySize.set(p.sizeBytes, [p]); }
    if (p.groupId) { const l = byGroup.get(p.groupId); if (l) l.push(p); else byGroup.set(p.groupId, [p]); }
  }
  const out = new Set<string>();
  for (const l of bySize.values()) if (l.length > 1 && l.some(p => pilotMayTouch(p, skip))) for (const p of l) out.add(p.id);
  for (const l of byGroup.values()) if (l.some(p => p.status === 'selected') && l.some(p => pilotMayTouch(p, skip))) {
    for (const p of l) if (p.status === 'selected' || pilotMayTouch(p, skip)) out.add(p.id);
  }
  return [...out];
}

/** Etapa A: dovada e pe poză, deci nu cere nicio verificare. */
export function planProven(photos: readonly PilotPhoto[], rows: ReadonlyMap<string, PilotRow>, skip: ReadonlySet<string>): PilotPick[] {
  const out = new Map<string, PilotPick>();
  const byId = new Map(photos.map(p => [p.id, p]));
  const seen = photos.filter(p => !p.aside && rows.has(p.id));

  const items: DuplicateCandidate[] = seen.map(p => ({
    id: p.id, dHash: rows.get(p.id)!.dHash ?? '', sha256: rows.get(p.id)!.sha256, sizeBytes: p.sizeBytes, fileName: p.fileName ?? '',
    capturedAt: p.capturedAt, importedAt: p.importedAt, status: p.status as PhotoRecord['status']
  }));
  const isKept = (id: string) => byId.get(id)?.status === 'selected';
  // Copiile unei poze păstrate pot fi chiar albumul făcut de aplicație în galerie: acela nu e gunoi.
  const albumCopies = new Set<string>();
  for (const set of identicalDuplicateSets(findExactDuplicates(items), items)) {
    const members = [set.keepId, ...set.duplicateIds];
    if (members.some(isKept)) { for (const id of members) albumCopies.add(id); continue; }
    if (byId.get(set.keepId)?.status === 'rejected') continue;
    for (const id of set.duplicateIds) if (pilotMayTouch(byId.get(id)!, skip)) out.set(id, { id, to: 'rejected', why: 'copy', keptId: set.keepId });
  }

  const kept = new Map<string, PilotPhoto[]>();
  for (const p of seen) if (p.groupId && p.status === 'selected' && !p.facesPending) { const l = kept.get(p.groupId); if (l) l.push(p); else kept.set(p.groupId, [p]); }
  const guard = (p: PilotPhoto) => ({ id: p.id, hash: rows.get(p.id)?.dHash, clipEmbedding: rows.get(p.id)?.clipEmbedding, faceCount: p.faceCount, persons: p.personNames });
  for (const p of seen) {
    if (!p.groupId || out.has(p.id) || albumCopies.has(p.id) || !pilotMayTouch(p, skip)) continue;
    const best = kept.get(p.groupId)?.find(k => samePeople(p, k) && safeToDropForDuplicate(guard(p), guard(k)));
    if (best) out.set(p.id, { id: p.id, to: 'rejected', why: 'dup', keptId: best.id });
  }
  return [...out.values()];
}

/** Nota pentru „Nu păstrez”: fără ce a coborât-o o bifă lipsă la „Ce păstrezi de obicei?” (core/likes.ts). Vorbele nu scot poze. */
function dropScore(p: PilotPhoto): number {
  const said = saidIn(p.aiFactors);
  return said < 0 ? 100 * withoutSaid(p.aiScore / 100, said) : p.aiScore;
}

/** Etapa B: în ambele sensuri, doar unde acordul e măsurat; mijlocul rămâne la om. */
export function planUnsure(unsure: readonly PilotPhoto[], rules: PilotRules, skip: ReadonlySet<string>): PilotPick[] {
  const out: PilotPick[] = [];
  for (const p of unsure) {
    if (!pilotMayTouch(p, skip) || hasLife(p)) continue;
    const side = rules.keep.at !== null && p.aiScore >= rules.keep.at ? 'keep' : rules.drop.at !== null && dropScore(p) <= rules.drop.at ? 'drop' : null;
    if (side) out.push({ id: p.id, to: side === 'keep' ? 'selected' : 'rejected', why: side, hits: rules[side].proof?.hits, of: rules[side].proof?.of });
  }
  return out;
}

/**
 * Cei dragi: poze cu oameni sau animale pe care le păstrează singur, unde omul le-a păstrat și el. Niciodată
 * scoase: o poză păstrată în plus nu pierde pe nimeni. Dintr-o serie, cel mult una și doar dacă n-are deja
 * una păstrată; care dintre cadre e bun o spune seria sau omul.
 */
export function planLife(pool: readonly PilotPhoto[], all: readonly PilotPhoto[], rules: PilotRules, skip: ReadonlySet<string>): PilotPick[] {
  const at = rules.life.at;
  if (at === null) return [];
  const taken = new Set(all.filter(p => p.groupId && p.status === 'selected').map(p => p.groupId!));
  const out: PilotPick[] = [];
  for (const p of [...pool].sort((a, b) => b.aiScore - a.aiScore)) {
    if (p.aiScore < at || !hasLife(p) || !pilotMayTouch(p, skip)) continue;
    if (p.groupId) { if (taken.has(p.groupId)) continue; taken.add(p.groupId); }
    out.push({ id: p.id, to: 'selected', why: 'keep', hits: rules.life.proof?.hits, of: rules.life.proof?.of, life: true });
  }
  return out;
}

/** Pozele de verificat: jumătate unde ar păstra, jumătate unde ar scoate, pe tot intervalul de notă. */
export function pilotSample(unsure: readonly PilotPhoto[], log: readonly PilotVerdict[], skip: ReadonlySet<string>, n = PILOT_CHECKS): string[] {
  const done = new Set(log.map(e => e.id));
  const groups = new Set<string>();
  const pool = unsure.filter(p => {
    if (done.has(p.id) || !pilotMayTouch(p, skip) || hasLife(p)) return false;
    // Un singur cadru din fiecare serie: 15 păreri despre 15 poze diferite.
    if (p.groupId) { if (groups.has(p.groupId)) return false; groups.add(p.groupId); }
    return true;
  }).sort((a, b) => a.aiScore - b.aiScore);
  const low = pool.filter(p => p.aiScore < PILOT_MIDPOINT), high = pool.filter(p => p.aiScore >= PILOT_MIDPOINT);
  const half = Math.ceil(n / 2);
  const wantHigh = Math.min(high.length, Math.max(half, n - low.length));
  const wantLow = Math.min(low.length, n - wantHigh);
  const spread = (l: readonly PilotPhoto[], k: number) => Array.from({ length: k }, (_, i) => l[Math.floor(((i + .5) / k) * l.length)]);
  const a = spread(high, wantHigh), b = spread(low, wantLow);
  const out: string[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) out.push(a[i].id); if (b[i]) out.push(b[i].id); }
  return out;
}

// ── Frâna etapei A ───────────────────────────────────────────────────────────

const PROVEN_KEY = 'cp.pilot.proven.v1';
const isCount = (v: unknown): v is { done: number; undone: number } => !!v && typeof (v as { done?: unknown }).done === 'number' && typeof (v as { undone?: unknown }).undone === 'number';
/** Câte dubluri a scos singur și câte a pus omul înapoi. */
export function noteProven(done: number, undone: number): void {
  const v = read(PROVEN_KEY, isCount, { done: 0, undone: 0 });
  write(PROVEN_KEY, { done: v.done + done, undone: v.undone + undone });
}
/** Omul a pus înapoi prea multe dubluri: nu le mai scoate singur până nu e repornit de el. */
export function provenPaused(): boolean {
  const v = read(PROVEN_KEY, isCount, { done: 0, undone: 0 });
  return v.undone >= 4 && v.undone > v.done * (1 - PILOT_AGREEMENT);
}
export function resetProven(): void { try { localStorage.removeItem(PROVEN_KEY); } catch { /* fără stocare */ } }

// ── Ziua de azi, pentru rândul de pe Azi și mesajul de seară ─────────────────

const dayKey = (now: number) => { const d = new Date(now); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const isDay = (v: unknown): v is { day: string; n: number } => !!v && typeof (v as { n?: unknown }).n === 'number';
export function pilotToday(now = Date.now()): number {
  const v = read(DAY_KEY, isDay, { day: '', n: 0 });
  return v.day === dayKey(now) ? v.n : 0;
}
export function addPilotToday(n: number, now = Date.now()): void {
  write(DAY_KEY, { day: dayKey(now), n: Math.max(0, pilotToday(now) + n) });
}

// ── Cine avea „Decid tot” pornit pe regula veche ─────────────────────────────

/** Regula nouă a fost spusă (sau comutatorul a fost pornit după ea). */
export function pilotRuleTold(): boolean { try { return localStorage.getItem(TOLD_KEY) === '1'; } catch { return true; } }
export function markPilotRuleTold(): void { try { localStorage.setItem(TOLD_KEY, '1'); } catch { /* fără stocare */ } }
