import { registerPlugin, Capacitor } from '@capacitor/core';
import { db } from '../core/db';
import { waitForUserIdle } from '../core/userIdle';
import { useStore } from '../state/store';
import { ownPhoto } from './coverable';
import { clusterByMeanSimilarity } from '../core/sfaceClustering';
import { centre, childLevel, CHILD_FACE, dot, faceVec, groupFaces, likeness, noHuman, weakFace, type FaceQuality } from '../core/faceSpace';
import { eachAnalysis, filterAnalyses } from '../core/photoVectors';

/**
 * lumin/faceIdentity.ts
 * Cine e în poză, pe telefon, cu un model care are voie în Play: SFace
 * (Apache-2.0, plugins/FaceEmbedPlugin.kt). Trei pași:
 * 1. amprenta fiecărei fețe încă fără amprentă (în fundal, câte o poză);
 * 2. fețele fără nume, grupate după asemănare — „Cine e? (12 poze)”;
 * 3. fețele noi care seamănă clar cu cineva numit primesc numele singure.
 *
 * Amprenta se ține pe fața din analiză (`embedding`), marcată cu modelul ei
 * (`embeddingModel: 'sface2'`), ca să nu se amestece cu amprentele altui model.
 */
interface FaceEmbedApi {
  embedFaces(options: { uri: string; boxes: [number, number, number, number][] }): Promise<{ embeddings: number[][]; aligned?: boolean[]; quality?: (FaceQuality | null)[] }>;
}
const FaceEmbed = registerPlugin<FaceEmbedApi>('FaceEmbed');

// „sface2”: fața îndreptată după ochi, nas și gură înainte de amprentă (FaceEmbedPlugin).
// Amprentele „sface” (fără îndreptare) amestecau oamenii (raportat 10 dec.: „încurcă persoanele
// foarte mult”); se refac toate, iar numele puse de aplicație cu ele se pun din nou.
export const MODEL = 'sface2';
/**
 * Pragurile, măsurate pe 424 de fețe reale și pe o familie-test (docs/EVAL_IDENTITATE.md), pentru
 * asemănarea din core/faceSpace.ts. Mai bine doi „Ada” de unit decât doi copii amestecați.
 */
/** Același om, la grupare, față de centrul grupului (prima pereche cere 0,46). */
export const SAME_PERSON = 0.42;
/** Recunoașterea automată cere mai mult: un nume greșit e mai rău decât niciunul. */
export const AUTO_NAME = 0.5;
const AUTO_MARGIN = 0.08;
/**
 * Fețe prea mici dau amprente nesigure. Coborât de la 0,004: în pozele „în larg”
 * (un copil întreg, de la câțiva metri) fața are ~0,1–0,3% din cadru și era
 * sărită — raportat: „a văzut decât 2 poze cu persoana, deși erau mai multe”.
 * Fețele mici se decupează acum din poza la rezoluție mare (FaceEmbedPlugin).
 */
const MIN_FACE_AREA = 0.0008;
/**
 * Aceeași zi, același om: o față care seamănă destul (peste SAME_PERSON) cu
 * cineva recunoscut sigur în aceeași zi primește numele — fotografiile unei
 * ieșiri au de obicei aceiași oameni, iar fețele mici nu ating pragul strict.
 */
const SAME_DAY_NAME = 0.46;
/**
 * Capturile de ecran, documentele și cardurile făcute de Cherrypic nu intră la oameni: fețele din
 * ele sunt de pe un ecran (raportat: coperta „CHERRYPIC” și „Compar cu Andrei” în albumul unui copil).
 */
function asidePhotoIds(): Set<string> {
  return new Set(useStore.getState().photos.filter(p => p.aside || !ownPhoto(p)).map(p => p.id));
}
const DAY_MS = 86_400_000;

/** `aligned`: amprenta făcută pe fața îndreptată (false = decupaj simplu, punctele feței negăsite). */
type Face = { aligned?: boolean; quality?: FaceQuality | null; confirmed?: boolean; notHuman?: boolean; box: [number, number, number, number]; isBlinking?: boolean; personId: string | null; personName?: string | null; embedding?: number[]; embeddingModel?: string; notPersonIds?: string[]; autoNamed?: boolean; similarity?: number };

export function canEmbedFaces(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('FaceEmbed');
}

export function cosine(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || !a.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export interface FaceRef { photoId: string; faceIndex: number; box: [number, number, number, number]; embedding: number[]; notPersonIds?: string[]; /** Ochi închiși la analiză: amprentă nesigură, fără nume automat. */ blinking?: boolean; /** Fața n-a putut fi îndreptată: fără nume automat (o poate numi omul). */ unaligned?: boolean; quality?: FaceQuality | null }

/** Grupare simplă: fiecare față intră în grupul cu media cea mai apropiată, peste prag. */
export function clusterFaces(faces: readonly FaceRef[], threshold = SAME_PERSON): FaceRef[][] {
  // Algoritmul trăiește în core/sfaceClustering.ts (funcție pură, fără
  // Capacitor/bază de date), ca același calcul să poată rula și în workerul
  // de grupare (core/faceClusterPool.ts) — aici rămâne doar delegarea, cu
  // pragul implicit al modulului.
  return clusterByMeanSimilarity(faces, threshold);
}

/** Toate fețele cu amprentă SFace, cu sau fără nume. */
/** Ziua fiecărei poze (ora capturii sau, lipsă, a importului). */
async function photoDays(): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  await db.photos.each(p => {
    const t = p.capturedAt ?? p.importedAt;
    if (t) out.set(p.id, Math.floor((t - new Date(t).getTimezoneOffset() * 60_000) / DAY_MS));
  });
  return out;
}

export async function readSfaceFaces(): Promise<{ named: Map<string, number[][]>; unnamed: FaceRef[]; namedDays: Set<string>; /** „om:poză” unde omul are deja o față. */ taken: Set<string> }> {
  const named = new Map<string, number[][]>();
  const poor = new Map<string, number[][]>();
  const taken = new Set<string>();
  const unnamed: FaceRef[] = [];
  const namedPhotos: { personId: string; photoId: string }[] = [];
  // Una câte una, nu toată baza în memorie dintr-odată (cu mii de poze, zeci de MB).
  await eachAnalysis(a => {
    (a.faces as Face[] | undefined ?? []).forEach((f, faceIndex) => {
      if (f.personId) taken.add(`${f.personId}:${a.photoId}`);
      if (f.embeddingModel !== MODEL || !f.embedding?.length) return;
      if (f.personId) {
        // Reper devine doar fața numită de om. Cele recunoscute de aplicație (autoNamed, sau cu
        // scor de potrivire de la import) nu: altfel o greșeală le atrage pe următoarele.
        // Nici amprentele nealiniate (fața neîndreptată): nu se compară cu cele aliniate (audit P1-3).
        if (f.autoNamed || f.similarity !== undefined || f.aligned === false) return;
        // O față slabă e reper doar când omul n-are alta.
        const into = weakFace({ embedding: f.embedding, box: f.box, blinking: f.isBlinking, quality: f.quality }) ? poor : named;
        into.set(f.personId, [...(into.get(f.personId) ?? []), f.embedding]);
        namedPhotos.push({ personId: f.personId, photoId: a.photoId });
      } else {
        if (f.notHuman || noHuman(f.quality)) return;
        unnamed.push({ photoId: a.photoId, faceIndex, box: f.box, embedding: f.embedding, notPersonIds: f.notPersonIds, blinking: !!f.isBlinking, unaligned: f.aligned === false, quality: f.quality });
      }
    });
  });
  for (const [id, list] of poor) if (!named.has(id)) named.set(id, list);
  let namedDays = new Set<string>();
  if (namedPhotos.length) {
    const dayOf = await photoDays();
    namedDays = new Set(namedPhotos.flatMap(n => { const d = dayOf.get(n.photoId); return d === undefined ? [] : [`${n.personId}:${d}`]; }));
  }
  return { named, unnamed, namedDays, taken };
}

/**
 * Fără amprentă încă, cu una făcută înainte să notăm cât de bine se vede fața, sau fără nume și fără
 * `norm` (4.0.1): se mai citește o dată, ca pisica și desenele să plece singure de la „Alte fețe”.
 */
const unread = (f: Face) => !f.notHuman && f.box[2] * f.box[3] >= MIN_FACE_AREA && (f.embeddingModel !== MODEL || (!!f.embedding?.length && (f.quality === undefined || (!f.personId && !!f.quality && f.quality.norm === undefined))));

let running: Promise<number> | null = null;
/** Omul se uită chiar la Oameni: fețele se învață acum, nu „când stă telefonul”. */
let hurry = 0;
export function hurryFaces(): () => void { hurry++; return () => { hurry--; }; }

/**
 * Calculează amprentele lipsă. Întoarce câte fețe noi au primit amprentă.
 * O singură rulare odată; poate fi chemată oricând (după import, la Oameni).
 */
export function embedMissingFaces(onProgress?: (done: number, total: number) => void): Promise<number> {
  if (!canEmbedFaces()) return Promise.resolve(0);
  if (running) { again = true; return running; }
  running = (async () => {
    let all = 0;
    do { again = false; all += await embedOnce(onProgress); } while (again);
    return all;
  })().finally(() => { running = null; });
  return running;
}

/**
 * Fețele găsite cât se lucra (cele mici, căutate după prima privire) se iau și ele la rând. Înainte, cererea nouă primea
 * lucrul vechi și ele așteptau până deschidea omul „Oameni” (raportat cu filmare: „analiza fețele doar când am intrat”).
 */
let again = false;
/** Câteva zeci de fețe nu merită așteptarea lungă: cu omul umblând prin aplicație, 25 de poze luau peste un minut. */
const FEW = 60, SHORT_WAIT = 500, LONG_WAIT = 4000;

async function embedOnce(onProgress?: (done: number, total: number) => void): Promise<number> {
    const photos = await db.photos.toArray();
    const uri = new Map(photos.map(p => [p.id, p.mediaUri]));
    // Doar analizele cu fețe încă fără amprentă: nu toată baza în memorie (cu mii de
    // poze ținea zeci de MB și se repeta la fiecare ~200 de poze citite).
    const todo = (await filterAnalyses(a => !!uri.get(a.photoId) && (a.faces as Face[] | undefined ?? [])
      .some(unread))).map(a => a.photoId);
    let made = 0;
    let cleared = 0;
    for (let i = 0; i < todo.length; i++) {
      if (!hurry) await waitForUserIdle(todo.length <= FEW ? SHORT_WAIT : LONG_WAIT);
      // Rândul de acum, nu cel din listă: între timp poza a putut fi recitită sau numită.
      const a = await db.analyses.get(todo[i]);
      if (!a) continue;
      const faces = [...(a.faces as Face[] | undefined ?? [])];
      const idx = faces.map((f, k) => (unread(f) ? k : -1)).filter(k => k >= 0);
      if (!idx.length) continue;
      try {
        const r = await FaceEmbed.embedFaces({ uri: uri.get(a.photoId)!, boxes: idx.map(k => faces[k].box) });
        const boxes = idx.map(k => faces[k].box.join());
        await db.transaction('rw', db.analyses, async () => {
          const now = await db.analyses.get(a.photoId);
          if (!now) return;
          const list = [...(now.faces as Face[] | undefined ?? [])];
          boxes.forEach((box, j) => {
            const k = list.findIndex(f => f.box.join() === box && unread(f));
            if (k < 0) return;
            const e = r.embeddings[j], f = list[k];
            // Un nume pus de aplicație cu amprenta veche nu mai e de încredere: se șterge și se pune
            // din nou (autoNameFaces) cu amprenta nouă. Numele puse de om rămân.
            const appNamed = !!f.personId && (f.autoNamed || !!f.similarity);
            list[k] = {
              // Și o încercare ratată se marchează, ca să nu se reia la nesfârșit.
              ...f, embedding: e?.length ? e : undefined, embeddingModel: MODEL, aligned: r.aligned?.[j] !== false, quality: r.quality?.[j] ?? null,
              ...(f.personId ? {} : { similarity: undefined }), ...(appNamed ? { personId: null, personName: null, autoNamed: undefined, similarity: undefined } : {})
            };
            if (appNamed) cleared++;
            if (e?.length) made++;
          });
          await db.analyses.update(a.photoId, { faces: list as typeof now.faces, knownFaceCount: list.filter(f => f.personId).length, strangerCount: list.filter(f => !f.personId).length });
        });
      } catch {
        // o poză care nu se mai poate citi nu oprește restul
      }
      onProgress?.(i + 1, todo.length);
    }
    // Reperele oamenilor, din amprentele noi ale fețelor numite de om; vederile, fără numele șterse.
    if (made || cleared) {
      await pruneMixedPeople().catch(() => 0);
      const { named } = await readSfaceFaces();
      await useStore.getState().reloadFaceIdentities(named).catch(() => undefined);
    }
    return made;
}

/** Sub atât (media asemănării cu celelalte fețe ale omului), fața numită e, foarte probabil, alt om. */
export const OUTLIER_BELOW = 0.2;

/**
 * Fețele unui om care nu seamănă cu niciuna dintre celelalte ale lui. Funcție pură: primește
 * amprentele (cel puțin 4, altfel nu se poate spune cine e „în plus”) și întoarce pozițiile lor.
 */
export function outlierFaces(embeddings: readonly (readonly number[])[], below = OUTLIER_BELOW): number[] {
  if (embeddings.length < 4) return [];
  const out: number[] = [];
  embeddings.forEach((e, i) => {
    let sum = 0;
    embeddings.forEach((o, j) => { if (j !== i) sum += likeness(e, o); });
    if (sum / (embeddings.length - 1) < below) out.push(i);
  });
  // Dacă jumătate ar fi „în plus”, grupul e prea amestecat ca să știm care e omul: nu se atinge.
  return out.length * 2 >= embeddings.length ? [] : out;
}

/**
 * Albumele numite dintr-un grup „Cine e?” care amesteca oameni (făcut cu amprentele vechi):
 * fețele care nu seamănă deloc cu restul pozelor omului își pierd numele și nu i se mai pun.
 */
async function pruneMixedPeople(): Promise<number> {
  const byPerson = new Map<string, { photoId: string; faceIndex: number; e: number[] }[]>();
  await eachAnalysis(a => {
    (a.faces as Face[] | undefined ?? []).forEach((f, faceIndex) => {
      if (!f.personId || f.embeddingModel !== MODEL || !f.embedding?.length) return;
      const list = byPerson.get(f.personId) ?? [];
      list.push({ photoId: a.photoId, faceIndex, e: f.embedding });
      byPerson.set(f.personId, list);
    });
  });
  const drop = new Map<string, { faceIndex: number; personId: string }[]>();
  for (const [personId, list] of byPerson) {
    for (const i of outlierFaces(list.map(x => x.e))) {
      const x = list[i];
      drop.set(x.photoId, [...(drop.get(x.photoId) ?? []), { faceIndex: x.faceIndex, personId }]);
    }
  }
  let n = 0;
  for (const [photoId, items] of drop) {
    await db.transaction('rw', db.analyses, async () => {
      const a = await db.analyses.get(photoId);
      if (!a) return;
      const faces = a.faces as Face[];
      for (const { faceIndex, personId } of items) {
        const f = faces[faceIndex];
        if (!f || f.personId !== personId) continue;
        faces[faceIndex] = { ...f, personId: null, personName: null, autoNamed: undefined, similarity: undefined, notPersonIds: [...(f.notPersonIds ?? []), personId] };
        n++;
      }
      await db.analyses.put({ ...a, faces: faces as typeof a.faces, knownFaceCount: faces.filter(f => f.personId).length, strangerCount: faces.filter(f => !f.personId).length });
    });
  }
  return n;
}

interface PersonModel { id: string; name: string; centre: Float32Array; exemplars: Float32Array[] }

export function personModels(named: Map<string, number[][]>, persons: readonly { id: string; name: string }[]): PersonModel[] {
  return [...named.entries()].map(([id, list]) => ({ id, name: persons.find(p => p.id === id)?.name ?? '', centre: centre(list), exemplars: list.map(faceVec) })).filter(c => !!c.name);
}

/**
 * Cât seamănă fața cu fiecare om numit, cel mai probabil întâi. Centrul fețelor lui prinde omul
 * „obișnuit”; cele mai apropiate două poze ale lui prind schimbările — un copil care crește,
 * ochelari, barbă — pe care media le-ar pierde. „Nu e el/ea”, spus de om, scoate persoana.
 */
export function scoreFace(f: Pick<FaceRef, 'embedding' | 'notPersonIds'>, models: readonly PersonModel[]): { c: PersonModel; s: number }[] {
  const v = faceVec(f.embedding);
  return models.filter(c => !f.notPersonIds?.includes(c.id)).map(c => {
    const near = c.exemplars.map(e => dot(v, e)).sort((a, b) => b - a);
    return { c, s: Math.max(dot(v, c.centre), near.length >= 2 ? (near[0] + near[1]) / 2 - 0.03 : -1) };
  }).sort((x, y) => y.s - x.s);
}

/** Omul e copil mic? Hotărăște mijlocul fețelor lui bune, nu o singură poză. */
export function looksLikeChild(embeddings: readonly (readonly number[])[]): boolean {
  if (embeddings.length < 2) return false;
  const l = embeddings.map(childLevel).sort((a, b) => a - b);
  return l[l.length >> 1] >= CHILD_FACE;
}

/** Sub pragul de recunoaștere sigură, dar aproape: Cherrypic întreabă „E tot Ada?”. */
const ASK_FROM = 0.36;

export interface FaceSuggestion { name: string; face: FaceRef; score: number }

/** Fețele nesigure, cele mai probabile întâi, fără cele la care omul a răspuns deja. */
export async function suggestFaces(skip: ReadonlySet<string>, limit = 6): Promise<FaceSuggestion[]> {
  const { named, unnamed, taken } = await readSfaceFaces();
  if (!named.size || !unnamed.length) return [];
  const models = personModels(named, useStore.getState().persons);
  const out: FaceSuggestion[] = [];
  const aside = asidePhotoIds();
  for (const f of unnamed) {
    if (aside.has(f.photoId)) continue;
    if (skip.has(`${f.photoId}:${f.faceIndex}`) || f.box[2] * f.box[3] < 0.01 || weakFace(f)) continue;
    const [best, second] = scoreFace(f, models);
    if (!best || best.s < ASK_FROM || best.s >= AUTO_NAME || (second && best.s - second.s < AUTO_MARGIN / 2) || taken.has(`${best.c.id}:${f.photoId}`)) continue;
    out.push({ name: best.c.name, face: f, score: best.s });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** O față care ar putea fi omul numit: `sure` = bifată din start. */
export interface MoreFace { face: FaceRef; score: number; sure: boolean }
/** Bifată din start. Fiecare față bifată ajută la următoarea: dintr-o singură poză cu ochii închiși nu se vede tot omul. */
const TICK = 0.44;
/** De la atât în jos nu mai merită arătată, cu una-două fețe de reper, apoi cu mai multe (docs/EVAL_IDENTITATE.md). */
const MAYBE_FROM = [0.3, 0.33] as const;
/** Sub atât față de fețele numite chiar de om nu ajunge nimeni, oricât ar semăna cu cele bifate. */
const HOME_FROM = 0.15;
const MORE_MAX = 40;

/**
 * „Mai e Mia aici?”: toate fețele fără nume care îi seamănă, cele mai apropiate întâi, chiar și după o
 * singură față numită. Nimic aici nu se scrie: omul bifează și apasă o dată.
 */
export function moreOf(id: string, named: Map<string, number[][]>, unnamed: readonly FaceRef[], taken: ReadonlySet<string>, persons: readonly { id: string; name: string }[]): MoreFace[] {
  const own = named.get(id);
  const me = persons.find(p => p.id === id);
  if (!own?.length || !me) return [];
  const others = personModels(new Map([...named].filter(([k]) => k !== id)), persons);
  const like = (refs: number[][]) => { const [m] = personModels(new Map([[id, refs]]), [me]); return (f: FaceRef) => scoreFace(f, [m])[0]?.s ?? -1; };
  const home = like(own);
  const pool = unnamed.filter(f => !taken.has(`${id}:${f.photoId}`) && !f.notPersonIds?.includes(id) && home(f) >= HOME_FROM).map(f => ({ f, other: scoreFace(f, others)[0]?.s ?? -1 }));
  const refs = [...own];
  const sure = new Set<FaceRef>(), photos = new Set<string>();
  let score = home;
  while (sure.size < MORE_MAX) {
    let best: FaceRef | null = null, top = TICK;
    for (const { f, other } of pool) {
      // Un om apare o singură dată într-o poză.
      if (sure.has(f) || photos.has(f.photoId) || f.unaligned) continue;
      const s = score(f);
      if (s >= top && s - other >= AUTO_MARGIN / 2) { best = f; top = s; }
    }
    if (!best) break;
    sure.add(best); photos.add(best.photoId); refs.push(best.embedding);
    score = like(refs);
  }
  const from = MAYBE_FROM[refs.length > 2 ? 1 : 0];
  // Seamănă mai mult cu altcineva numit: întrebarea e a aceluia.
  return pool.map(({ f, other }) => ({ face: f, score: score(f), sure: sure.has(f), other }))
    .filter(x => x.sure || (x.score >= from && x.other <= x.score + 0.02))
    .sort((a, b) => Number(b.sure) - Number(a.sure) || b.score - a.score).slice(0, MORE_MAX).map(({ face, score, sure }) => ({ face, score, sure }));
}

/**
 * Întrebarea merită pusă: ceva e aproape sigur, nu doar vag asemănător. La 0,36, după o mamă numită veneau tatăl și bunica,
 * iar butonul mare era „Nu e niciuna” (raportat cu filmare). Cine lipsește se adaugă de la „Alte fețe”.
 */
const WORTH = 0.4;
const worthAsking = (l: readonly MoreFace[]) => l.some(x => x.sure || x.score >= WORTH);
/** Fără niciuna sigură, se arată doar cele apropiate; lângă una sigură pot sta și cele posibile. */
const worthShowing = (l: MoreFace[]) => (l.some(x => x.sure) ? l : l.filter(x => x.score >= ASK_FROM));

/** Omul a răspuns deja despre fața asta (la întrebarea veche) sau despre fața asta și omul ăsta. */
const asked = (skip: ReadonlySet<string>, f: FaceRef, name: string) => skip.has(`${f.photoId}:${f.faceIndex}`) || skip.has(moreKey(f, name));
export const moreKey = (f: Pick<FaceRef, 'photoId' | 'faceIndex'>, name: string) => `${f.photoId}:${f.faceIndex}:${name.trim().toLowerCase()}`;

export async function findMoreOf(name: string, skip: ReadonlySet<string> = new Set()): Promise<MoreFace[]> {
  const persons = useStore.getState().persons;
  const id = persons.find(p => p.name.trim().toLowerCase() === name.trim().toLowerCase())?.id;
  if (!id) return [];
  const { named, unnamed, taken } = await readSfaceFaces();
  const aside = asidePhotoIds();
  const list = moreOf(id, named, unnamed.filter(f => !aside.has(f.photoId) && !asked(skip, f, name)), taken, persons);
  return worthAsking(list) ? worthShowing(list) : [];
}

/** Primul om numit care mai are fețe de întrebat (cei cu cele mai multe, întâi). */
export async function nextMore(skip: ReadonlySet<string>, later: (name: string) => boolean = () => false): Promise<{ name: string; faces: MoreFace[] } | null> {
  const persons = useStore.getState().persons;
  const { named, unnamed, taken } = await readSfaceFaces();
  if (!named.size || !unnamed.length) return null;
  const aside = asidePhotoIds();
  const pool = unnamed.filter(f => !aside.has(f.photoId));
  const all = persons.filter(p => !later(p.name)).map(p => ({ name: p.name, faces: moreOf(p.id, named, pool.filter(f => !asked(skip, f, p.name)), taken, persons) })).filter(x => worthAsking(x.faces)).map(x => ({ ...x, faces: worthShowing(x.faces) }));
  return all.sort((a, b) => b.faces.filter(f => f.sure).length - a.faces.filter(f => f.sure).length || b.faces.length - a.faces.length)[0] ?? null;
}

/** „Nu e om”: pisica din meme, omul de zăpadă, păpușa. Fața nu mai apare la Oameni. */
export async function markNotHuman(faces: readonly { photoId: string; faceIndex: number }[]): Promise<void> {
  await db.transaction('rw', db.analyses, async () => {
    for (const { photoId, faceIndex } of faces) {
      const a = await db.analyses.get(photoId);
      const f = a?.faces[faceIndex] as Face | undefined;
      if (!a || !f || f.personId) continue;
      f.notHuman = true;
      f.embeddingModel ??= MODEL;
      await db.analyses.put(a);
    }
  });
}

/**
 * Fețele fără nume care seamănă clar cu cineva numit primesc numele lui.
 * Întoarce câte fețe au fost recunoscute.
 */
export async function autoNameFaces(): Promise<number> {
  const { named, unnamed, namedDays, taken } = await readSfaceFaces();
  if (!named.size || !unnamed.length) return 0;
  const persons = useStore.getState().persons;
  const centroids = personModels(named, persons);
  const dayOf = await photoDays();
  const sure: { f: FaceRef; name: string; id: string; s: number }[] = [];
  const aside = asidePhotoIds();
  for (const f of unnamed) {
    if (aside.has(f.photoId)) continue;
    // Mică, din profil, neclară sau cu ochii închiși: amprenta e nesigură, deci fără nume automat.
    if (weakFace(f)) continue;
    const [best, second] = scoreFace(f, centroids);
    if (!best || (second && best.s - second.s < AUTO_MARGIN)) continue;
    const day = dayOf.get(f.photoId);
    const sameDay = day !== undefined && namedDays.has(`${best.c.id}:${day}`);
    if (best.s < (sameDay ? SAME_DAY_NAME : AUTO_NAME)) continue;
    sure.push({ f, name: best.c.name, id: best.c.id, s: best.s });
  }
  // Un om apare o singură dată într-o poză: dintre două fețe care îi seamănă, doar cea mai apropiată.
  const byName = new Map<string, FaceRef[]>();
  for (const x of sure.sort((a, b) => b.s - a.s)) {
    const at = `${x.id}:${x.f.photoId}`;
    if (taken.has(at)) continue;
    taken.add(at);
    byName.set(x.name, [...(byName.get(x.name) ?? []), x.f]);
  }
  let total = 0;
  for (const [name, faces] of byName) {
    await useStore.getState().enrollFaceCluster(name, faces.map(f => ({ photoId: f.photoId, faceIndex: f.faceIndex, embedding: f.embedding })), { auto: true });
    total += faces.length;
  }
  return total;
}

/**
 * „Nu e Ada” pe câteva fețe: celelalte fețe numite de aplicație (nu de om) care seamănă
 * clar mai mult cu cele respinse decât cu fețele lui Ada numite de om pleacă odată cu ele
 * (raportat 11 dec.: o altă fetiță blondă, de 11 ori în albumul lui Ada, aleasă una câte una).
 * Funcție pură; întoarce pozițiile candidaților de scos.
 */
export function alsoRejected(
  rejected: readonly (readonly number[])[],
  keepRefs: readonly (readonly number[])[],
  candidates: readonly (readonly number[])[],
  margin = 0.05
): number[] {
  if (!rejected.length) return [];
  const best = (e: readonly number[], set: readonly (readonly number[])[]) =>
    set.reduce((m, x) => Math.max(m, likeness(e, x)), -1);
  const out: number[] = [];
  candidates.forEach((c, i) => {
    const r = best(c, rejected);
    const k = keepRefs.length ? best(c, keepRefs) : -1;
    // Fără repere numite de om, doar asemănarea clară cu cele respinse.
    if (keepRefs.length ? r >= SAME_PERSON && r > k + margin : r >= AUTO_NAME) out.push(i);
  });
  return out;
}

/** Pozele de scos în plus când omul spune „Nu e {name}” pe `rejectedPhotoIds`. */
export async function photosLikeRejected(personName: string, rejectedPhotoIds: readonly string[]): Promise<string[]> {
  const person = useStore.getState().persons.find(p => p.name.trim().toLowerCase() === personName.trim().toLowerCase());
  if (!person) return [];
  const picked = new Set(rejectedPhotoIds);
  const rejected: number[][] = [], keep: number[][] = [], cand: { photoId: string; e: number[] }[] = [];
  await eachAnalysis(a => {
    for (const f of (a.faces as Face[] | undefined ?? [])) {
      if (f.personId !== person.id || f.embeddingModel !== MODEL || !f.embedding?.length) continue;
      if (picked.has(a.photoId)) rejected.push(f.embedding);
      else if (f.autoNamed || f.similarity !== undefined) cand.push({ photoId: a.photoId, e: f.embedding });
      else if (f.aligned !== false) keep.push(f.embedding);
    }
  });
  return [...new Set(alsoRejected(rejected, keep, cand.map(c => c.e)).map(i => cand[i].photoId))];
}

/** Peste atât (cosinus) față de poza aleasă de om, fața rămâne în album la curățare. */
export const KEEP_LIKE = 0.3;
/**
 * „Păstrează doar ce seamănă cu poza asta”: omul alege o poză sigură cu persoana, iar aici
 * se întorc pozele din album în care fața etichetată cu numele ei NU seamănă cu cea aleasă.
 * Pozele fără amprentă (nu se pot compara) rămân neatinse.
 */
export async function photosUnlike(personName: string, refPhotoId: string): Promise<string[] | null> {
  const person = useStore.getState().persons.find(p => p.name.trim().toLowerCase() === personName.trim().toLowerCase());
  if (!person) return null;
  const byPhoto = new Map<string, number[][]>();
  await eachAnalysis(a => {
    for (const f of (a.faces as Face[] | undefined ?? [])) {
      if (f.personId !== person.id || f.embeddingModel !== MODEL || !f.embedding?.length) continue;
      byPhoto.set(a.photoId, [...(byPhoto.get(a.photoId) ?? []), f.embedding]);
    }
  });
  const ref = byPhoto.get(refPhotoId)?.[0];
  if (!ref) return null;
  return unlikeReference(ref, byPhoto, refPhotoId);
}
/** Logica pură a curățării: pozele ale căror fețe sunt toate sub prag față de reper. */
export function unlikeReference(ref: readonly number[], byPhoto: ReadonlyMap<string, readonly (readonly number[])[]>, refPhotoId?: string, threshold = KEEP_LIKE): string[] {
  const out: string[] = [];
  for (const [photoId, list] of byPhoto) {
    if (photoId === refPhotoId) continue;
    if (list.every(e => likeness(ref, e) < threshold)) out.push(photoId);
  }
  return out;
}

/** O față numită de aplicație, de confirmat de om („E Ada?”). */
export interface UnsureFace { photoId: string; faceIndex: number; box: [number, number, number, number]; similarity: number }

/**
 * Fețele pe care aplicația le-a numit singură cu `personName`, cele mai nesigure întâi.
 * Raportat: „încă încurcă persoanele”. O confirmare (Da) face fața reper pentru
 * recunoaștere; un Nu o scoate din album și n-o mai pune la omul ăsta.
 */
export async function unsureFaces(personName: string, limit = 20): Promise<UnsureFace[]> {
  const out: UnsureFace[] = [];
  const key = personName.trim().toLowerCase();
  // Și fețele puse de om dintr-un grup amestecat (făcut cu pragurile vechi): cele care nu seamănă cu
  // grosul albumului se întreabă, nu se scot singure. Un „Da” le lasă în pace pentru totdeauna.
  const own: { photoId: string; faceIndex: number; box: Face['box']; embedding: number[]; confirmed?: boolean }[] = [];
  await eachAnalysis(a => {
    (a.faces as Face[] | undefined ?? []).forEach((f, faceIndex) => {
      if ((f.personName ?? '').trim().toLowerCase() === key && f.embeddingModel === MODEL && f.embedding?.length && !f.autoNamed && f.similarity === undefined) own.push({ photoId: a.photoId, faceIndex, box: f.box, embedding: f.embedding, confirmed: f.confirmed });
    });
  });
  if (own.length >= 4) {
    const home = centre(groupFaces(own, SAME_PERSON)[0].map(x => x.embedding));
    for (const x of own) { const s = dot(faceVec(x.embedding), home); if (!x.confirmed && s < KEEP_LIKE) out.push({ photoId: x.photoId, faceIndex: x.faceIndex, box: x.box, similarity: s }); }
  }
  await eachAnalysis(a => {
    a.faces.forEach((f, faceIndex) => {
      // „Numită de aplicație” are două forme, iar verificarea trebuie să le vadă pe amândouă:
      // autoNameFaces pune `autoNamed`, dar potrivirea de la import/analiză
      // (backgroundIdentity, nativeAnalysis) pune doar `similarity`, fără `autoNamed`.
      // readSfaceFaces folosește deja definiția largă când exclude fețele din repere;
      // cu doar `autoNamed`, „E X?” nu vedea exact fețele numite în tăcere la import —
      // cele care ajung greșit în album fără să le poată verifica nimeni.
      const auto = (f as { autoNamed?: boolean }).autoNamed === true || typeof f.similarity === 'number';
      if (!auto || (f.personName ?? '').trim().toLowerCase() !== key) return;
      out.push({ photoId: a.photoId, faceIndex, box: f.box, similarity: typeof f.similarity === 'number' ? f.similarity : 1 });
    });
  }, { lean: true });
  return out.sort((a, b) => a.similarity - b.similarity).slice(0, limit);
}

/** „Da, e el/ea”: fața devine numită de om (și reper pentru recunoaștere). */
export async function confirmFace(photoId: string, faceIndex: number): Promise<void> {
  await db.transaction('rw', db.analyses, async () => {
    const a = await db.analyses.get(photoId);
    const f = a?.faces[faceIndex] as ({ autoNamed?: boolean; similarity?: number; confirmed?: boolean } | undefined);
    if (!a || !f) return;
    f.confirmed = true;
    delete f.autoNamed;
    delete f.similarity;
    await db.analyses.put(a);
  });
}

/**
 * „Nu, nu e el/ea” spus unei fețe ÎNCĂ fără nume (sugestia „E tot X?”): respingerea
 * se scrie pe față (`notPersonIds`), în baza de date, ca să o respecte și
 * recunoașterea automată (scoreFace sare persoanele respinse), nu doar ecranul
 * care a întrebat. Doar amintită local, respingerea era contrazisă mai târziu:
 * când persoana căpăta repere noi, scorul feței putea trece pragul și
 * autoNameFaces punea exact numele spus „nu”. Rezolvarea după nume, ca la
 * unsureFaces/correctPersonFaces. O față deja numită nu se atinge aici —
 * denumirea ei trece prin correctPersonFaces.
 */
export async function markNotPerson(photoId: string, faceIndex: number, personName: string): Promise<void> {
  const person = useStore.getState().persons?.find(p => p.name.trim().toLowerCase() === personName.trim().toLowerCase());
  if (!person) return;
  await db.transaction('rw', db.analyses, async () => {
    const a = await db.analyses.get(photoId);
    const f = a?.faces[faceIndex] as ({ personId?: string | null; notPersonIds?: string[] } | undefined);
    if (!a || !f || f.personId) return;
    f.notPersonIds = [...new Set([...(f.notPersonIds ?? []), person.id])];
    await db.analyses.put(a);
  });
}
