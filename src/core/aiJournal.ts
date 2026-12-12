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

/**
 * Cât să ceară un ecran care vrea imaginea întreagă a săptămânii: jurnalul
 * păstrează cel mult MAX_ENTRIES fapte, deci atât trebuie citit — cu o limită
 * mai mică, rezumatele de 7 zile sub-numărau la importuri mari (serii +
 * re-hotărâri pot trece ușor de 100 de fapte într-o singură zi).
 */
export const AI_WEEK_FETCH = MAX_ENTRIES;

export interface AiWeekSummary {
  /** Fapte (rânduri) din ultimele 7 zile. */
  decisions: number;
  /**
   * Poze cărora AI-ul le-a schimbat efectiv starea: la serii contează
   * `changed`, NU toți membrii — cadrul păstrat și membrii neschimbați nu
   * sunt „sortați", iar rândul de jurnal al aceleiași fapte spune tot
   * `changed`. La re-hotărâri, câte una.
   */
  photos: number;
  series: number;
  redecided: number;
}

/** Rezumatul ultimelor 7 zile din rândurile jurnalului. Pur, testabil. */
export function aiWeekSummary(rows: readonly AiJournalRecord[], now = Date.now()): AiWeekSummary {
  const week = rows.filter(r => r.at > now - 7 * 86_400_000);
  const series = week.filter(r => r.kind === 'series');
  const redecided = week.filter(r => r.kind === 'redecide');
  const photos = series.reduce((n, r) => n + (r.changed ?? 0), 0) + redecided.length;
  return { decisions: week.length, photos, series: series.length, redecided: redecided.length };
}
