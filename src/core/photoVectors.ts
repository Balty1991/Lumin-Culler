/**
 * core/photoVectors.ts
 *
 * Ajutoarele pentru citirea analizelor de când vectorii stau în tabela lor (core/vectorStore.ts):
 *
 * - readLean: citire FĂRĂ vectori (pornirea, migrarea) — rapidă, rândurile poartă UNHYDRATED;
 * - eachAnalysis / filterAnalyses: înlocuiesc `db.analyses.each` / `.filter`, interzise pe tabela
 *   asta (cursoarele nu primesc vectorii). Citesc în pagini keyset, cu vectorii puși la loc;
 * - scanClipVectors / clipVectorsOf / analysisIdsWithoutClip: drumuri directe la vectorii CLIP,
 *   fără să citească rândurile întregi.
 */
import { db, type AnalysisRecord } from './db';
import { markLeanTransaction, VECTOR_MODEL_CLIP, VECTOR_RECORD_VERSION } from './vectorStore';

const MIGRATION_KEY = 'cp.vectorMigration.v1';

/** Toate rândurile vechi (cu vectorii înăuntru) au fost mutate — vezi core/vectorMigration.ts. */
export function vectorMigrationDone(): boolean {
  try { return localStorage.getItem(MIGRATION_KEY) === 'done'; } catch { return false; }
}
export function markVectorMigrationDone(done: boolean): void {
  try { if (done) localStorage.setItem(MIGRATION_KEY, 'done'); else localStorage.removeItem(MIGRATION_KEY); } catch { /* data viitoare */ }
}

/** Rulează citirile din `fn` fără vectori (o tranzacție de citire pe analize). */
export function readLean<T>(fn: () => Promise<T>): Promise<T> {
  return db.transaction('r', db.analyses, tx => {
    markLeanTransaction(tx.idbtrans);
    return fn();
  });
}

/** O pagină keyset de analize, după `last` (exclusiv). */
export function analysisPage(last: string | null, size: number): Promise<AnalysisRecord[]> {
  return (last === null ? db.analyses.orderBy(':id') : db.analyses.where(':id').above(last)).limit(size).toArray();
}

/**
 * Fiecare analiză, în pagini (înlocuiește `db.analyses.each`). `lean`: fără vectori — doar pentru
 * cititorii care nu ating amprentele și nu scriu rândurile înapoi.
 */
export async function eachAnalysis(cb: (a: AnalysisRecord) => void, opts: { lean?: boolean; page?: number } = {}): Promise<void> {
  const size = opts.page ?? 400;
  let last: string | null = null;
  for (;;) {
    const at: string | null = last;
    const page: AnalysisRecord[] = opts.lean ? await readLean(() => analysisPage(at, size)) : await analysisPage(at, size);
    for (const a of page) cb(a);
    if (page.length < size) return;
    last = page[page.length - 1].photoId;
  }
}

/**
 * Analizele care trec de `pred`, cu vectori (înlocuiește `db.analyses.filter(pred).toArray()`).
 * `scalar`, dacă e dat, e o pre-sită fără vectori: doar rândurile care trec de ea se citesc întregi.
 */
export async function filterAnalyses(pred: (a: AnalysisRecord) => boolean, opts: { scalar?: (a: AnalysisRecord) => boolean } = {}): Promise<AnalysisRecord[]> {
  const out: AnalysisRecord[] = [];
  if (!opts.scalar) {
    await eachAnalysis(a => { if (pred(a)) out.push(a); });
    return out;
  }
  const ids: string[] = [];
  const scalar = opts.scalar;
  await eachAnalysis(a => { if (scalar(a)) ids.push(a.photoId); }, { lean: true });
  for (let i = 0; i < ids.length; i += 300) {
    for (const a of await db.analyses.bulkGet(ids.slice(i, i + 300))) if (a && pred(a)) out.push(a);
  }
  return out;
}

/** Fiecare vector CLIP din bibliotecă (pentru matricea de căutare), fără rândurile de analiză. */
export async function scanClipVectors(cb: (photoId: string, v: ArrayLike<number>) => void): Promise<void> {
  const seen = new Set<string>();
  await db.clipEmbeddings.where('modelId').equals(VECTOR_MODEL_CLIP).each(r => {
    if (r.v !== VECTOR_RECORD_VERSION || !r.values?.length) return;
    seen.add(r.photoId);
    cb(r.photoId, r.values);
  });
  if (vectorMigrationDone()) return;
  await eachAnalysis(a => { if (!seen.has(a.photoId) && a.clipEmbedding?.length) cb(a.photoId, a.clipEmbedding); }, { lean: true });
}

/** Vectorii CLIP ai pozelor date (cele fără vector lipsesc din hartă). */
export async function clipVectorsOf(ids: readonly string[]): Promise<Map<string, ArrayLike<number>>> {
  const out = new Map<string, ArrayLike<number>>();
  const recs = await db.clipEmbeddings.bulkGet([...ids]);
  recs.forEach((r, i) => { if (r && r.v === VECTOR_RECORD_VERSION && r.values?.length) out.set(ids[i], r.values); });
  if (vectorMigrationDone() || out.size === ids.length) return out;
  const rest = ids.filter(id => !out.has(id));
  const rows = await readLean(() => db.analyses.bulkGet(rest));
  rows.forEach((a, i) => { if (a?.clipEmbedding?.length) out.set(rest[i], a.clipEmbedding); });
  return out;
}

/** Id-urile analizelor fără vector CLIP — fără să citească niciun vector. */
export async function analysisIdsWithoutClip(): Promise<string[]> {
  const all = (await db.analyses.toCollection().primaryKeys()) as string[];
  const has = new Set((await db.clipEmbeddings.where('modelId').equals(VECTOR_MODEL_CLIP).primaryKeys()) as string[]);
  if (!vectorMigrationDone()) await eachAnalysis(a => { if (a.clipEmbedding !== undefined) has.add(a.photoId); }, { lean: true });
  return all.filter(id => !has.has(id));
}
