/**
 * core/learning/mistakes.ts
 * Pozele la care AI-ul credea altceva decât a ales omul: din ele se învață cel mai mult. Un jurnal mic,
 * local. Părerea AI-ului e cea de dinaintea alegerii; ce s-a schimbat între timp se verifică la afișare.
 */
export interface Mistake {
  id: string;
  /** Ce ar fi făcut AI-ul și ce a ales omul (mereu diferite). */
  aiKeep: boolean;
  /** Nota de atunci: cu cât mai departe de mijloc, cu atât greșeala e mai mare. */
  score: number;
  t: number;
  /** Omul a fost întrebat deja „De ce?” (a răspuns sau a trecut mai departe). */
  asked?: boolean;
}
const KEY = 'cp.mistakes.v1';
const MAX = 200;
const MIDDLE = 50;
export const LESSON_SIZE = 3;

export function readMistakes(): Mistake[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter(m => m && typeof m.id === 'string' && typeof m.aiKeep === 'boolean' && typeof m.score === 'number' && typeof m.t === 'number') : [];
  } catch { return []; }
}
const write = (list: readonly Mistake[]) => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX))); } catch { /* fără stocare */ } };

export function recordMistake(m: Omit<Mistake, 'asked'>): void {
  write([...readMistakes().filter(x => x.id !== m.id), m]);
}
export function markAsked(ids: readonly string[]): void {
  const set = new Set(ids);
  write(readMistakes().map(m => (set.has(m.id) ? { ...m, asked: true } : m)));
}
export function forgetMistakes(): void { try { localStorage.removeItem(KEY); } catch { /* fără stocare */ } }

export interface MistakePhoto { id: string; status: string; aiDecided?: boolean }
/**
 * Greșelile de întrebat acum, cele mai mari întâi. Doar cele care mai sunt adevărate: poza există, iar
 * alegerea omului a rămas pe dos față de părerea AI-ului (un „Înapoi” o scoate singur din listă).
 */
export function openMistakes(photos: readonly MistakePhoto[], since = 0, log: readonly Mistake[] = readMistakes()): Mistake[] {
  const byId = new Map(photos.map(p => [p.id, p]));
  return log.filter(m => {
    const p = byId.get(m.id);
    return !m.asked && m.t >= since && !!p && p.aiDecided === false && p.status === (m.aiKeep ? 'rejected' : 'selected');
  }).sort((a, b) => Math.abs(b.score - MIDDLE) - Math.abs(a.score - MIDDLE) || b.t - a.t);
}
