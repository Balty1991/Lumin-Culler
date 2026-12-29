/**
 * lumin/tasteSim.ts
 * Doar pentru teste (tasteSim.eval.test.ts): o galerie SINTETICĂ și oameni sintetici cu gust limpede, dar zgomotos.
 *
 * Ce e real: vectorii de text CLIP din clipLabels.json, tot lanțul aplicației care citește pozele.
 * Ce e sintetic: vectorul fiecărei poze (medie comună + felul pozei + evenimentul + zgomot propriu + direcțiile
 * reale „clară / întunecată / reușită”), măsurătorile (claritate, margini, fețe), etichetele și alegerile omului.
 * Reperul pentru vectori: două poze oarecare se aseamănă ~0,6, două de același fel ~0,7, două din același moment ~0,85.
 */
import data from '../core/clip/clipLabels.json';
import { aestheticOf, qualityOf, refineTags } from '../core/clip/clipEngine';
import type { AnalysisRecord, PhotoRecord } from '../core/db';

export type Rnd = () => number;
export function rng(seed: number): Rnd {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (r: Rnd) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

const DIM = 512;
function halves(s: string): number[] {
  const bin = atob(s), out: number[] = [];
  for (let i = 0; i < bin.length; i += 2) {
    const h = bin.charCodeAt(i) | (bin.charCodeAt(i + 1) << 8), e = (h >> 10) & 31, f = h & 1023;
    out.push((h & 0x8000 ? -1 : 1) * (e === 0 ? f * 2 ** -24 : (1 + f / 1024) * 2 ** (e - 15)));
  }
  return out;
}
const rows = (a: number[]) => Array.from({ length: a.length / DIM }, (_, i) => a.slice(i * DIM, (i + 1) * DIM));
const TEXT = rows(halves(data.text)), Q = rows(halves(data.q));
const MEAN = TEXT[0].map((_, j) => TEXT.reduce((s, t) => s + t[j], 0) / TEXT.length);
const text = (key: string) => TEXT[data.keys.indexOf(key)].map((v, j) => v - MEAN[j]);
const quality = (key: string) => { const k = data.qkeys.indexOf(key); return Q[2 * k].map((v, j) => v - Q[2 * k + 1][j]); };
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, v, i) => s + v * b[i], 0);
const add = (a: number[], b: readonly number[], k: number) => { for (let i = 0; i < DIM; i++) a[i] += b[i] * k; };
const direction = (r: Rnd) => { const v = Array.from({ length: DIM }, () => gauss(r)); const n = Math.sqrt(dot(v, v)); return v.map(x => x / n); };

/** Felurile de poze ale unei galerii de telefon și cât de dese sunt (fără documente și capturi: acelea merg „Deoparte”). */
export const KINDS = ['kid', 'kidBack', 'group', 'selfie', 'pet', 'place', 'food', 'city', 'thing'] as const;
export type Kind = (typeof KINDS)[number];
const SHARE: Record<Kind, number> = { kid: .26, kidBack: .05, group: .1, selfie: .09, pet: .1, place: .15, food: .1, city: .06, thing: .09 };
const CLIP_KEYS: Record<Kind, string[]> = {
  kid: ['child', 'baby'], kidBack: ['child'], group: ['group photo', 'party'], selfie: ['selfie'], pet: ['cat', 'dog'],
  place: ['landscape', 'mountain', 'beach', 'sunset', 'forest'], food: ['food', 'cake', 'drink'], city: ['city', 'car'], thing: ['room', '-object']
};
const ML_TAGS: Record<Kind, string[][]> = {
  kid: [['child'], ['child', 'toy'], ['baby'], ['child', 'playground']], kidBack: [['child'], ['child', 'garden'], ['garden'], ['snow']],
  group: [['person', 'party'], ['people'], ['person']], selfie: [['selfie'], ['person'], ['selfie', 'person']], pet: [['cat'], ['dog'], ['cat', 'pet']],
  place: [['landscape', 'sky'], ['mountain'], ['beach', 'sea'], ['sunset'], ['forest']], food: [['food', 'plate'], ['food'], ['cake'], ['coffee', 'cup']],
  city: [['street', 'building'], ['car', 'street'], ['building']], thing: [['room'], ['furniture'], ['bottle'], []]
};
const FACES = new Set<Kind>(['kid', 'group', 'selfie']);
export const LIFE = new Set<Kind>(['kid', 'kidBack', 'group', 'selfie', 'pet']);

/** Ce vede omul la poză; motorul primește doar măsurătorile din ea, cu zgomot. */
export interface Latent { kind: Kind; event: number; blurry: boolean; dark: boolean; eyesShut: boolean; smile: number; beauty: number; /** Locul în momentul ei, după cât de reușită e (0 = cea mai bună). */ rank: number; size: number }
export interface SimPhoto { record: PhotoRecord; analysis: AnalysisRecord; truth: Latent }

/** Prototipurile vizuale sunt ale lumii, nu ale galeriei: aceleași la antrenare și la probă. */
interface World { base: number[]; proto: Map<string, number[]> }
export function makeWorld(seed: number): World {
  const r = rng(seed * 7919 + 13), base = direction(r);
  // Ce au în comun toate pozele nu înclină spre nicio etichetă (altfel „elefant” ieșea la orice).
  for (let it = 0; it < 20; it++) for (const key of data.keys) { const t = text(key); add(base, t, -dot(base, t) / dot(t, t)); }
  return { base, proto: new Map<string, number[]>([...KINDS.flatMap(k => CLIP_KEYS[k].map(c => `${k}:${c}`)), ...KINDS].map(k => [k, direction(r)])) };
}

/** Amestecul lumii: cât cântărește fiecare parte într-un vector. Se poate schimba, ca să se vadă dacă o concluzie ține și cu alt CLIP. */
export const MIX = { base: .72, kind: .3, sub: .22, text: .5, event: .3, noise: .4 };

function clipVector(w: World, r: Rnd, kind: Kind, sub: string, event: readonly number[], q: { sharp: number; exposure: number; good: number; eyes: number }): number[] {
  const v = w.base.map(x => x * MIX.base);
  add(v, w.proto.get(kind)!, MIX.kind); add(v, w.proto.get(`${kind}:${sub}`)!, MIX.sub);
  add(v, text(sub), MIX.text * (.6 + .8 * r()));
  add(v, event, MIX.event); add(v, direction(r), MIX.noise);
  const n = Math.sqrt(dot(v, v)); for (let i = 0; i < DIM; i++) v[i] /= n;
  // Aduse la logitul dorit pe direcțiile reale CLIP-IQA (câteva treceri: direcțiile nu sunt perpendiculare).
  const want: [string, number][] = [['sharp', q.sharp], ['exposure', q.exposure], ['quality', q.good], ['accident', q.good], ['eyes', q.eyes]];
  const target = want.map(([k, l]) => [quality(k), l + gauss(r) * .8] as const);
  for (let it = 0; it < 12; it++) for (const [d, l] of target) add(v, d, (l / 100 - dot(v, d)) / dot(d, d));
  const m = Math.sqrt(dot(v, v));
  return v.map(x => x / m);
}

const DAY = 86_400_000;
/**
 * O ieșire în oraș: cu șansa asta, următorul lucru pozat vine la un minut după cel dinainte (peisaj, apoi mâncare, apoi
 * o clădire), deci cade în același „moment” (core/moments.ts), deși e alt subiect. 0 = fiecare lucru în altă parte a zilei.
 */
export const OUTING = { mixed: 0 };

/** Amprenta dHash: aceeași scenă, alt cadru = vreo 6–21 de biți diferiți din 64; două scene oarecare, în jur de 29. */
function scene(r: Rnd): (at: Rnd) => string {
  // Cerul e sus și pământul jos la aproape orice poză: biții nu sunt o monedă curată.
  const bits = Array.from({ length: 64 }, (_, i) => r() < (i % 3 ? .35 : .65));
  return at => { const flip = .05 + at() * .16; return bits.map(b => (at() < flip ? !b : b) ? '1' : '0').join(''); };
}

/** `count` poze în momente de 1–6 cadre, fiecare moment în altă oră; `prefix` separă antrenarea de probă. */
export function makeGallery(w: World, seed: number, count: number, prefix: string, firstDay: number): SimPhoto[] {
  const r = rng(seed), out: SimPhoto[] = [], extra = rng(seed * 13 + 5);
  let end = 0;
  const pick = <T,>(l: readonly T[]) => l[Math.floor(r() * l.length)];
  for (let ev = 0; out.length < count; ev++) {
    let x = r(), kind: Kind = 'thing';
    for (const k of KINDS) { x -= SHARE[k]; if (x < 0) { kind = k; break; } }
    const sub = pick(CLIP_KEYS[kind]), tags = pick(ML_TAGS[kind]), event = direction(r);
    const size = Math.min(count - out.length, r() < .5 ? 1 : 2 + Math.floor(r() * 5));
    const apart = firstDay + Math.floor(ev / 2) * DAY + (ev % 2) * 6 * 3_600_000 + 8 * 3_600_000;
    const start = ev && extra() < OUTING.mixed ? end + 60_000 : apart, look = scene(extra);
    end = start + (size - 1) * 40_000;
    const eventBeauty = gauss(r) * .15, light = 50 + gauss(r) * 7, who = r() < .7 ? 'Mia' : 'Luca', knows = r() < .85;
    const moment: SimPhoto[] = [];
    for (let i = 0; i < size; i++) {
      const face = FACES.has(kind);
      const blurry = r() < (LIFE.has(kind) ? .24 : .12), dark = r() < .08, eyesShut = face && r() < .13;
      const smile = face ? clamp(.5 + gauss(r) * .28) : 0;
      const beauty = clamp(.52 + eventBeauty + gauss(r) * .17 - (blurry ? .14 : 0) - (dark ? .1 : 0));
      moment.push(photo({ kind, event: ev, blurry, dark, eyesShut, smile, beauty, rank: 0, size }, `${prefix}${out.length + i}`, start + i * 40_000));
    }
    [...moment].sort((a, b) => worth(b.truth) - worth(a.truth)).forEach((p, i) => { p.truth.rank = i; });
    out.push(...moment);

    function photo(t: Latent, id: string, at: number): SimPhoto {
      const n = t.kind === 'group' ? 2 + Math.floor(r() * 4) : FACES.has(t.kind) ? 1 : 0;
      const side = t.kind === 'group' ? .12 : t.kind === 'selfie' ? .36 : .2 + r() * .12;
      const known = t.kind === 'kid' ? knows : t.kind === 'selfie' ? r() < .8 : knows;
      const eyes = (i: number) => (t.eyesShut && i === 0 ? .15 : .85 + r() * .12);
      const faces = Array.from({ length: n }, (_, i) => {
        const e = eyes(i), named = known && (i === 0 || r() < .4);
        return {
          box: [clamp(.1 + i * .16 + r() * .05), .2 + r() * .1, side, side * 1.3] as [number, number, number, number], faceScore: 1,
          smile: clamp(t.smile + gauss(r) * .12), eyesOpen: { left: e, right: e }, isBlinking: t.eyesShut && i === 0,
          personId: named ? `p${i}` : null, personName: named ? (t.kind === 'selfie' ? 'Ana' : i === 0 ? who : 'Ana') : undefined, similarity: named ? .8 : 0
        };
      });
      const soft = t.blurry && r() < .9;
      const sharp = clamp(t.blurry ? 30 + gauss(r) * 11 : 72 + gauss(r) * 13, 4, 100);
      const exposure = clamp(t.dark ? 24 + gauss(r) * 5 : light + gauss(r) * 4, 5, 90);
      const clip = clipVector(w, r, t.kind, sub, event, {
        sharp: t.blurry ? -1.3 : 1.6, exposure: t.dark ? -1.2 : 1.4, good: (t.beauty - .45) * 6 + gauss(r) * 1.1, eyes: t.eyesShut ? -1 : 1
      });
      const open = faces.filter(f => !f.isBlinking).length, faceKnown = faces.filter(f => f.personId).length;
      const analysis = {
        photoId: id, faces, faceCount: n, knownFaceCount: faceKnown, strangerCount: n - faceKnown,
        bestSmile: Math.max(0, ...faces.map(f => f.smile)), allEyesOpen: open === n, sharpness: Math.round(sharp), peakSharpness: Math.round(clamp(sharp + 12, 0, 100)),
        motionRatio: soft && r() < .5 ? .12 + r() * .07 : .28 + r() * .2, exposure: Math.round(exposure), brightLevel: t.dark ? 40 : 90,
        highlightClipping: .01 + r() * .03, shadowClipping: t.dark ? .05 + r() * .08 : .01 + r() * .02,
        frameEdge: soft ? .17 + r() * .09 : .33 + r() * .15,
        ...(n ? { faceEdge: soft ? .1 + r() * .05 : .22 + r() * .1, faceEdgeFine: soft ? .08 + r() * .03 : .16 + r() * .08, faceStreak: soft ? .6 + r() * .1 : .82 + r() * .15 } : {}),
        sceneType: n > 1 ? 'group' : n === 1 ? 'portrait' : t.kind === 'thing' ? 'detail' : 'landscape',
        sceneTags: refineTags(r() < .85 ? tags : [], clip),
        ...(n ? { groupEyesOpenRatio: open / n, mainEyesOpenRatio: open / n, groupSmileRatio: faces.filter(f => f.smile > .5).length / n, avgEyeContact: clamp(.6 + gauss(r) * .2), joy: clamp(t.smile + gauss(r) * .15), ruleOfThirds: r(), headroom: clamp(.6 + gauss(r) * .2), subjectInFocus: t.blurry ? (r() < .5 ? false : undefined) : true } : {}),
        compositionScore: clamp(.5 + (t.beauty - .5) * .5 + gauss(r) * .15), colorHarmonyScore: clamp(.55 + (t.beauty - .5) * .4 + gauss(r) * .18),
        cameraMake: 'Xiaomi', cameraModel: '15T', iso: t.dark ? 1600 : 100 + Math.floor(r() * 300), exposureTime: .01, fNumber: 1.7, focalLength35mm: 26,
        aesthetic: aestheticOf(clip), clipQuality: qualityOf(clip).score, clipEmbedding: clip, facesPending: false, measured: 4, aiScore: 0, analyzedAt: at
      } as unknown as AnalysisRecord;
      const record = { id, fileName: `${id}.jpg`, importedAt: at, capturedAt: at, capturedAtExact: true, status: 'review', aiDecided: true, rating: 0, dHash: look(extra) } as unknown as PhotoRecord;
      return { record, analysis, truth: t };
    }
  }
  return out.slice(0, count);
}

/** Cât de reușită e poza pentru un om oarecare. */
const worth = (t: Latent) => t.beauty + t.smile * .25 - (t.blurry ? .5 : 0) - (t.eyesShut ? .35 : 0) - (t.dark ? .3 : 0);

/** Aproape nimeni nu ține toate cadrele aceluiași moment: fiecare cadru mai slab decât altul vrea ceva mai mult. */
const spare = (t: Latent) => .5 * t.rank;

/** Oamenii: cât de tare ar vrea poza (peste 0 = o păstrează). Zgomotul se adaugă la alegere, nu aici. */
export const PEOPLE: Record<string, (t: Latent) => number> = {
  parinte: t => (t.kind === 'kid' || t.kind === 'kidBack' ? 2.5 : (worth(t) - (t.kind === 'group' ? .5 : .72)) * 6 - spare(t)),
  perfectionist: t => (t.blurry || t.dark || t.eyesShut ? -2.5 : (t.beauty - .55) * 9 - spare(t)),
  calator: t => (t.kind === 'place' || t.kind === 'city' ? 2.2 - (t.blurry ? 2.5 : 0) : t.kind === 'food' || t.kind === 'thing' ? -2.5 : (worth(t) - .5) * 5) - spare(t),
  faraSelfie: t => (t.kind === 'selfie' ? -2.5 : (worth(t) - .35) * 6 - spare(t)),
  putinDinToate: t => (t.rank > 0 ? -2 : (worth(t) - .4) * 6),
  gurmand: t => (t.kind === 'food' || t.kind === 'pet' ? 2.2 - (t.blurry ? 1.5 : 0) : t.kind === 'place' || t.kind === 'city' || t.kind === 'thing' ? -2 : (worth(t) - .55) * 5) - spare(t)
};
/** Cât de des ar spune același om „da” la poza asta, cu tot cu degetele greșite. */
export const yesShare = (want: number): number => .03 + .94 / (1 + Math.exp(-want * 1.6));
/** Alegerea omului: logistică în jurul gustului, plus 3% degete greșite. */
export function chooses(want: number, r: Rnd): boolean {
  const keep = r() < 1 / (1 + Math.exp(-want * 1.6));
  return r() < .03 ? !keep : keep;
}
