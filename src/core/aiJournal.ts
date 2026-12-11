/**
 * core/aiJournal.ts
 * Jurnalul de activitate al AI-ului: fiecare hotărâre pe care aplicația o ia
 * singură (o re-hotărâre după analiza completă, o serie din care a păstrat
 * un singur cadru) se scrie aici, iar ecranul „Activitatea AI" (pagina
 * AI-ul tău) o arată omului, cu poza la un click distanță.
 *
 * De ce există ÎNAINTE de orice autonomie: încrederea se construiește cu
 * dovezi, nu cu promisiuni. Când AI-ul va putea acționa singur (doar cu
 * acordul omului), jurnalul e locul unde omul verifică și corectează.
 *
 * Scrierea nu are voie să rupă nimic: orice eșec e înghițit, jurnalul e o
 * oglindă, nu o roată a mașinii.
 */
import { db, type AiJournalRecord } from './db';

/** Câte fapte ținem; dincolo de atât, cele mai vechi se șterg. */
const MAX_ENTRIES = 500;
let sinceTrim = 0;

export type AiActivityInput = Omit<AiJournalRecord, 'id' | 'at'>;

export async function recordAiActivity(input: AiActivityInput): Promise<void> {
  try {
    await db.aiJournal.add({ at: Date.now(), ...input });
    if (++sinceTrim >= 50) {
      sinceTrim = 0;
      const count = await db.aiJournal.count();
      if (count > MAX_ENTRIES) {
        const old = await db.aiJournal.orderBy('at').limit(count - MAX_ENTRIES).primaryKeys();
        if (old.length) await db.aiJournal.bulkDelete(old);
      }
    }
  } catch { /* jurnalul nu oprește niciodată aplicația */ }
}

/** Cele mai noi fapte întâi. */
export async function recentAiActivity(limit = 100): Promise<AiJournalRecord[]> {
  try {
    return await db.aiJournal.orderBy('at').reverse().limit(limit).toArray();
  } catch {
    return [];
  }
}
