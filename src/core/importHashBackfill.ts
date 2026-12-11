/**
 * core/importHashBackfill.ts
 *
 * La import, doar fisierele SUSPECTE primesc amprenta SHA-256: cele care
 * impart dimensiunea in octeti cu alt fisier din acelasi lot. Restul nu sunt
 * citite deloc — intr-o galerie obisnuita, aproape fiecare fisier are
 * dimensiunea lui, deci costul e aproape zero (aceeasi economie ca la
 * quickDuplicateScan, dar aici amprenta e a fisierului INTREG si ramane
 * salvata pe poza, nu doar numarata).
 *
 * Amprenta ajunge pe PhotoRecord.sha256 si e consumata de
 * core/exactDuplicates.ts: doua poze cu aceeasi amprenta sunt acelasi fisier,
 * fara niciun „practic sigur".
 *
 * Nu arunca niciodata si nu blocheaza importul: e o imbunatatire adusa pe
 * margine, nu un pas de care depinde ceva.
 */

import { sha256Hex } from './fileHash';

export interface HashableImport {
  id: string;
  file: Blob & { size: number };
}

/**
 * Cate amprente se calculeaza deodata. Fiecare tine in memorie continutul
 * intreg al unui fisier (sha256Hex citeste tot blob-ul), deci paralelismul
 * ramane mic: 3 fisiere in zbor scurteaza mult asteptarea pe rafalele cu
 * multe cadre de aceeasi dimensiune, fara varfuri de RAM pe telefoane slabe.
 */
const HASH_CONCURRENCY = 3;

/** id -> amprenta, doar pentru suspectii care au putut fi cititi. */
export async function hashBatchSuspects(items: HashableImport[]): Promise<Map<string, string>> {
  const bySize = new Map<number, HashableImport[]>();
  for (const item of items) {
    if (!item.file.size) continue;
    const list = bySize.get(item.file.size);
    if (list) list.push(item); else bySize.set(item.file.size, [item]);
  }
  const suspects: HashableImport[] = [];
  for (const group of bySize.values()) {
    if (group.length < 2) continue;
    suspects.push(...group);
  }
  const out = new Map<string, string>();
  // Acelasi rezultat ca parcurgerea secventiala (harta e cheie->amprenta,
  // ordinea nu conteaza), dar suspectii nu mai asteapta unul dupa altul:
  // citirea de pe disc a urmatorului fisier se suprapune cu digestia celui
  // din mana. sha256Hex nu arunca niciodata (esecul e `null`), deci niciun
  // fir nu poate respinge lantul.
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(HASH_CONCURRENCY, suspects.length) }, async () => {
    while (next < suspects.length) {
      const item = suspects[next++];
      const hex = await sha256Hex(item.file);
      if (hex) out.set(item.id, hex);
    }
  }));
  return out;
}
