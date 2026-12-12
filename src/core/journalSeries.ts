/**
 * core/journalSeries.ts
 * „Jurnalul deschide toată seria": un rând de jurnal de tip 'series' spune că
 * AI-ul a păstrat un cadru dintr-o serie și le-a retrogradat pe celelalte.
 * Ecranul de jurnal deschidea până acum doar poza păstrată — cadrele
 * retrogradate, exact cele pe care omul ar vrea să le verifice, nu se puteau
 * vedea de acolo. Funcția de aici reconstruiește seria întreagă, ca rândul
 * să deschidă vizualizatorul cu toate cadrele: păstratul primul, apoi restul.
 *
 * CE LIPSEȘTE DIN DATE (și de ce funcția lucrează cu ce există):
 * înregistrarea de jurnal 'series' (AiJournalRecord) păstrează doar
 * `photoId` (cadrul păstrat), `count` (câți membri avea seria) și `changed`
 * (câtor membri le-a schimbat starea) — NU lista membrilor și NU id-ul
 * seriei (vezi locul scrierii, importPipeline: recordAiActivity primește
 * doar bestId/count/changed, deși memberIds există acolo).
 * În schimb, fiecare poză din serie poartă pe ea `groupId` (db.ts,
 * scris la grupare pe toți membrii). Deci seria se regăsește prin poza
 * păstrată: membrii ei sunt pozele din sursă cu același groupId.
 *
 * LIMITE asumate, spuse pe față:
 * - `changed` e doar un număr: CARE cadre au fost retrogradate atunci nu se
 *   mai poate ști (stările s-au putut schimba între timp). Funcția întoarce
 *   toți membrii actuali ai grupului, nu doar pe cei retrogradați la vremea
 *   faptei — pentru verificare, omul trebuie să-i vadă pe toți oricum.
 * - Dacă poza păstrată nu mai are groupId (poze de dinaintea grupării sau
 *   grupare neaplicată), seria nu se poate reconstrui: rezultatul e doar
 *   cadrul păstrat, adică exact comportamentul de azi.
 * - Dacă poza păstrată nu e în sursa primită, rezultatul e gol — apelantul
 *   decide rezerva (vezi instrucțiunea de cablare din raportul val4-c3).
 *
 * Funcție PURĂ: sursa de poze vine ca parametru (în producție, rândurile din
 * db.photos; în teste, o listă simplă). Nu atinge baza de date.
 */
import type { AiJournalRecord, PhotoRecord } from './db';

/** Din înregistrarea de jurnal ne trebuie doar felul faptei și poza păstrată. */
export type JournalSeriesEntry = Pick<AiJournalRecord, 'kind' | 'photoId'>;

/** Din poză ne trebuie doar identitatea, seria ei și momentul captării. */
export type SeriesPhotoRef = Pick<PhotoRecord, 'id' | 'groupId' | 'capturedAt'>;

/**
 * Id-urile seriei întregi pentru un rând de jurnal, în ordinea de deschidere
 * a vizualizatorului: cadrul păstrat primul, apoi ceilalți membri ai
 * grupului, în ordinea captării (cele fără moment cunoscut la urmă;
 * egalitățile se despart după id, ca ordinea să fie stabilă).
 *
 * Întoarce [] când rândul nu e o faptă 'series', când nu are poză păstrată
 * sau când poza păstrată lipsește din sursă. Întoarce [păstrat] când seria
 * are un singur cadru sau când păstratul nu poartă groupId.
 */
export function seriesPhotoIds(
  entry: JournalSeriesEntry,
  photos: readonly SeriesPhotoRef[]
): string[] {
  if (entry.kind !== 'series' || !entry.photoId) return [];
  const keeper = photos.find(p => p.id === entry.photoId);
  if (!keeper) return [];
  if (!keeper.groupId) return [keeper.id];
  const rest = photos
    .filter(p => p.id !== keeper.id && p.groupId === keeper.groupId)
    .sort((a, b) =>
      (a.capturedAt ?? Number.POSITIVE_INFINITY) - (b.capturedAt ?? Number.POSITIVE_INFINITY)
      || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
  return [keeper.id, ...rest.map(p => p.id)];
}
