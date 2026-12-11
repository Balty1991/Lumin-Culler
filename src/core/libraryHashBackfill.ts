/**
 * core/libraryHashBackfill.ts
 * Amprenta SHA-256 și pentru biblioteca veche.
 *
 * De la tranșa de duplicate exacte (11 dec. 2026), importul calculează
 * amprenta fișierului întreg pentru pozele care împart dimensiunea cu alta
 * din lot (core/importHashBackfill.ts) — dar pozele importate ÎNAINTE de
 * atunci au rămas fără amprentă, deci pentru ele regula de grupare rămâne
 * cea veche (dHash + dimensiune), fără dovada „același fișier".
 *
 * Trecerea asta umple golul din originalele păstrate în bază
 * (db.originals): grupează biblioteca după dHash + dimensiune — exact cheia
 * pe care o folosește gruparea de duplicate — și amprentează doar pozele
 * fără amprentă din grupele cu cel puțin doi membri. Merge în fundal, cel
 * mult o dată pe zi, cu buget de timp: ce nu încape azi continuă mâine,
 * fiindcă progresul e chiar amprentele salvate. Pozele fără original în
 * bază (importate din galeria telefonului, unde originalul rămâne la
 * sistem) nu pot fi amprentate de aici și rămân pe regula veche.
 */
import { db } from './db';
import { sha256Hex } from './fileHash';
import { waitForUserIdle } from './userIdle';

const LAST_RUN_KEY = 'cherrypic.hashBackfill.lastRun';
const MIN_INTERVAL_MS = 24 * 3600 * 1000;
/** Bugetul unei treceri: destul pentru sute de poze, fără să țină aplicația ocupată. */
const TIME_BUDGET_MS = 20_000;
/** Câte poze se amprentează deodată — vezi bucla din backfillLibraryHashes. */
const HASH_CONCURRENCY = 3;

let running = false;

/**
 * Amprentează pozele vechi fără SHA-256 care au o pereche posibilă în
 * bibliotecă. Întoarce câte poze au primit amprenta la trecerea asta.
 * Nu aruncă: orice eșec lasă poza pe regula veche, ca înainte.
 */
export async function backfillLibraryHashes(now = Date.now()): Promise<number> {
  if (running) return 0;
  try {
    const last = Number(localStorage.getItem(LAST_RUN_KEY) ?? 0);
    if (last > 0 && now - last < MIN_INTERVAL_MS) return 0;
  } catch { /* fără localStorage, trecerea merge oricum */ }
  running = true;
  let done = 0;
  try {
    await waitForUserIdle();
    // Grupele după cheia grupării de duplicate; ținem doar membrii fără amprentă.
    const groups = new Map<string, string[]>();
    await db.photos.each(p => {
      if (!p.dHash || typeof p.sizeBytes !== 'number' || p.sizeBytes <= 0) return;
      const key = `${p.dHash}:${p.sizeBytes}`;
      const list = groups.get(key) ?? [];
      list.push(p.sha256 ? '' : p.id);
      groups.set(key, list);
    });
    const targets: string[] = [];
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      for (const id of list) if (id) targets.push(id);
    }
    const started = Date.now();
    // In transe de cate 3: secvential, fiecare poza insemna trei asteptari in
    // lant (citirea originalului, digestia, scrierea amprentei), iar bugetul
    // de 20 s se consuma mai mult pe latente decat pe munca. In paralel mic,
    // acelasi buget amprenteaza mai multe poze, fara varf de memorie (un
    // original in mana per fir). Bugetul se verifica intre transe, ca pana
    // acum — o transa inceputa se termina, deci depasirea maxima e o transa.
    for (let start = 0; start < targets.length; start += HASH_CONCURRENCY) {
      if (Date.now() - started > TIME_BUDGET_MS) break;
      await Promise.all(targets.slice(start, start + HASH_CONCURRENCY).map(async id => {
        try {
          const original = await db.originals.get(id);
          if (!original) return;
          const hash = await sha256Hex(original.blob);
          if (!hash) return;
          await db.photos.update(id, { sha256: hash });
          done++;
        } catch { /* poza rămâne pe regula veche */ }
      }));
    }
    try { localStorage.setItem(LAST_RUN_KEY, String(now)); } catch { /* neesențial */ }
    return done;
  } catch {
    return done;
  } finally {
    running = false;
  }
}
