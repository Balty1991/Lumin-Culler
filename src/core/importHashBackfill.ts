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

/** id -> amprenta, doar pentru suspectii care au putut fi cititi. */
export async function hashBatchSuspects(items: HashableImport[]): Promise<Map<string, string>> {
  const bySize = new Map<number, HashableImport[]>();
  for (const item of items) {
    if (!item.file.size) continue;
    const list = bySize.get(item.file.size);
    if (list) list.push(item); else bySize.set(item.file.size, [item]);
  }
  const out = new Map<string, string>();
  for (const group of bySize.values()) {
    if (group.length < 2) continue;
    for (const item of group) {
      const hex = await sha256Hex(item.file);
      if (hex) out.set(item.id, hex);
    }
  }
  return out;
}
