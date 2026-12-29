/**
 * core/clip/clipEngine.ts
 * CLIP ViT-B/32 pe telefon (ClipPlugin.kt): din cele 512 numere ale unei poze
 * scoatem două lucruri, fără server:
 *
 *  - un scor estetic pe scara 1–10, din perechile CLIP-IQA de mai jos (doar CLIP,
 *    licență MIT; capul LAION, cu date de antrenare neclare, a ieșit din aplicație);
 *  - etichete zero-shot: comparăm poza cu descrieri scrise („a photo of a teddy
 *    bear”), ale căror embedding-uri sunt calculate o dată, în CI, și puse în
 *    clipLabels.json. Așa deosebim ursulețul de pluș de câine, apusul de amiază.
 *
 * Etichetele ML Kit rămân; CLIP doar adaugă ce vede sigur și scoate animalele
 * pe care nu le vede deloc (raportat: copii și jucării în „Animale”).
 */
import { registerPlugin, Capacitor } from '@capacitor/core';
import { nativeImageParams, type NativeImageParams, type NativeImageSource } from '../nativeImageSource';
import data from './clipLabels.json';

interface ClipPluginApi {
  available(): Promise<{ ready: boolean; wifi: boolean; textReady?: boolean }>;
  prepare(o?: { anyNetwork?: boolean }): Promise<{ ready: boolean; reason?: string }>;
  embed(o: NativeImageParams): Promise<{ embedding: number[] }>;
  prepareText(o?: { anyNetwork?: boolean }): Promise<{ ready: boolean; reason?: string }>;
  embedText(o: { text: string }): Promise<{ pooled: number[] }>;
  release(): Promise<void>;
}

export const ClipNative = registerPlugin<ClipPluginApi>('Clip');

function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function half(h: number): number {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
  if (e === 0) return s * f * 2 ** -24;
  if (e === 31) return f ? NaN : s * Infinity;
  return s * (1 + f / 1024) * 2 ** (e - 15);
}

const DIM = 512;
let tables: { keys: string[]; text: Float32Array; qkeys: string[]; q: Float32Array; cat: Float32Array; dog: Float32Array } | null = null;
function halves(s: string): Float32Array {
  const raw = b64(s);
  const u16 = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const out = new Float32Array(u16.length);
  for (let i = 0; i < u16.length; i++) out[i] = half(u16[i]);
  return out;
}
function load() {
  if (tables) return tables;
  tables = { keys: data.keys, text: halves(data.text), qkeys: data.qkeys, q: halves(data.q), cat: halves(data.catScene), dog: halves(data.dogScene) };
  return tables;
}

/**
 * Scorul estetic (≈3,5–7,5 pe scara 1–10, ca vechiul LAION, ca restul motorului să nu se mute):
 * cât de clară, bine expusă, reușită și intenționată pare poza, din perechile CLIP-IQA.
 * Fără strat antrenat pe date terțe: doar CLIP (MIT) și descrieri scrise de noi.
 */
export function aestheticOf(e: ArrayLike<number>): number {
  const { parts } = qualityOf(e);
  const keys = ['sharp', 'exposure', 'quality', 'accident'].filter(k => parts[k] !== undefined);
  const m = keys.reduce((a, k) => a + parts[k], 0) / Math.max(1, keys.length);
  return Math.round((3.5 + 4 * m) * 100) / 100;
}

/**
 * CLIP-IQA: pentru fiecare pereche („poză clară” / „poză mișcată”, „bine
 * expusă” / „întunecată”, „poză bună” / „poză proastă”) cât de mult înclină
 * poza spre partea bună, 0..1. Testat în CI: aceeași cameră estompată coboară
 * de la 0,55 la 0,09, întunecată la 0,27. E relativ, nu absolut — de aceea
 * intră în motor normalizat, ca orice alt semnal.
 */
export function qualityOf(e: ArrayLike<number>): { score: number; parts: Record<string, number> } {
  const t = load();
  const parts: Record<string, number> = {};
  t.qkeys.forEach((key, k) => {
    let good = 0, bad = 0;
    for (let i = 0; i < DIM; i++) { good += e[i] * t.q[(2 * k) * DIM + i]; bad += e[i] * t.q[(2 * k + 1) * DIM + i]; }
    parts[key] = 1 / (1 + Math.exp(-(good - bad) * 100));
  });
  const used = ['sharp', 'exposure', 'quality'].filter(k => parts[k] !== undefined);
  const score = used.reduce((a, k) => a + parts[k], 0) / Math.max(1, used.length);
  return { score: Math.round(score * 1000) / 1000, parts };
}

/** Probabilitatea fiecărei etichete (softmax cu scala CLIP 100). */
export function zeroShot(e: ArrayLike<number>): { key: string; p: number }[] {
  const t = load();
  const logits = t.keys.map((_, k) => {
    let d = 0;
    for (let i = 0; i < DIM; i++) d += e[i] * t.text[k * DIM + i];
    return d * 100;
  });
  const m = Math.max(...logits);
  const ex = logits.map(l => Math.exp(l - m));
  const sum = ex.reduce((a, b) => a + b, 0);
  return t.keys.map((key, k) => ({ key, p: ex[k] / sum })).sort((a, b) => b.p - a.p);
}

/**
 * Pisică sau câine, din fraze de scenă („a child with a cat”, „a kid petting a dog”…), nu din
 * „a photo of a cat/dog”: lângă oameni, pisica alb-negru ieșea câine (raportat, la ML Kit și la
 * CLIP deopotrivă). Măsurat pe COCO (scripts/species-eval/catdog.py), cu înclinarea 0,002:
 * oameni+pisică 100% (față de 86%), oameni+câine 95% (97%), pisică 98%, câine 94%.
 * > 0 = pisică. Are sens doar când e un animal în poză (vezi petMass).
 */
export function catOverDog(e: ArrayLike<number>): number {
  const t = load();
  let c = 0, d = 0;
  for (let i = 0; i < DIM; i++) { c += e[i] * t.cat[i]; d += e[i] * t.dog[i]; }
  return c - d + 0.002;
}
/** Cât de mult vede CLIP un animal de companie (pisică + câine), din etichetele lui. */
function petMass(ranked: readonly { key: string; p: number }[]): number {
  return ranked.reduce((a, r) => a + (r.key === 'cat' || r.key === 'dog' ? r.p : 0), 0);
}
/** Specia văzută: pisică/câine din frazele de scenă, celelalte animale din etichetele CLIP. */
function seenSpecies(e: ArrayLike<number>, ranked: readonly { key: string; p: number }[], minP: number): string | null {
  const top = ranked.find(r => ANIMALS.has(r.key));
  if (!top) return null;
  if ((top.key === 'cat' || top.key === 'dog') && petMass(ranked) >= minP) return catOverDog(e) > 0 ? 'cat' : 'dog';
  return top.p >= minP ? top.key : null;
}

/**
 * Ce a învățat modelul de gust personal, în cuvinte: direcția învățată (w) comparată cu
 * descrierile CLIP ale etichetelor. Pozitive = ce păstrează omul, negative = ce scoate.
 * Cheile cu „-” sunt doar repere și nu se spun.
 */
export function tasteConcepts(w: ArrayLike<number>): { key: string; score: number }[] {
  const t = load();
  let wn = 0;
  for (let i = 0; i < DIM; i++) wn += w[i] * w[i];
  wn = Math.sqrt(wn) || 1;
  return t.keys.map((key, k) => {
    let d = 0;
    for (let i = 0; i < DIM; i++) d += w[i] * t.text[k * DIM + i];
    return { key, score: d / wn };
  }).filter(x => !x.key.includes('-')).sort((a, b) => b.score - a.score);
}

export const ANIMALS = new Set(['dog', 'cat', 'bird', 'horse', 'bear', 'cow', 'sheep', 'duck', 'fish', 'elephant']);
/** Etichetele ML Kit de animale (vezi smartFolders „pets”). */
const ANIMAL_TAGS = new Set(['cat', 'dog', 'bird', 'horse', 'kitten', 'puppy', 'rabbit', 'hamster', 'parrot', 'cow', 'sheep', 'goat', 'duck', 'chicken', 'fish', 'pet', 'animal']);
/** Cât de sigur trebuie să fie CLIP ca să adauge o etichetă proprie (testat în CI pe poze COCO). */
const ADD_AT = 0.5;
/** Etichetele care mută poza deoparte sau o fac „document”: doar când e foarte sigur. */
const STRICT = new Set(['screenshot', 'meme', 'document', 'receipt']);
const STRICT_AT = 0.75;

/**
 * Etichetele finale: ale lui ML Kit, fără animalele pe care CLIP nu le vede
 * deloc, plus cel mult două etichete CLIP sigure. Cheile cu „-” sunt doar
 * repere (oameni/obiect generic) și nu devin etichete.
 */
export function refineTags(mlkit: readonly string[] | undefined, e: ArrayLike<number>): string[] {
  const ranked = zeroShot(e);
  const animalP = ranked.filter(r => ANIMALS.has(r.key)).reduce((a, r) => a + r.p, 0);
  const pOf = (key: string) => ranked.find(r => r.key === key)?.p ?? 0;
  const catP = pOf('cat'), dogP = pOf('dog');
  // Pisică sau câine: ML Kit le confundă (raportat: „poze cu câini” arăta pisici, iar o
  // pătură moale dădea „pisică”). Specia rămâne doar dacă CLIP n-o vede clar pe cealaltă.
  const pet = petMass(ranked);
  const sceneCat = pet >= 0.03 ? catOverDog(e) > 0 : null;
  const wrongSpecies = (tag: string) => {
    const t = tag.toLowerCase();
    // CLIP vede clar ALT animal (vaca de lângă fetiță ieșea la „pisică”, raportat): pisica
    // sau câinele lui ML Kit cad, dacă CLIP aproape nu le vede.
    const other = ranked.find(r => ANIMALS.has(r.key));
    if (other && other.key !== 'cat' && other.key !== 'dog' && other.p >= 0.3 && pet < 0.05
      && ['cat', 'kitten', 'dog', 'puppy'].includes(t)) return true;
    // Frazele de scenă hotărăsc între pisică și câine, când CLIP vede un animal de companie.
    if (sceneCat !== null && (t === 'cat' || t === 'kitten')) return !sceneCat;
    if (sceneCat !== null && (t === 'dog' || t === 'puppy')) return sceneCat;
    // Și când CLIP vede clar CEALALTĂ specie (de două ori mai probabilă): raportat, fetița cu
    // pisica primea „Dog” 0,9 de la ML Kit, iar regula de mai sus cerea câinele sub 5%.
    // Pragul 0,03 e cel măsurat pe COCO pentru căutare (pisică mică lângă un copil, raportat:
    // fetița cu pisica în frunze ieșea la „câine”).
    if (t === 'cat' || t === 'kitten') return (catP < 0.05 && (dogP > catP * 3 || animalP < 0.15)) || (dogP >= 0.03 && dogP > catP * 2);
    if (t === 'dog' || t === 'puppy') return (dogP < 0.05 && (catP > dogP * 3 || animalP < 0.15)) || (catP >= 0.03 && catP > dogP * 2);
    return false;
  };
  const out = (mlkit ?? []).filter(tag => !(ANIMAL_TAGS.has(tag.toLowerCase()) && animalP < 0.08) && !wrongSpecies(tag));
  const have = new Set(out.map(tag => tag.toLowerCase()));
  for (const r of ranked.slice(0, 2)) {
    if (r.p < (STRICT.has(r.key) ? STRICT_AT : ADD_AT) || r.key.startsWith('-') || have.has(r.key)) continue;
    // Pisica/câinele CLIP doar dacă frazele de scenă sunt de acord (altfel „Dog” și „cat” deodată).
    if (sceneCat !== null && ((r.key === 'cat' && !sceneCat) || (r.key === 'dog' && sceneCat))) continue;
    out.push(r.key);
    have.add(r.key);
  }
  // Specia o pune și CLIP, când vede clar animalul, iar ML Kit l-a ratat sau l-a scos
  // pragul lui (raportat: după pragul 0,9, „pisică” nu mai găsea nicio pisică). Doar
  // animalul cel mai probabil, și doar dacă nu există deja o specie în etichete.
  const top = ranked.find(r => ANIMALS.has(r.key));
  if (top && top.p >= SPECIES_ADD_AT && !out.some(t => SPECIES_TAGS.has(t.toLowerCase()))) out.push(seenSpecies(e, ranked, 0) ?? top.key);
  return out;
}

/** Cât de sigur trebuie să fie CLIP ca să adauge singur specia. */
const SPECIES_ADD_AT = 0.2;
const SPECIES_TAGS = new Set([...ANIMALS, 'kitten', 'puppy']);

/** Cât de mult vede CLIP un animal în poză (suma probabilităților speciilor). */
export function animalMass(e: ArrayLike<number>): number {
  return zeroShot(e).filter(r => ANIMALS.has(r.key)).reduce((a, r) => a + r.p, 0);
}

export function isClipPlatform(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Clip');
}

let readyCache: boolean | null = null;
/** Modelul e pe telefon? (rapid, ținut minte; nu descarcă nimic) */
export async function clipReady(): Promise<boolean> {
  if (readyCache !== null) return readyCache;
  if (!isClipPlatform()) return false;
  try { readyCache = (await ClipNative.available()).ready; } catch { readyCache = false; }
  return readyCache;
}

/** Descarcă modelul dacă lipsește — implicit doar pe Wi-Fi. */
export async function prepareClip(anyNetwork = false): Promise<boolean> {
  if (!isClipPlatform()) return false;
  try {
    const r = await ClipNative.prepare({ anyNetwork });
    readyCache = r.ready;
    return r.ready;
  } catch { return false; }
}

/** Modelele CLIP (~225 MB) ies din memorie; se încarcă singure la următoarea poză sau căutare. */
export async function releaseClip(): Promise<void> {
  if (isClipPlatform()) await ClipNative.release().catch(() => undefined);
}

export interface ClipResult { aesthetic: number; quality: number; embedding: number[] }

export async function clipAnalyze(source: NativeImageSource): Promise<ClipResult | null> {
  if (!(await clipReady())) return null;
  try {
    const { embedding } = await ClipNative.embed(await nativeImageParams(source));
    if (embedding?.length !== DIM) return null;
    return { aesthetic: aestheticOf(embedding), quality: qualityOf(embedding).score, embedding };
  } catch { return null; }
}

/**
 * Pozele în care CLIP vede specia cerută ca animalul cel mai probabil, peste `minP`.
 * Lucrează pe amprentele salvate, deci nu depinde de etichetele ML Kit (raportat:
 * „pisică” găsea o singură poză din mai multe).
 */
export function speciesMatches(ids: readonly string[], m: Float32Array, key: string, minP = SPECIES_SHOW_AT): string[] {
  const out: string[] = [];
  for (let i = 0; i < ids.length; i++) {
    const e = m.subarray(i * DIM, (i + 1) * DIM);
    if (seenSpecies(e, zeroShot(e), minP) === key) out.push(ids[i]);
  }
  return out;
}
/**
 * Mai jos decât pragul de etichetare (0,2): la căutare, omul vrea toate pozele cu pisica.
 * Măsurat pe COCO (scripts/species-eval): pisică lângă oameni 67% → 71% de la 0,12 la 0,03,
 * pisică singură 85% → 91%, iar poze fără animal tot ~0-1%. Sub 0,03 nu mai câștigă nimic.
 */
export const SPECIES_SEARCH_AT = 0.03;
/**
 * Pragul pentru a ARĂTA o poză la căutarea după specie doar din ce vede CLIP (fără etichetă):
 * la 0,03 veneau poze fără niciun animal (portret, stradă, cer; raportat de două ori). Pe COCO,
 * 0,12 pierde puțin (pisică lângă oameni 67% față de 71%); restul vin din etichete.
 */
export const SPECIES_SHOW_AT = 0.12;
/** Cât de mult vede CLIP o pisică sau un câine în poză (0..1). */
export function petPresence(e: ArrayLike<number>): number { return petMass(zeroShot(e)); }
/** Peste atât, CLIP vede oameni în poză (copil, bebeluș, selfie, grup), chiar cu fața acoperită. */
export const PEOPLE_AT = 0.12;
/**
 * Cât de mult vede CLIP oameni în poză (0..1): copil, bebeluș, selfie, poză de grup. Pentru plasa
 * de siguranță: o fetiță cu fularul peste față nu are „față detectată”, dar e o amintire (raportat).
 */
export function peoplePresence(e: ArrayLike<number>): number {
  const z = zeroShot(e);
  return z.filter(x => x.key === 'child' || x.key === 'baby' || x.key === 'selfie' || x.key === 'group photo').reduce((a, x) => a + x.p, 0);
}
/** CLIP vede clar ALT animal decât cel căutat (pisica, la „câine”): poza nu intră la căutare. */
export function otherSpecies(e: ArrayLike<number>, key: string, minP = SPECIES_SEARCH_AT): boolean {
  const seen = seenSpecies(e, zeroShot(e), minP);
  return seen !== null && seen !== key;
}
