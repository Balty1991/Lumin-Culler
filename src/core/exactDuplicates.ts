import type { PhotoStatus } from './db';
/**
 * core/exactDuplicates.ts
 *
 * Copiile identice — aceeasi poza, salvata de mai multe ori.
 *
 * Gruparea existenta (hashCompare.worker.ts) cauta cadre ASEMANATOARE: rafale,
 * poze facute la o secunda distanta, aceeasi scena din doi pasi. Aia e munca
 * grea si acolo decizia chiar cere un om, pentru ca fiecare cadru e diferit.
 *
 * Copiile identice sunt cu totul altceva, si sunt cazul cel mai des intalnit
 * intr-o galerie de telefon: aceeasi poza primita pe WhatsApp si salvata de
 * doua ori, descarcata din nou dintr-o conversatie, copiata dintr-un backup.
 * Aici nu exista nicio alegere de facut — una dintre ele e de prisos prin
 * definitie, si ocupa loc degeaba.
 *
 * CUM SE RECUNOSC: acelasi dHash SI aceeasi dimensiune in octeti. dHash-ul
 * singur e o amprenta perceptuala de 64 de biti — doua poze diferite pot,
 * teoretic, sa o imparta. Aceeasi dimensiune la octet peste aceeasi amprenta
 * inseamna, practic sigur, acelasi fisier. Pozele fara dimensiune cunoscuta
 * (importate inainte ca acel camp sa existe) NU se potrivesc niciodata: mai
 * bine ratam o copie decat sa propunem stergerea a doua poze diferite.
 *
 * Cand pozele au si amprenta SHA-256 a fisierului intreg (pusa la import pe
 * suspectii de dimensiune, vezi core/importHashBackfill.ts), gruparea se
 * imparte dupa ea: pozele cu amprenta se grupeaza DOAR cu amprenta identica,
 * iar doua amprente diferite in acelasi grup dHash+dimensiune inseamna
 * poze DIFERITE — dovedit, nu presupus — si nu mai sunt propuse impreuna.
 * Pozele fara amprenta raman pe regula veche, intre ele.
 *
 * CE FACE CU ELE: nimic, singur. Propune si atat. Stergerea automata a unei
 * "copii" e exact gestul care distruge increderea intr-o aplicatie de curatat
 * galerii — pentru ca in ziua in care greseste, a sters o amintire.
 */

export interface DuplicateCandidate {
  id: string;
  dHash: string;
  /** Dimensiunea fisierului. Fara ea, poza nu intra in nicio pereche. */
  sizeBytes?: number;
  /** Amprenta SHA-256 a fisierului intreg, daca a fost calculata la import. */
  sha256?: string;
  fileName: string;
  /** Momentul capturii, daca se stie — decide care copie se pastreaza. */
  capturedAt?: number;
  /** Momentul importului — plasa de rezerva cand nu exista ora capturii. */
  importedAt: number;
  status: PhotoStatus;
}

export interface DuplicateSet {
  /** Cheie stabila intre rulari (amprenta + dimensiune). */
  key: string;
  /** Copia pastrata: cea deja pastrata de utilizator, altfel cea mai veche. */
  keepId: string;
  /** Celelalte, in ordine stabila. */
  duplicateIds: string[];
  /** Cati octeti s-ar elibera scotand duplicatele (dimensiunea x cate sunt in plus). */
  wastedBytes: number;
}

/**
 * Care copie ramane.
 *
 * Intai una pe care utilizatorul a pastrat-o deja explicit — daca a decis o
 * data, nu-i schimbam decizia. Apoi una pe care NU a respins-o: daca o copie
 * e deja la „Nu pastrez" si alta e inca in galerie, ramane cea din galerie —
 * altfel propuneam stergerea copiei bune si o tineam pe cea respinsa, care
 * oricum pleaca la curatenie, si omul ramanea fara poza. Apoi cea mai VECHE:
 * originalul, nu copia descarcata a treia oara. La egalitate, numele, ca
 * rezultatul sa nu depinda de ordinea in care s-au citit pozele.
 */
function pickKeeper(items: DuplicateCandidate[]): DuplicateCandidate {
  const rank = (p: DuplicateCandidate) => (p.status === 'selected' ? 0 : p.status === 'rejected' ? 2 : 1);
  const when = (p: DuplicateCandidate) => p.capturedAt ?? p.importedAt;
  return [...items].sort((a, b) =>
    rank(a) - rank(b) || when(a) - when(b) || a.fileName.localeCompare(b.fileName) || a.id.localeCompare(b.id)
  )[0];
}

/** Grupurile de copii identice, cele care elibereaza cel mai mult loc primele. */
export function findExactDuplicates(items: DuplicateCandidate[]): DuplicateSet[] {
  const buckets = new Map<string, DuplicateCandidate[]>();
  for (const p of items) {
    // Fara amprenta sau fara dimensiune nu putem afirma "identic" — si aici
    // afirmatia trebuie sa fie sigura, pentru ca duce direct la stergere.
    if (!p.dHash || typeof p.sizeBytes !== 'number' || p.sizeBytes <= 0) continue;
    const key = `${p.dHash}:${p.sizeBytes}`;
    const list = buckets.get(key);
    if (list) list.push(p); else buckets.set(key, [p]);
  }
  const sets: DuplicateSet[] = [];
  for (const [key, members] of buckets) {
    if (members.length < 2) continue;
    // Impartirea dupa SHA-256, cand exista: subgrupul cu amprenta identica
    // (dovada deplina) si subgrupul fara amprenta (regula veche, doar intre
    // ele). O poza cu amprenta nu se amesteca cu una fara: pana nu stim,
    // nu afirmam.
    const subGroups = new Map<string, DuplicateCandidate[]>();
    for (const p of members) {
      const subKey = p.sha256 ? `sha256:${p.sha256}` : key;
      const list = subGroups.get(subKey);
      if (list) list.push(p); else subGroups.set(subKey, [p]);
    }
    for (const [subKey, group] of subGroups) {
      if (group.length < 2) continue;
      const keeper = pickKeeper(group);
      const duplicates = group
        .filter(p => p.id !== keeper.id)
        .sort((a, b) => a.fileName.localeCompare(b.fileName) || a.id.localeCompare(b.id));
      sets.push({
        key: subKey,
        keepId: keeper.id,
        duplicateIds: duplicates.map(p => p.id),
        wastedBytes: (keeper.sizeBytes ?? 0) * duplicates.length
      });
    }
  }
  return sets.sort((a, b) => b.wastedBytes - a.wastedBytes || a.key.localeCompare(b.key));
}

export interface DuplicateSummary {
  /** Cate grupuri de copii exista. */
  sets: number;
  /** Cate poze ar fi scoase in total. */
  duplicates: number;
  /** Cat loc s-ar elibera. */
  wastedBytes: number;
}

export function summariseDuplicates(sets: DuplicateSet[]): DuplicateSummary {
  return {
    sets: sets.length,
    duplicates: sets.reduce((n, s) => n + s.duplicateIds.length, 0),
    wastedBytes: sets.reduce((n, s) => n + s.wastedBytes, 0)
  };
}

/** Toate id-urile de scos, pentru operatia in masa. */
export function allDuplicateIds(sets: DuplicateSet[]): string[] {
  return sets.flatMap(s => s.duplicateIds);
}

/**
 * Nivelul de certitudine al unui grup de duplicate: cât de siguri suntem că
 * pozele propuse spre scoatere sunt aceeași poză cu cea care rămâne. Se
 * calculează doar din semnalele care există deja pe candidați (amprenta
 * SHA-256, amprenta perceptuală dHash, dimensiunea) — niciun semnal nou.
 *
 * - „identical": fiecare poză din grup are amprenta SHA-256 și toate sunt
 *   egale — același fișier, dovedit criptografic. Doar nivelul ăsta intră
 *   în curățenia dintr-o atingere.
 * - „sameImage": aceeași imagine — dHash identic cu al pozei păstrate —
 *   dar fișierul nu e dovedit identic: fie amprenta SHA-256 lipsește
 *   (gruparea pe dHash + dimensiune), fie fișierele diferă ca dimensiune
 *   (aceeași poză recomprimată sau la altă rezoluție). Cere privirea omului.
 * - „near": asemănare mare, dar nu identitate (dHash apropiat, nu egal),
 *   sau semnale lipsă. Cere privirea omului.
 */
export type DuplicateCertainty = 'identical' | 'sameImage' | 'near';

/**
 * Certitudinea unui grup de copii identice, față de candidații din care a
 * fost construit. Orice membru care nu se rezolvă în lista de candidați
 * trage nivelul în jos: un necunoscut nu se afirmă, mai ales când afirmația
 * duce la ștergere.
 */
export function duplicateCertainty(set: DuplicateSet, candidates: readonly DuplicateCandidate[]): DuplicateCertainty {
  return certaintyOf(set, new Map(candidates.map(c => [c.id, c])));
}

function certaintyOf(set: DuplicateSet, byId: ReadonlyMap<string, DuplicateCandidate>): DuplicateCertainty {
  const keeper = byId.get(set.keepId);
  if (!keeper || set.duplicateIds.length === 0) return 'near';
  const copies = set.duplicateIds.map(id => byId.get(id));
  if (copies.some(c => !c)) return 'near';
  const resolved = copies as DuplicateCandidate[];
  // Același fișier, dovedit: fiecare poză are amprenta și toate sunt egale.
  if (keeper.sha256 && resolved.every(c => c.sha256 === keeper.sha256)) return 'identical';
  // Aceeași imagine, fără dovada de fișier: amprenta perceptuală e identică.
  if (keeper.dHash && resolved.every(c => c.dHash === keeper.dHash)) return 'sameImage';
  return 'near';
}

/**
 * Doar grupurile dovedite identice (SHA-256), pentru curățenia dintr-o
 * atingere. Grupurile „sameImage" și „near" nu trec filtrul: ele cer
 * privirea omului înainte de orice ștergere.
 */
export function identicalDuplicateSets(sets: readonly DuplicateSet[], candidates: readonly DuplicateCandidate[]): DuplicateSet[] {
  // Harta candidaților, o dată: refăcută pentru fiecare grup, deschiderea Curățeniei bloca ecranul secunde
  // întregi la 20.000 de poze (măsurat).
  const byId = new Map(candidates.map(c => [c.id, c]));
  return sets.filter(s => certaintyOf(s, byId) === 'identical');
}
