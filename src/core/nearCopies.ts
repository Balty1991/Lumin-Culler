import { hamming64 } from './dhash';
import type { DuplicateCandidate, DuplicateCertainty } from './exactDuplicates';

/**
 * core/nearCopies.ts
 * Copiile „aproape la fel”: aceeași poză primită sau trimisă pe WhatsApp
 * (Messenger, Telegram), recomprimată, deci cu alt număr de octeți — copiile
 * identice (core/exactDuplicates.ts) nu le prind.
 *
 * Ca să nu confunde o rafală (două cadre aproape la fel, ambele reale) cu o
 * copie, se cere ca măcar una dintre poze să fie fișierul unei aplicații de
 * mesaje (numele „IMG-20240512-WA0007.jpg”, „…telegram…” etc.) și ca
 * amprentele vizuale să fie aproape identice (cel mult 3 biți din 64).
 * Rămâne cea mai mare (originalul, necomprimat); pleacă copiile mici.
 */
const MAX_BITS = 3;
const CHAT = /(-WA\d{3,}|whatsapp|telegram|messenger|signal-|viber)/i;

export function isChatCopyName(name: string): boolean {
  return CHAT.test(name);
}

export interface NearCopySet { keepId: string; copyIds: string[]; wastedBytes: number }

export function findNearCopies(items: readonly DuplicateCandidate[]): NearCopySet[] {
  const usable = items.filter(p => p.dHash && p.dHash.length >= 64 && (p.sizeBytes ?? 0) > 0);
  const chat = usable.map(p => isChatCopyName(p.fileName));
  // Porumbei: la cel mult 3 biți diferiți, măcar unul din cele 4 sferturi e identic.
  const index = new Map<string, number[]>();
  usable.forEach((p, i) => {
    for (let q = 0; q < 4; q++) {
      const key = `${q}:${p.dHash.slice(q * 16, q * 16 + 16)}`;
      const list = index.get(key);
      if (list) list.push(i); else index.set(key, [i]);
    }
  });
  // Uniune-căutare pe perechile apropiate în care măcar una vine din mesaje.
  const parent = usable.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const list of index.values()) {
    if (list.length < 2 || list.length > 400) continue; // un sfert banal (cer gol) nu spune nimic
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      if (!chat[list[a]] && !chat[list[b]]) continue;
      const pa = usable[list[a]], pb = usable[list[b]];
      if (pa.sizeBytes === pb.sizeBytes) continue; // identice: le ia exactDuplicates
      if (hamming64(pa.dHash, pb.dHash) > MAX_BITS) continue;
      parent[find(list[a])] = find(list[b]);
    }
  }
  const groups = new Map<number, DuplicateCandidate[]>();
  usable.forEach((p, i) => {
    const r = find(i);
    const g = groups.get(r);
    if (g) g.push(p); else groups.set(r, [p]);
  });
  const sets: NearCopySet[] = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    // Păstrăm: o poză păstrată de om, altfel cea mai mare (cea mai puțin comprimată).
    const keep = g.find(p => p.status === 'selected') ?? [...g].sort((a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0) || a.id.localeCompare(b.id))[0];
    // O copie se propune doar dacă e aproape identică cu poza care RĂMÂNE, nu
    // doar cu un vecin din grup: uniunea leagă prin lanț (A≈C prin WhatsApp,
    // C≈B alt cadru), iar B — un cadru real de rafală, la 4+ biți de A —
    // ajungea propus ca „copie" deși nu e copia niciuneia. Afirmația făcută
    // omului e „aceeași poză ca cea păstrată"; ea trebuie dovedită față de
    // păstrată, nu față de un intermediar.
    const copies = g.filter(p => p.id !== keep.id && p.status !== 'selected' && hamming64(p.dHash, keep.dHash) <= MAX_BITS);
    if (!copies.length) continue;
    sets.push({ keepId: keep.id, copyIds: copies.map(p => p.id).sort(), wastedBytes: copies.reduce((s, p) => s + (p.sizeBytes ?? 0), 0) });
  }
  return sets.sort((a, b) => b.wastedBytes - a.wastedBytes || a.keepId.localeCompare(b.keepId));
}

/**
 * Nivelul de certitudine al unui grup de copii apropiate, pe aceeași scară
 * cu duplicateCertainty (core/exactDuplicates.ts):
 * - „identical" ar cere aceeași amprentă SHA-256 pe poza păstrată și pe
 *   fiecare copie — practic imposibil aici, pentru că grupurile astea se
 *   nasc tocmai din dimensiuni diferite; treapta rămâne pe scară ca
 *   regula „doar identicele intră în curățenia dintr-o atingere" să fie
 *   totală, fără excepții tăcute.
 * - „sameImage": fiecare copie are dHash identic cu poza păstrată (0 biți
 *   diferență) — aceeași imagine, alt fișier: recomprimată sau la altă
 *   dimensiune.
 * - „near": măcar o copie e doar aproape de păstrată (1–3 biți), sau un
 *   membru nu se rezolvă în candidați.
 */
export function nearCopyCertainty(set: NearCopySet, candidates: readonly DuplicateCandidate[]): DuplicateCertainty {
  const byId = new Map(candidates.map(c => [c.id, c]));
  const keeper = byId.get(set.keepId);
  if (!keeper || set.copyIds.length === 0) return 'near';
  const copies = set.copyIds.map(id => byId.get(id));
  if (copies.some(c => !c)) return 'near';
  const resolved = copies as DuplicateCandidate[];
  if (keeper.sha256 && resolved.every(c => c.sha256 === keeper.sha256)) return 'identical';
  if (keeper.dHash && resolved.every(c => hamming64(c.dHash, keeper.dHash) === 0)) return 'sameImage';
  return 'near';
}
