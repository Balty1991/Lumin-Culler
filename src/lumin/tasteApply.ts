import { db } from '../core/db';
import { clipVectorsOf } from '../core/photoVectors';
import { yieldToUi } from '../core/yieldToUi';
import { trainTaste } from '../core/learning/tasteTrain';
import { useStore, type PhotoView } from '../state/store';
import { hasNamedDefect } from '../core/importPipeline';
import { blendWithPrior, forgetTasteModel, preferModel, readTasteModel, usableTaste, writeTasteModel, type TastePair, type TasteSample } from '../core/learning/personalTaste';
import { forgetPairs, readPairs } from '../core/learning/pairs';
import { activeRules, readReasons, tasteWeight, type ReasonRule } from '../core/learning/reasons';
import { favoritePeople } from '../core/personTaste';
import { saidIn, withoutSaid } from '../core/likes';
import { photoTime } from './days';
import { settledAt } from '../core/settled';
import { PEOPLE_TAG, peopleInFrame } from '../core/contentNotes';

/**
 * lumin/tasteApply.ts
 * Modelul de gust personal (core/learning/personalTaste.ts) pus la lucru:
 *  - se antrenează din pozele hotărâte de om (păstrate / scoase) care au amprentă CLIP;
 *  - dacă ghicește bine alegeri nevăzute (≥70%), ajustează deciziile AI-ului:
 *      foarte probabil păstrată (≥85%), încă „de ales” și fără cusur → păstrată (vezi tasteActions);
 *      foarte probabil scoasă (≤15%), fără oameni → „Nu păstrez” (din „de ales”);
 *      păstrată de AI, dar sub 50% → „de ales”; cu oameni, niciodată scoasă.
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
  | 'peakSharpness' | 'motionRatio' | 'brightLevel' | 'faceEdge' | 'faceEdgeFine' | 'faceStreak' | 'frameEdge' | 'sweepEdge' | 'sweepStreak' | 'lensCover'> & Partial<Pick<PhotoView, 'petNames' | 'personNames' | 'sceneTags' | 'contentNotes'>>;

/** Un animal în cadru (numit sau recunoscut): ca oamenii, nu e scos niciodată de gust. */
const PET = /^(cat|kitten|dog|puppy|pet|animal|bird|horse|rabbit|hamster)$/i;

/** Peste atât, gustul tău spune „ai păstra-o”; sub TASTE_DROP, „n-ai păstra-o”. */
const TASTE_KEEP = 0.85;
const TASTE_DROP = 0.15;
/** Cu cineva drag, când omul a spus că asta bate claritatea: nota mică a unei poze neclare n-o mai ține pe loc. */
const DEAR_KEEP = 0.6;
/** Sub mijloc, AI-ul înclină spre „nu”: nu mai are voie s-o țină singur la „Păstrate”. */
const TASTE_DOUBT = 0.5;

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
  peopleOf?: (p: TastePhoto) => boolean,
  /** Regulile ieșite din motivele omului (core/learning/reasons.ts) și numele celor dragi. */
  learned: { rules: ReadonlySet<ReasonRule>; loved: ReadonlySet<string> } = { rules: new Set(), loved: new Set() }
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
    const dear = learned.rules.has('loved') && (p.personNames ?? []).some(n => learned.loved.has(n));
    if (prob >= (dear ? DEAR_KEEP : TASTE_KEEP)) {
      const undecided = p.status !== 'selected' && p.status !== 'rejected';
      if (!undecided || p.allEyesOpen === false) continue;
      const names = p.personNames ?? [];
      // Omul a spus de mai multe ori că un om drag contează mai mult decât claritatea.
      if (hasNamedDefect(p) && !dear) continue;
      if (learned.rules.has('strangers') && (p.faceCount ?? 0) > 0 && !names.length) continue;
      if (p.groupId && seriesKept.has(p.groupId)) continue;
      keep.push(p.id);
      if (p.groupId) seriesKept.add(p.groupId);
    } else if (prob <= TASTE_DROP && !people && p.status !== 'selected' && p.status !== 'rejected') {
      drop.push(p.id);
    } else if (p.status === 'selected' && prob < TASTE_DOUBT) {
      // Fără oameni și animale: o poză cu ei păstrată în plus nu pierde pe nimeni, iar întrebată din nou doar obosește.
      if (!people) toReview.push(p.id);
    }
  }
  return { keep, toReview, drop };
}

const SIGNATURE_KEY = 'cp.taste.learnedFrom';
/** Amprenta alegerilor din care s-a învățat: aceeași = nimic nou, deci nu se mai antrenează (0,5–2 s, cu ecranul blocat). */
export function tasteSignature(samples: readonly { id: string; y: 0 | 1 }[], pairs: readonly { w: string; l: string }[]): string {
  const parts = [...samples.map(s => `${s.id}:${s.y}`), ...pairs.map(p => `${p.w}>${p.l}`)].sort();
  let a = 0x811c9dc5, b = 5381;
  for (const part of parts) {
    for (let i = 0; i < part.length; i++) { const c = part.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) + c) | 0; }
    a = Math.imul(a ^ 10, 0x01000193);
  }
  return `${parts.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}
function learnedFrom(): string | null { try { return localStorage.getItem(SIGNATURE_KEY); } catch { return null; } }

const FORGOT_KEY = 'cp.taste.from';
/**
 * „Uită ce a învățat”: și modelul de gust. Alegerile vechi rămân pe poze, deci fără clipa asta s-ar fi învățat la loc,
 * la fel, la prima pornire.
 */
export function forgetTaste(now = Date.now()): void {
  forgetTasteModel(); forgetPairs();
  try { localStorage.removeItem(SIGNATURE_KEY); localStorage.setItem(FORGOT_KEY, String(now)); } catch { /* fără stocare */ }
  useStore.setState(s => ({ photos: s.photos.map(p => (p.tasteP === undefined ? p : { ...p, tasteP: undefined })) }));
}
/** Pozele alese de om de când a cerut să uit; `null` = n-a cerut niciodată, deci toate. */
async function chosenSinceForgot(): Promise<ReadonlySet<string> | null> {
  let from = 0;
  try { from = Number(localStorage.getItem(FORGOT_KEY)) || 0; } catch { /* fără stocare */ }
  if (!from) return null;
  const ids = new Set<string>();
  await db.corrections.where('ts').above(from).each(c => { ids.add(c.photoId); });
  return ids;
}

const APPLY_PAGE = 400;
async function vectorsOf(ids: readonly string[]): Promise<Map<string, number[]>> {
  const got = ids.length ? await clipVectorsOf(ids) : new Map<string, ArrayLike<number>>();
  return new Map([...got].map(([id, v]) => [id, Array.from(v)]));
}

export interface TasteRun { trained: boolean; accuracy: number; n: number; kept: number; dropped: number }

export async function trainAndApplyTaste(): Promise<TasteRun | null> {
  if (running) return null;
  running = true;
  try {
    const st = useStore.getState();
    const since = await chosenSinceForgot();
    const decided = st.photos.filter(p => (!since || since.has(p.id)) && p.aiDecided === false && !p.aside && (p.status === 'selected' || p.status === 'rejected'));
    // Doar vectorii, nu rândurile întregi (cu amprentele fețelor): la mii de alegeri, sute de MB degeaba.
    const decidedV = await vectorsOf(decided.map(p => p.id));
    const samples: TasteSample[] = [];
    const seen: { id: string; y: 0 | 1 }[] = [];
    // Grupul = ziua: validarea nu pune poze din același eveniment și la antrenare și la test.
    const day = (p: (typeof decided)[number]) => { const d = new Date(photoTime(p)); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
    const whyOf = new Map(readReasons().map(r => [r.id, r]));
    decided.forEach(p => {
      const e = decidedV.get(p.id);
      if (!e?.length) return;
      const y = p.status === 'selected' ? 1 : 0;
      const why = whyOf.get(p.id);
      // Motivul rămas de la o alegere pe care omul a întors-o între timp nu mai contează.
      const times = tasteWeight(why && why.kept === (y === 1) ? why.r : undefined);
      for (let k = 0; k < times; k++) { samples.push({ x: e, y, g: day(p) }); seen.push({ id: p.id, y }); }
    });
    // Perechile „asta, nu aia” din compararea cadrelor.
    // Plus perechile implicite din serii: în aceeași rafală, ce a păstrat omul față de ce a scos.
    const rawPairs = [...readPairs(), ...seriesPairs(since ? decided : st.photos)];
    const pairIds = [...new Set(rawPairs.flatMap(p => [p.w, p.l]))];
    const embOf = await vectorsOf(pairIds);
    const byId = new Map(st.photos.map(p => [p.id, p]));
    const pairs: TastePair[] = [];
    const seenPairs: { w: string; l: string }[] = [];
    for (const r of rawPairs) {
      const w = embOf.get(r.w), l = embOf.get(r.l);
      const pw = byId.get(r.w);
      if (!w?.length || !l?.length) continue;
      pairs.push({ w, l, g: pw ? day(pw) : undefined });
      seenPairs.push(r);
    }
    const stored = readTasteModel();
    const signature = tasteSignature(seen, seenPairs);
    const fresh = learnedFrom() === signature ? null : await trainTaste(samples, pairs);
    try { localStorage.setItem(SIGNATURE_KEY, signature); } catch { /* fără stocare: se antrenează iar */ }
    // Modelul nou rulează în umbră: îl înlocuiește pe cel vechi doar dacă e cel puțin la fel de bun.
    const model = fresh ? preferModel(fresh, stored) : stored;
    if (fresh && model === fresh) writeTasteModel(fresh);
    if (!usableTaste(model)) return { trained: !!fresh, accuracy: (model as { accuracy?: number } | null)?.accuracy ?? 0, n: samples.length, kept: 0, dropped: 0 };

    // Gustul fiecărei poze (și a celor hotărâte), ținut în memorie: „cele mai frumoase” din
    // amintiri, colaje și raportul de dimineață le alege după gustul omului, nu doar după CLIP.
    // Pe pagini, cu cedare între ele: toată biblioteca deodată ținea ecranul blocat și toți vectorii în memorie.
    const tasteById = new Map<string, number>();
    const probById = new Map<string, number>();
    const people = new Set<string>();
    for (let i = 0; i < st.photos.length; i += APPLY_PAGE) {
      const page = st.photos.slice(i, i + APPLY_PAGE);
      const vectors = await vectorsOf(page.map(p => p.id));
      for (const p of page) {
        const e = vectors.get(p.id);
        if (!e?.length) continue;
        const prob = blendWithPrior(model, e, p.aiScore / 100);
        // Ce a bifat omul coboară poza, dar nu o scoate: pentru „Nu păstrez” trebuie să ajungă gustul și fără el.
        const said = prob <= TASTE_DROP ? saidIn(p.aiFactors) : 0;
        probById.set(p.id, said < 0 && blendWithPrior(model, e, withoutSaid(p.aiScore / 100, said)) > TASTE_DROP ? TASTE_DROP + 0.01 : prob);
        tasteById.set(p.id, Math.round(prob * 1000) / 1000);
        // Oamenii fără față contează doar la ce ar scoate gustul: acolo se caută, nu la fiecare poză.
        if (prob <= TASTE_DROP && (p.faceCount ?? 0) === 0 && peopleInFrame({ clipEmbedding: e })) people.add(p.id);
      }
      await yieldToUi();
    }
    if (tasteById.size) useStore.setState(s => ({ photos: s.photos.map(p => (tasteById.has(p.id) ? { ...p, tasteP: tasteById.get(p.id) } : p)) }));

    // Statusurile de acum: între pagini omul poate să fi hotărât.
    const { keep, toReview, drop } = tasteActions(useStore.getState().photos, p => probById.get(p.id), p => people.has(p.id),
      { rules: activeRules(), loved: new Set(favoritePeople().map(f => f.name)) });
    const kept = keep.length ? await st.promoteAutoPicks(keep) : 0;
    // Regula „sub mijloc te întreb” e din 4.1: păstratele de dinainte nu se golesc singure la actualizare.
    const settled = settledAt(), newer = new Set(useStore.getState().photos.filter(p => p.importedAt > settled).map(p => p.id));
    const doubt = toReview.filter(id => newer.has(id));
    if (doubt.length) await useStore.getState().softenAutoKeeps(doubt);
    const dropped = drop.length ? await useStore.getState().demoteAutoPicks(drop) : 0;
    return { trained: !!fresh && model === fresh, accuracy: model.accuracy, n: model.n, kept, dropped };
  } catch {
    return null;
  } finally {
    running = false;
  }
}
