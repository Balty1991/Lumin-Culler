/**
 * lumin/sortSession.ts
 * Sesiunea de sortare neterminată. Azi, dacă omul iese din sortare la jumătate,
 * lotul reîncepe de la capăt și pozele deja hotărâte se întreabă iar. Aici ținem
 * în localStorage (tiparul aplicației: cheie mică, stare măruntă, try/catch peste
 * tot) lotul curent: pozele lui în ordine, cele deja trecute și contoarele
 * sesiunii — ca la revenire omul să poată continua exact de unde a rămas.
 *
 * O singură sesiune la un moment dat: un lot nou început o înlocuiește pe cea
 * veche. Deciziile în sine trăiesc în store (statusurile pozelor); aici ținem
 * doar „ce s-a întrebat deja”, ca nimic hotărât să nu se mai întrebe.
 */
export interface SortSession {
  /** Lotul întreg, în ordinea în care a fost deschis. */
  ids: string[];
  /** Pozele deja trecute în sesiune (hotărâte sau amânate): nu se mai întreabă. */
  decided: string[];
  /** Contoarele sesiunii la salvare, ca finalul să numere tot, nu doar revenirea. */
  decisions: number;
  guessed: number;
  savedAt: number;
}

const KEY = 'cp.sortSession.v1';

const isIdList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every(x => typeof x === 'string');

/** Sesiunea salvată, sau null dacă nu există ori e stricată. */
export function readSortSession(): SortSession | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as SortSession | null;
    if (!raw || !isIdList(raw.ids) || !isIdList(raw.decided) || !raw.ids.length) return null;
    const inBatch = new Set(raw.ids);
    return {
      ids: raw.ids,
      // Doar trecutele care chiar sunt în lot: o stare scrisă de altă versiune nu umflă reluarea.
      decided: raw.decided.filter(id => inBatch.has(id)),
      decisions: typeof raw.decisions === 'number' && raw.decisions >= 0 ? raw.decisions : 0,
      guessed: typeof raw.guessed === 'number' && raw.guessed >= 0 ? raw.guessed : 0,
      savedAt: typeof raw.savedAt === 'number' ? raw.savedAt : 0
    };
  } catch {
    return null;
  }
}

export function writeSortSession(session: Omit<SortSession, 'savedAt'>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...session, savedAt: Date.now() }));
  } catch { /* fără stocare: sortarea merge ca înainte, doar nu se reia */ }
}

export function clearSortSession(): void {
  try { localStorage.removeItem(KEY); } catch { /* fără stocare */ }
}

/** Pozele rămase de întrebat, în ordinea lotului. */
export function remainingOf(session: SortSession): string[] {
  const done = new Set(session.decided);
  return session.ids.filter(id => !done.has(id));
}

/**
 * Se potrivește sesiunea salvată cu lotul care se deschide acum? Doar două forme
 * sunt aceeași continuare: lotul identic (aceleași poze, orice ordine ar da
 * apelantul) sau lotul deja filtrat de punctul de intrare la exact pozele rămase
 * (ex. „de ales” nu mai conține hotărâtele). Orice altceva e alt lot: nu oferim
 * reluarea și prima hotărâre din el suprascrie sesiunea.
 */
export function matchSortSession(session: SortSession | null, queueIds: readonly string[]): SortSession | null {
  if (!session || !session.decided.length) return null;
  const remaining = remainingOf(session);
  if (!remaining.length) return null;
  const queue = new Set(queueIds);
  const batch = new Set(session.ids);
  const remainingFit = remaining.every(id => queue.has(id));
  const nothingForeign = queueIds.every(id => batch.has(id));
  return remainingFit && nothingForeign ? session : null;
}
