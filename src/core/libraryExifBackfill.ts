/**
 * core/libraryExifBackfill.ts
 * Fusul orar al capturii, si pentru biblioteca veche.
 *
 * De la etapa EXIF (12 dec. 2026), importul citeste OffsetTimeOriginal si
 * salveaza `capturedOffsetMin` pe poza, cu `capturedAt` corectat la momentul
 * adevarat — dar pozele importate inainte au ramas cu ora de perete citita in
 * fusul telefonului, deci o poza de calatorie poate sta pe ziua gresita.
 *
 * Trecerea asta umple golul din originalele pastrate in baza (db.originals),
 * ca umplerea de amprente (libraryHashBackfill): cel mult o data pe zi, cu
 * buget de timp, doar cand omul nu atinge ecranul. Reciteste doar capul
 * fisierului (primii 128 KB, cat citeste si importul pentru EXIF) si scrie
 * inapoi DOAR cand gaseste un decalaj: capturedAt corectat + capturedOffsetMin.
 * Pozele fara original in baza (importate din galeria telefonului, unde
 * originalul ramane la sistem) nu pot fi corectate de aici si raman cum sunt.
 */
import { db } from './db';
import { parseExif } from './exifParser';
import { waitForUserIdle } from './userIdle';

const LAST_RUN_KEY = 'cherrypic.exifTzBackfill.lastRun';
const MIN_INTERVAL_MS = 24 * 3600 * 1000;
const TIME_BUDGET_MS = 20_000;
const CONCURRENCY = 3;
/** Cat citeste si importul pentru EXIF (importPipeline.EXIF_SNIFF_BYTES). */
const SNIFF_BYTES = 131072;

let running = false;

/**
 * Corecteaza fusul capturii pentru pozele vechi care au originalul in baza.
 * Intoarce cate poze au fost corectate la trecerea asta. Nu arunca.
 */
export async function backfillLibraryExifTz(now = Date.now()): Promise<number> {
  if (running) return 0;
  try {
    const last = Number(localStorage.getItem(LAST_RUN_KEY) ?? 0);
    if (last > 0 && now - last < MIN_INTERVAL_MS) return 0;
  } catch { /* fara localStorage, trecerea merge oricum */ }
  running = true;
  let done = 0;
  try {
    await waitForUserIdle();
    // Tintele: poze cu data din EXIF (capturedAtExact), dar fara fusul capturii.
    // Doar pozele care AU original in baza (restul nu se pot corecta de aici) si
    // care n-au fost deja citite fara rezultat: altfel bugetul zilnic se consuma
    // mereu pe aceleasi poze de la inceputul listei.
    const withOriginal = new Set(await db.originals.toCollection().primaryKeys());
    const targets: string[] = [];
    await db.photos.each(p => {
      if (p.capturedAtExact && p.capturedOffsetMin === undefined && !p.exifTzChecked && withOriginal.has(p.id)) targets.push(p.id);
    });
    const started = Date.now();
    for (let start = 0; start < targets.length; start += CONCURRENCY) {
      if (Date.now() - started > TIME_BUDGET_MS) break;
      await Promise.all(targets.slice(start, start + CONCURRENCY).map(async id => {
        try {
          const original = await db.originals.get(id);
          if (!original) return;
          const buf = await original.blob.slice(0, SNIFF_BYTES).arrayBuffer();
          const exif = parseExif(buf);
          if (exif.capturedOffsetMin === undefined || exif.capturedAt === undefined) {
            await db.photos.update(id, { exifTzChecked: true });
            return;
          }
          await db.photos.update(id, { capturedOffsetMin: exif.capturedOffsetMin, capturedAt: exif.capturedAt });
          done++;
        } catch { /* poza ramane cum era */ }
      }));
    }
    try { localStorage.setItem(LAST_RUN_KEY, String(now)); } catch { /* neesential */ }
    return done;
  } catch {
    return done;
  } finally {
    running = false;
  }
}
