/**
 * core/librarySession.ts
 *
 * Indexul de sesiune al bibliotecii (Muse val 16, partea D / C-4): la citirea completă a galeriei,
 * `importFiles` rula per pachet de 24–64 de poze trei scanări complete ale bazei — duplicatele deja
 * importate (A), scorurile pentru praguri (B), amprentele pentru „există o pereche?” (C). La
 * 30.000 de poze, ~13 s per pachet, pătratic pe toată citirea (măsurat de Muse).
 *
 * Aici aceleași trei lucruri se construiesc O DATĂ pe sesiune de citire și se țin la zi:
 * - pozele scrise de pachetele recente (`touch`) se recitesc țintit (bulkGet) la începutul
 *   pachetului următor — și ale ultimelor 3 pachete, pentru analiza grea care vine mai târziu;
 * - dacă numărul de poze din bază nu se potrivește cu indexul (ștergere, restaurare în timpul
 *   citirii), indexul se reconstruiește din bază, ca înainte.
 * Fără sesiune deschisă (import manual, „Trimite către Cherrypic”), `librarySnapshot` întoarce null
 * și importul citește baza exact ca până acum.
 *
 * Rezidual declarat: un scor schimbat în afara pachetelor recente (o rescorare din fundal) intră
 * în praguri abia la următoarea reconstrucție — praguri derivate din cuantilele a mii de scoruri,
 * deci o derivă neglijabilă, niciodată o poză pierdută sau importată de două ori.
 */
import { db } from './db';
import { addToLibraryIndex, emptyLibraryIndex, type LibraryIndex } from './alreadyImported';

interface Session {
  photoIds: Set<string>;
  index: LibraryIndex;
  hashById: Map<string, string>;
  scoreById: Map<string, number>;
  /** Id-urile scrise de pachetele recente, cel mai nou ultimul. */
  recent: string[][];
  current: string[];
}

/** undefined = nicio sesiune; null = sesiune deschisă, index neconstruit încă. */
let session: Session | null | undefined;
const RECENT_BATCHES = 3;

export function beginLibrarySession(): void { session = null; }
export function endLibrarySession(): void { session = undefined; }
export function librarySessionOpen(): boolean { return session !== undefined; }

/** O poză scrisă în pachetul curent (o recitim la începutul pachetului următor). */
export function touchLibrarySession(photoId: string): void {
  if (session) session.current.push(photoId);
}

export interface LibrarySnapshot {
  index: LibraryIndex;
  /** Scorurile `aiScore`, crescător — exact ce întoarce readLibraryScores(). */
  scores: number[];
  /** Amprentele nevide — mulțimea din `db.photos.orderBy('dHash').keys()`. */
  hashes: string[];
}

async function build(): Promise<Session> {
  const s: Session = { photoIds: new Set(), index: emptyLibraryIndex(), hashById: new Map(), scoreById: new Map(), recent: [], current: [] };
  await db.photos.each(rec => {
    s.photoIds.add(rec.id);
    addToLibraryIndex(s.index, rec);
    if (typeof rec.dHash === 'string' && rec.dHash.length > 0) s.hashById.set(rec.id, rec.dHash);
  });
  await db.analyses.orderBy('aiScore').eachKey((score, cursor) => { s.scoreById.set(cursor.primaryKey as string, score as number); });
  return s;
}

async function refresh(s: Session, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const [photos, analyses] = await Promise.all([db.photos.bulkGet(ids), db.analyses.bulkGet(ids)]);
  ids.forEach((id, i) => {
    const p = photos[i];
    if (p) {
      s.photoIds.add(id);
      addToLibraryIndex(s.index, p);
      if (typeof p.dHash === 'string' && p.dHash.length > 0) s.hashById.set(id, p.dHash); else s.hashById.delete(id);
    }
    const a = analyses[i];
    if (a && typeof a.aiScore === 'number' && !Number.isNaN(a.aiScore)) s.scoreById.set(id, a.aiScore); else s.scoreById.delete(id);
  });
}

/**
 * Starea bibliotecii la începutul unui pachet, din indexul de sesiune; null fără sesiune (citește
 * baza ca înainte). Nu aruncă: la orice eroare întoarce null.
 */
export async function librarySnapshot(): Promise<LibrarySnapshot | null> {
  if (session === undefined) return null;
  try {
    let s = session;
    if (s) {
      if (s.current.length) { s.recent.push(s.current); s.current = []; }
      while (s.recent.length > RECENT_BATCHES) s.recent.shift();
      await refresh(s, [...new Set(s.recent.flat())]);
    }
    const count = await db.photos.count();
    if (!s || s.photoIds.size !== count) s = await build();
    if (session === undefined) return null; // închisă între timp
    session = s;
    // Copie: importul adaugă în index și fișierele lotului (partitionAlreadyImported); acelea intră în
    // indexul de sesiune abia după ce sunt scrise, la pachetul următor.
    return { index: { uris: new Set(s.index.uris), namesAndSizes: new Set(s.index.namesAndSizes) }, scores: [...s.scoreById.values()].sort((a, b) => a - b), hashes: [...s.hashById.values()] };
  } catch {
    return null;
  }
}
