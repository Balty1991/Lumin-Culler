import { db } from '../core/db';
import { useStore, type PhotoView } from '../state/store';
import { hasNamedDefect } from '../core/importPipeline';
import { blendWithPrior, buildTasteModel, preferModel, readTasteModel, usableTaste, writeTasteModel, type TastePair, type TasteSample } from '../core/learning/personalTaste';
import { readPairs } from '../core/learning/pairs';
import { photoTime } from './days';
import { PEOPLE_TAG, peopleInFrame } from '../core/contentNotes';

/**
 * lumin/tasteApply.ts
 * Modelul de gust personal (core/learning/personalTaste.ts) pus la lucru:
 *  - se antrenează din pozele hotărâte de om (păstrate / scoase) care au amprentă CLIP;
 *  - dacă ghicește bine alegeri nevăzute (≥70%), ajustează deciziile AI-ului:
 *      foarte probabil păstrată (≥85%), încă „de ales” și fără cusur → păstrată (vezi tasteActions);
 *      foarte probabil scoasă (≤15%), fără oameni → „Nu păstrez” (din „de ales”) sau „de ales” (din păstrate);
 *      cu oameni, niciodată scoasă: cel mult rămâne „de ales”.
 * Deciziile omului nu se ating.
 */
let running = false;

/** Din fiecare serie: fiecare poză păstrată de om față de fiecare poză scoasă de om (cel mult 6 pe serie). */
export function seriesPairs(photos: readonly { id: string; groupId?: string | null; status: string; aiDecided?: boolean; aside?: unknown }[]): { w: string; l: string }[] {
  const groups = new Map<string, { kept: string[]; dropped: string[] }>();
  for (const p of photos) {
    if (!p.groupId || p.aiDecided !== false || p.aside) continue;
    const g = groups.get(p.groupId) ?? { kept: [], dropped: [] };
    if (p.status === 'selected') g.kept.push(p.id); else if (p.status === 'rejected') g.dropped.push(p.id);
    groups.set(p.groupId, g);
  }
  const out: { w: string; l: string }[] = [];
  for (const g of groups.values()) {
    let n = 0;
    for (const w of g.kept) for (const l of g.dropped) if (n++ < 6) out.push({ w, l });
  }
  return out;
}

/** Ce citește tasteActions dintr-o poză (un subset din PhotoView). */
export type TastePhoto = Pick<PhotoView, 'id' | 'status' | 'aiDecided' | 'aside' | 'groupId' | 'faceCount' | 'allEyesOpen' | 'aiScore'
  | 'sharpness' | 'exposure' | 'highlightClipping' | 'shadowClipping' | 'groupEyesOpenRatio' | 'subjectInFocus'
  | 'peakSharpness' | 'motionRatio' | 'brightLevel'> & Partial<Pick<PhotoView, 'petNames' | 'sceneTags' | 'contentNotes'>>;

/** Un animal în cadru (numit sau recunoscut): ca oamenii, nu e scos niciodată de gust. */
const PET = /^(cat|kitten|dog|puppy|pet|animal|bird|horse|rabbit|hamster)$/i;

/** Peste atât, gustul tău spune „ai păstra-o”; sub TASTE_DROP, „n-ai păstra-o”. */
const TASTE_KEEP = 0.85;
const TASTE_DROP = 0.15;

/**
 * Ce mută gustul, din pozele încă hotărâte de AI. Pură, ca să se poată testa.
 *
 * Gustul vine din amprenta CLIP, care spune CE e în poză, nu dacă e reușită:
 * o poză mișcată cu copilul tău seamănă perfect cu pozele pe care le păstrezi.
 * De aceea gustul nu are voie să păstreze singur:
 *  - o poză cu un cusur numit (mișcată, prost expusă, ochii închiși, subiectul neclar);
 *  - o poză deja la „Nu păstrez” (acolo a ajuns pentru un cusur, sau fiindcă era
 *    dublura mai slabă dintr-o serie — „de ales” înseamnă doar ce e încă nehotărât);
 *  - un al doilea cadru dintr-o serie care are deja unul păstrat (raportat de
 *    multe ori: „toate pozele aproape identice păstrate”).
 */
export function tasteActions(
  photos: readonly TastePhoto[],
  probOf: (p: TastePhoto) => number | undefined,
  /** Oameni fără față găsită (CLIP îi vede: din spate, cu glugă). Fără el, doar fețele și etichetele. */
  peopleOf?: (p: TastePhoto) => boolean
): { keep: string[]; toReview: string[]; drop: string[] } {
  const seriesKept = new Set(photos.filter(p => p.groupId && p.status === 'selected').map(p => p.groupId as string));
  const keep: string[] = [], toReview: string[] = [], drop: string[] = [];
  for (const p of photos) {
    if (p.aiDecided === false || p.aside) continue;
    const prob = probOf(p);
    if (prob === undefined) continue;
    // Plasa de siguranță (core/trustGuard.ts): oamenii și animalele nu sunt scoși de gust.
    // Găsit la QA: o poză cu câinele, fără oameni, ieșea „Nu păstrez” doar din gust.
    // Și oamenii fără față găsită (găsit la verificare: copilul din spate, fără față, putea fi scos
    // de gust imediat după ce plasa de după CLIP îl adusese înapoi „de decis”).
    const people = (p.faceCount ?? 0) > 0 || (p.petNames?.length ?? 0) > 0 || (p.sceneTags ?? []).some(t => PET.test(t) || PEOPLE_TAG.test(t))
      || (p.contentNotes ?? []).includes('peopleFar') || (peopleOf?.(p) ?? false);
    if (prob >= TASTE_KEEP) {
      const undecided = p.status !== 'selected' && p.status !== 'rejected';
      if (!undecided || p.allEyesOpen === false || hasNamedDefect(p)) continue;
      if (p.groupId && seriesKept.has(p.groupId)) continue;
      keep.push(p.id);
      if (p.groupId) seriesKept.add(p.groupId);
    } else if (prob <= TASTE_DROP && !people) {
      if (p.status === 'selected') toReview.push(p.id);
      else if (p.status !== 'rejected') drop.push(p.id);
    }
  }
  return { keep, toReview, drop };
}

export interface TasteRun { trained: boolean; accuracy: number; n: number; kept: number; dropped: number }

export async function trainAndApplyTaste(): Promise<TasteRun | null> {
  if (running) return null;
  running = true;
  try {
    const st = useStore.getState();
    const decided = st.photos.filter(p => p.aiDecided === false && !p.aside && (p.status === 'selected' || p.status === 'rejected'));
    const decidedA = await db.analyses.bulkGet(decided.map(p => p.id));
    const samples: TasteSample[] = [];
    // Grupul = ziua: validarea nu pune poze din același eveniment și la antrenare și la test.
    const day = (p: (typeof decided)[number]) => { const d = new Date(photoTime(p)); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
    decided.forEach((p, i) => {
      const e = decidedA[i]?.clipEmbedding;
      if (e?.length) samples.push({ x: e, y: p.status === 'selected' ? 1 : 0, g: day(p) });
    });
    // Perechile „asta, nu aia” din compararea cadrelor.
    // Plus perechile implicite din serii: în aceeași rafală, ce a păstrat omul față de ce a scos.
    const rawPairs = [...readPairs(), ...seriesPairs(st.photos)];
    const pairIds = [...new Set(rawPairs.flatMap(p => [p.w, p.l]))];
    const pairA = pairIds.length ? await db.analyses.bulkGet(pairIds) : [];
    const embOf = new Map(pairIds.map((id, i) => [id, pairA[i]?.clipEmbedding]));
    const byId = new Map(st.photos.map(p => [p.id, p]));
    const pairs: TastePair[] = [];
    for (const r of rawPairs) {
      const w = embOf.get(r.w), l = embOf.get(r.l);
      const pw = byId.get(r.w);
      if (w?.length && l?.length) pairs.push({ w, l, g: pw ? day(pw) : undefined });
    }
    const stored = readTasteModel();
    const fresh = buildTasteModel(samples, Date.now(), pairs);
    // Modelul nou rulează în umbră: îl înlocuiește pe cel vechi doar dacă e cel puțin la fel de bun.
    const model = fresh ? preferModel(fresh, stored) : stored;
    if (fresh && model === fresh) writeTasteModel(fresh);
    if (!usableTaste(model)) return { trained: !!fresh, accuracy: (model as { accuracy?: number } | null)?.accuracy ?? 0, n: samples.length, kept: 0, dropped: 0 };

    // Gustul fiecărei poze (și a celor hotărâte), ținut în memorie: „cele mai frumoase” din
    // amintiri, colaje și raportul de dimineață le alege după gustul omului, nu doar după CLIP.
    const all = st.photos;
    const allA = await db.analyses.bulkGet(all.map(p => p.id));
    const tasteById = new Map<string, number>();
    all.forEach((p, i) => { const e = allA[i]?.clipEmbedding; if (e?.length) tasteById.set(p.id, Math.round(blendWithPrior(model, e, p.aiScore / 100) * 1000) / 1000); });
    if (tasteById.size) useStore.setState(s => ({ photos: s.photos.map(p => (tasteById.has(p.id) ? { ...p, tasteP: tasteById.get(p.id) } : p)) }));

    const embOfAll = new Map(all.map((p, i) => [p.id, allA[i]?.clipEmbedding]));
    const { keep, toReview, drop } = tasteActions(st.photos, p => {
      const e = embOfAll.get(p.id);
      return e?.length ? blendWithPrior(model, e, p.aiScore / 100) : undefined;
    }, p => {
      const e = embOfAll.get(p.id);
      return (p.faceCount ?? 0) === 0 && !!e && peopleInFrame({ clipEmbedding: e });
    });
    const kept = keep.length ? await st.promoteAutoPicks(keep) : 0;
    if (toReview.length) await useStore.getState().softenAutoKeeps(toReview);
    const dropped = drop.length ? await useStore.getState().demoteAutoPicks(drop) : 0;
    return { trained: !!fresh && model === fresh, accuracy: model.accuracy, n: model.n, kept, dropped };
  } catch {
    return null;
  } finally {
    running = false;
  }
}
