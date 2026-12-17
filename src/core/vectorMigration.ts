/**
 * core/vectorMigration.ts
 *
 * Mută vectorii din rândurile vechi de analiză în tabela lor (core/vectorStore.ts), în fundal,
 * câte 200 de rânduri. Fiecare tranșă e O tranzacție: citește rândurile fără vectori atașați, iar
 * pe cele care încă au vectori înăuntru le scrie la loc — stratul îi scoate din rând și îi pune în
 * tabelă în aceeași tranzacție. O oprire la jumătate lasă fiecare rând fie nemutat (se reia), fie
 * mutat complet; coada de lucru e chiar prezența câmpurilor în rând, fără altă stare.
 *
 * Downgrade (declarat): o versiune veche a aplicației deschisă peste o bază mutată nu vede
 * vectorii și îi recalculează (trecerea CLIP din fundal). Nu se pierde nimic din ce a decis omul.
 */
import { db, type AnalysisRecord } from './db';
import { markLeanTransaction } from './vectorStore';
import { analysisPage, markVectorMigrationDone, vectorMigrationDone } from './photoVectors';

// 100, nu 200: la Muse (30.000, CPU ×4) unele tranșe de 200 treceau de 1 s (max 1,6 s).
export const VECTOR_MIGRATION_BATCH = 100;

function hasInlineVectors(a: AnalysisRecord): boolean {
  return 'clipEmbedding' in a || 'imageEmbedding' in a || 'petEmbedding' in a
    || (a.faces ?? []).some(f => !!f && 'embedding' in f);
}

let running: Promise<number> | null = null;

/**
 * Rulează migrarea până la capăt (sau până când `shouldStop` spune stop). Întoarce câte rânduri a
 * mutat. `pause` se așteaptă înaintea fiecărei tranșe (import în curs, interfața ocupată).
 */
export function migrateVectors(opts: { batch?: number; pause?: () => Promise<void>; shouldStop?: () => boolean; failAfter?: number } = {}): Promise<number> {
  if (vectorMigrationDone()) return Promise.resolve(0);
  running ??= run(opts).finally(() => { running = null; });
  return running;
}

async function run(opts: { batch?: number; pause?: () => Promise<void>; shouldStop?: () => boolean; failAfter?: number }): Promise<number> {
  const size = opts.batch ?? VECTOR_MIGRATION_BATCH;
  let last: string | null = null;
  let moved = 0;
  for (;;) {
    if (opts.shouldStop?.()) return moved;
    await opts.pause?.();
    const at: string | null = last;
    const r: { n: number; last: string | null; moved: number } = await db.transaction('rw', db.analyses, async tx => {
      markLeanTransaction(tx.idbtrans);
      const page = await analysisPage(at, size);
      const legacy = page.filter(hasInlineVectors);
      if (legacy.length) await db.analyses.bulkPut(legacy);
      return { n: page.length, last: page.length ? page[page.length - 1].photoId : at, moved: legacy.length };
    });
    moved += r.moved;
    // Doar pentru testul de reluare: o oprire bruscă după primele N rânduri mutate.
    if (opts.failAfter !== undefined && moved >= opts.failAfter) throw new Error('vector-migration: oprire simulată');
    if (r.n < size) break;
    last = r.last;
    await new Promise(res => setTimeout(res, r.moved ? 30 : 0));
  }
  markVectorMigrationDone(true);
  return moved;
}
