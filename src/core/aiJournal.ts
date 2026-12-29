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
import { addPilotToday, noteProven, recordPilotVerdicts, skipForPilot, type PilotWhy } from './pilot';
import { noteProUse } from './proUse';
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
  /** Doar la „Decid tot” (category 'pilot'): ce a pus, de ce și cu ce dovadă; `back` = pusă înapoi de om. */
  to?: 'selected' | 'rejected';
  prevAi?: boolean;
  why?: PilotWhy;
  keptId?: string;
  score?: number;
  hits?: number;
  of?: number;
  life?: boolean;
  back?: boolean;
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
  /** Pentru 'series': starea de dinainte și cea scrisă de faptă, per cadru schimbat — baza anulării. */
  seriesUndo?: { id: string; prev: PhotoRecord['status']; to: PhotoRecord['status'] }[];
  undoneAt?: number;
};

export type AiActivityInput = Omit<AiJournalEntry, 'id' | 'at'>;

/** Întoarce id-ul rândului, sau `null` dacă nu s-a putut scrie. */
export async function recordAiActivity(input: AiActivityInput): Promise<number | null> {
  let id: number | null = null;
  try {
    id = await db.aiJournal.add({ at: Date.now(), ...input } as AiJournalRecord);
    if (++sinceTrim >= 50) {
      sinceTrim = 0;
      const count = await db.aiJournal.count();
      if (count > MAX_ENTRIES) {
        const old = await db.aiJournal.orderBy('at').limit(count - MAX_ENTRIES).primaryKeys();
        if (old.length) await db.aiJournal.bulkDelete(old);
      }
    }
  } catch { /* jurnalul nu oprește niciodată aplicația */ }
  return id;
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
    if (entry.category === PILOT) return (await undoPilotEntry(entryId)).length > 0;
    for (const item of entry.autoUndo) {
      // Ce a hotărât omul între timp rămâne, ca la undoPilotEntry.
      if ((await db.photos.get(item.id))?.aiDecided === false) continue;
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

// ── „Decid tot” (Pro) ────────────────────────────────────────────────────────

/** Categoria rândurilor scrise de „Decid tot”, ca să nu se amestece cu Pilotul gratuit (core/autonomy.ts). */
export const PILOT = 'pilot';

/** Ce a refuzat omul: nu mai atingem pozele, iar la cele nesigure părerea lui intră la praguri. */
function countAgainst(items: readonly AiAutoUndoItem[]): void {
  skipForPilot(items.map(i => i.id));
  recordPilotVerdicts(items.flatMap(i => (i.score !== undefined && (i.why === 'keep' || i.why === 'drop') ? [{ id: i.id, score: i.score, keep: i.why === 'drop', via: 'undo' as const, ...(i.life ? { life: true } : {}) }] : [])));
  noteProven(0, items.filter(i => i.why === 'dup' || i.why === 'copy').length);
}

/**
 * Pune înapoi un lot întreg sau doar pozele cerute. Ce a hotărât omul între timp rămâne cum a hotărât el.
 * Fiecare poză pusă înapoi e un dezacord.
 */
export async function undoPilotEntry(entryId: number, only?: readonly string[]): Promise<string[]> {
  try {
    const entry = (await db.aiJournal.get(entryId)) as AiJournalEntry | undefined;
    if (!entry || entry.category !== PILOT || entry.undoneAt || !entry.autoUndo) return [];
    const want = entry.autoUndo.filter(i => !i.back && (!only || only.includes(i.id)));
    const rows = await db.photos.bulkGet(want.map(i => i.id));
    const back = want.filter((it, k) => rows[k]?.status === it.to && rows[k]?.aiDecided === true);
    for (const it of back) await db.photos.update(it.id, { status: it.prev as PhotoRecord['status'], aiDecided: it.prevAi });
    const ids = new Set(back.map(i => i.id));
    const autoUndo = entry.autoUndo.map(i => (ids.has(i.id) ? { ...i, back: true } : i));
    await db.aiJournal.put({ ...entry, autoUndo, ...(!only || autoUndo.every(i => i.back) ? { undoneAt: Date.now() } : {}) } as AiJournalRecord);
    countAgainst(back);
    if (new Date(entry.at).toDateString() === new Date().toDateString()) addPilotToday(-back.length);
    noteProUse({ decided: -back.length }, entry.at);
    return [...ids];
  } catch { return []; }
}

/** Corecturile făcute de om în altă parte (vizualizator, sortare) pe pozele hotărâte singur: tot dezacord. */
export async function harvestPilotCorrections(): Promise<void> {
  try {
    const entries = (await recentAiActivity(40)).filter(e => e.category === PILOT && !e.undoneAt && e.autoUndo?.length);
    for (const e of entries) {
      const open = e.autoUndo!.filter(i => !i.back);
      const rows = await db.photos.bulkGet(open.map(i => i.id));
      const changed = open.filter((it, k) => rows[k]?.aiDecided === false && (rows[k]?.status === 'selected' || rows[k]?.status === 'rejected') && rows[k]?.status !== it.to);
      if (!changed.length) continue;
      const ids = new Set(changed.map(i => i.id));
      await db.aiJournal.put({ ...e, autoUndo: e.autoUndo!.map(i => (ids.has(i.id) ? { ...i, back: true } : i)) } as AiJournalRecord);
      countAgainst(changed);
    }
  } catch { /* jurnalul nu oprește niciodată aplicația */ }
}

export interface JournalUndoResult { undone: boolean; restoredIds: string[]; skipped: number }

/** Se poate anula rândul acesta (re-hotărâre sau serie, cu datele de anulare)? */
export function canUndoJournalEntry(e: AiJournalEntry): boolean {
  if (e.undoneAt) return false;
  if (e.kind === 'auto') return !!e.autoUndo?.length;
  if (e.kind === 'redecide') return !!(e.from && e.photoId);
  if (e.kind === 'series') return !!e.seriesUndo?.length;
  return false;
}

/**
 * Anulează o re-hotărâre sau o serie (val 9, Y3-4). Doar pozele a căror stare e ÎNCĂ cea scrisă
 * de faptă revin — o decizie mai nouă (a omului sau a altei fapte) nu se rescrie niciodată.
 * Intrarea se marchează doar dacă a revenit cel puțin o poză. 'auto' rămâne pe undoAiAutoEntry.
 * Nu atinge statistica umbrei (nu e dezacord cu pilotul). Nu aruncă niciodată.
 */
export async function undoAiJournalEntry(entryId: number): Promise<JournalUndoResult> {
  const none: JournalUndoResult = { undone: false, restoredIds: [], skipped: 0 };
  try {
    const entry = (await db.aiJournal.get(entryId)) as AiJournalEntry | undefined;
    if (!entry || entry.undoneAt) return none;
    let items: { id: string; prev: PhotoRecord['status']; to: PhotoRecord['status'] }[];
    if (entry.kind === 'redecide') {
      if (!entry.photoId || !entry.from || !entry.to) return none;
      items = [{ id: entry.photoId, prev: entry.from, to: entry.to }];
    } else if (entry.kind === 'series') {
      if (!entry.seriesUndo?.length) return none;
      items = entry.seriesUndo;
    } else {
      return none;
    }
    const restoredIds: string[] = [];
    let skipped = 0;
    for (const item of items) {
      const current = await db.photos.get(item.id);
      if (!current || current.status !== item.to) { skipped++; continue; }
      await db.photos.update(item.id, { status: item.prev });
      restoredIds.push(item.id);
    }
    if (!restoredIds.length) return { undone: false, restoredIds, skipped };
    await db.aiJournal.put({ ...entry, undoneAt: Date.now() } as AiJournalRecord);
    return { undone: true, restoredIds, skipped };
  } catch {
    return none;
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
