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
import { db, type AiJournalRecord, type PhotoRecord } from './db';

/** Câte fapte ținem; dincolo de atât, cele mai vechi se șterg. */
const MAX_ENTRIES = 500;
let sinceTrim = 0;

/**
 * O poză atinsă de o decizie autonomă: id-ul ei și starea de DINAINTE de
 * aplicare — exact ce trebuie ca anularea să o aducă înapoi.
 */
export interface AiAutoUndoItem {
  id: string;
  prev: string;
}

/**
 * Intrarea de jurnal, așa cum o citesc ecranele: pe lângă faptele vechi
 * ('redecide' | 'series' din AiJournalRecord), autonomia (F2.3) scrie fapte
 * de tip 'auto', fiecare cu lista `autoUndo` a pozelor atinse. `undoneAt`
 * marchează o faptă autonomă deja anulată de om — marcajul e PE intrare
 * (nu stare locală în componentă) pentru că jurnalul e persistent: după o
 * repornire, anularea trebuie să rămână imposibil de repetat.
 * Câmpurile sunt opționale, deci intrările vechi se citesc neschimbat.
 * (AiJournalRecord din db.ts nu le declară încă; la integrare pot fi mutate
 * acolo — până atunci tipul de aici e sursa pentru cititori.)
 */
export type AiJournalEntry = Omit<AiJournalRecord, 'kind'> & {
  kind: AiJournalRecord['kind'] | 'auto' | 'autoOff';
  /** Categoria umbrei, doar pe rândurile autonomiei ('auto'/'autoOff'). */
  category?: string;
  autoUndo?: AiAutoUndoItem[];
  undoneAt?: number;
};

export type AiActivityInput = Omit<AiJournalEntry, 'id' | 'at'>;

export async function recordAiActivity(input: AiActivityInput): Promise<void> {
  try {
    await db.aiJournal.add({ at: Date.now(), ...input } as AiJournalRecord);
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
export async function recentAiActivity(limit = 100): Promise<AiJournalEntry[]> {
  try {
    return (await db.aiJournal.orderBy('at').reverse().limit(limit).toArray()) as AiJournalEntry[];
  } catch {
    return [];
  }
}

/**
 * Anulează o decizie autonomă: fiecare poză din `autoUndo` revine la starea
 * de dinainte (`prev`), apoi intrarea se marchează cu `undoneAt`, ca anularea
 * să nu se poată repeta. Întoarce true doar dacă a anulat efectiv ceva.
 * O poză ștearsă între timp nu oprește anularea celorlalte (update-ul ei
 * e un no-op în Dexie). Ca tot jurnalul: nu aruncă niciodată — la orice
 * eșec întoarce false și aplicația merge mai departe.
 */
export async function undoAiAutoEntry(entryId: number): Promise<boolean> {
  try {
    const entry = (await db.aiJournal.get(entryId)) as AiJournalEntry | undefined;
    if (!entry || entry.kind !== 'auto' || entry.undoneAt || !entry.autoUndo?.length) return false;
    for (const item of entry.autoUndo) {
      await db.photos.update(item.id, { status: item.prev as PhotoRecord['status'] });
    }
    await db.aiJournal.put({ ...entry, undoneAt: Date.now() } as AiJournalRecord);
    // Anularea omului contează ca dezacord în statistica categoriei (frâna pilotului, W7-1).
    if (entry.category) {
      const shadow = await import('./shadowMode');
      shadow.writeShadowState(shadow.recordAutoUndone(shadow.readShadowState(), entry.category as import('./shadowMode').ShadowCategory, Date.now()));
    }
    return true;
  } catch {
    return false;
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
export function aiWeekSummary(rows: readonly AiJournalEntry[], now = Date.now()): AiWeekSummary {
  const week = rows.filter(r => r.at > now - 7 * 86_400_000);
  const series = week.filter(r => r.kind === 'series');
  const redecided = week.filter(r => r.kind === 'redecide');
  const photos = series.reduce((n, r) => n + (r.changed ?? 0), 0) + redecided.length;
  return { decisions: week.length, photos, series: series.length, redecided: redecided.length };
}
