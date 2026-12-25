import { useContext, useEffect, useMemo, useState } from 'react';
import { PaneActive, useLxPhotos } from './useLxPhotos';
import { db, type AnalysisRecord, type FaceInsight, type KnownPerson } from '../core/db';
import { readFaces } from '../core/evidence';
import type { FaceCluster } from '../core/faceClustering';
import { noHuman, weakFace, type FaceQuality } from '../core/faceSpace';
import { canEmbedFaces, looksLikeChild, MODEL as SFACE, SAME_PERSON, type FaceRef } from './faceIdentity';
import { useStore } from '../state/store';
import { orderFaces } from './looseOrder';
import { clusterFacesAsync } from '../core/faceClusterPool';

export interface PersonFace {
  name: string;
  /** O poză în care apare, și unde e fața în ea — pentru miniatura rotundă. */
  photoId: string;
  box: [number, number, number, number];
  photoIds: string[];
  /** Cele mai bune portrete ale lui, prima = fața de pe cerc. */
  best?: string[];
  /** Fețele lui sunt de copil mic (lumin/faceIdentity.ts: looksLikeChild). */
  child?: boolean;
}

/**
 * lumin/faces.ts
 * Fețele din bibliotecă: o miniatură pentru fiecare om cunoscut și grupurile
 * de fețe încă fără nume. Citite din analize, unde stă și cutia feței.
 */
/** O față găsită într-o poză, încă fără nume și fără amprentă (vezi mai jos). */
export interface LooseFace {
  photoId: string;
  /** Poziția feței în analiza pozei — ca s-o putem eticheta exact pe ea. */
  faceIndex: number;
  box: [number, number, number, number];
  /** Lipsește când amprenta n-a reușit: fața se poate numi, dar nu se poate asemăna. */
  embedding?: number[];
}

const REPS_KEY = 'lumin-person-faces';

/** Ce poză a folosit omul ca să numească pe cineva — miniatura lui până îl găsim în alte poze. */
export function rememberPersonFace(name: string, face: LooseFace): void {
  try {
    const all = JSON.parse(localStorage.getItem(REPS_KEY) ?? '{}');
    all[name] = face;
    localStorage.setItem(REPS_KEY, JSON.stringify(all));
  } catch { /* fără stocare: doar miniatura lipsește */ }
}

function readPersonFaces(): Record<string, LooseFace> {
  try { return JSON.parse(localStorage.getItem(REPS_KEY) ?? '{}'); } catch { return {}; }
}

/**
 * Fețele primesc amprentă (embedding) doar după ce e numită cel puțin o
 * persoană, deci la început nu există grupuri de fețe de numit — raportat:
 * „Oameni” gol, deși pozele au fețe. Până atunci se arată fețele așa cum sunt,
 * câte una pe poză (cea mai mare), de pe zile diferite.
 */
function looseFaces(analyses: { photoId: string; faces?: { personId: string | null; box: [number, number, number, number] }[] }[], limit = 60): LooseFace[] {
  const out: LooseFace[] = [];
  for (const a of analyses) {
    (a.faces ?? []).forEach((f, faceIndex) => {
      if (f.personId) return;
      if (f.box[2] * f.box[3] < 0.004) return; // fețe prea mici ca să le recunoască omul
      out.push({ photoId: a.photoId, faceIndex, box: f.box });
    });
  }
  return out.sort((x, y) => y.box[2] * y.box[3] - x.box[2] * x.box[3]).slice(0, limit);
}

type PeopleFaces = { people: PersonFace[]; unknown: FaceCluster[]; loose: LooseFace[]; /** Încă se caută: „numește întâi câțiva oameni” ar fi fals. */ loading?: boolean };

/**
 * Cât de bună e o față ca portret al omului: mare, cu ochii deschiși, fără plâns, cu zâmbet. Înainte se lua prima
 * poză găsită, deci Luca apărea peste tot plângând, iar Mia cu ochii închiși.
 */
export function portraitScore(f: Pick<FaceInsight, 'box' | 'smile' | 'isBlinking' | 'eyeContact' | 'mouthOpen' | 'emotion' | 'distress' | 'pitch' | 'eyesOpen'> & { quality?: FaceQuality | null }, others: readonly (readonly number[])[] = []): number {
  const size = Math.min(1, Math.sqrt(Math.max(0, f.box[2] * f.box[3])) / 0.15);
  const crying = (readFaces([f])?.crying ?? 0) > 0;
  const q = f.quality;
  // Neclară sau din profil: cercul mare de la „Cine e?” arăta o pată (raportat cu filmare).
  const seen = !q ? 0 : (q.sharp < 60 ? -2.5 : Math.min(0.8, q.sharp / 400)) + (q.px < 120 ? -1.5 : 0) - 1.5 * q.turn;
  return size + (f.smile ?? 0) + 0.5 * (f.eyeContact ?? 0.5) + seen - (f.isBlinking ? 1.5 : 0) - (crying ? 3 : 0) - (crowded(f.box, others) ? 1 : 0);
}

/** Altcineva intră în cercul decupat în jurul feței: nu se mai înțelege la cine se referă. */
export function crowded(box: readonly number[], others: readonly (readonly number[])[]): boolean {
  const cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2;
  return others.some(o => o !== box && Math.abs(o[0] + o[2] / 2 - cx) < box[2] * 0.62 + o[2] * 0.35 && Math.abs(o[1] + o[3] / 2 - cy) < box[3] * 0.62 + o[3] * 0.35 && o[2] > box[2] * 0.3);
}

/**
 * Un singur calcul pentru toate ecranele care arată oameni: cine cere aceleași persoane la
 * aceeași versiune primește aceeași promisiune. Înainte, până la șase ecrane deschise
 * citeau fiecare toată tabela de analize și grupau fețele pe firul principal, la fiecare
 * placeFaces din timpul citirii (auditul de performanță).
 */
/**
 * Doar pozele cu fețe, citite în pagini cu cedare către UI (Muse val 15, partea 0): citirea
 * integrală a celor 30.000 de analize (cu amprente) de pe Azi bloca interfața ~13 s la CPU ×4.
 */
const FACE_PAGE = 300;
async function readFaceAnalyses(): Promise<{ photoId: string; faces: NonNullable<AnalysisRecord['faces']> }[]> {
  const out: { photoId: string; faces: NonNullable<AnalysisRecord['faces']> }[] = [];
  let last: string | null = null;
  for (;;) {
    const page: AnalysisRecord[] = await (last === null ? db.analyses.orderBy(':id') : db.analyses.where(':id').above(last)).limit(FACE_PAGE).toArray();
    for (const a of page) if (a.faces?.length) out.push({ photoId: a.photoId, faces: a.faces });
    if (page.length < FACE_PAGE) break;
    last = page[page.length - 1].photoId;
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
  return out;
}

let shared: { key: string; persons: readonly KnownPerson[]; promise: Promise<PeopleFaces> } | null = null;
function computePeopleFaces(persons: readonly KnownPerson[], refresh: number): Promise<PeopleFaces> {
  const key = `${refresh}`;
  if (shared && shared.key === key && shared.persons === persons) return shared.promise;
  const promise = readFaceAnalyses().then(async analyses => {
      const people: PersonFace[] = [];
    for (const person of persons) {
      const photoIds: string[] = [];
      const shots: { photoId: string; box: PersonFace['box']; s: number }[] = [];
      const prints: number[][] = [];
      for (const a of analyses) {
        const f = (a.faces ?? []).find(x => x.personId === person.id) as (FaceInsight & { quality?: FaceQuality | null; embeddingModel?: string }) | undefined;
        if (!f) continue;
        photoIds.push(a.photoId);
        shots.push({ photoId: a.photoId, box: f.box, s: portraitScore(f, a.faces.map(x => x.box)) });
        if (f.embeddingModel === SFACE && f.embedding?.length) prints.push(f.embedding);
      }
      shots.sort((x, y) => y.s - x.s);
      const rep = shots[0] ?? readPersonFaces()[person.name];
      if (rep) people.push({ name: person.name, photoId: rep.photoId, box: rep.box, photoIds, best: shots.slice(0, 12).map(x => x.photoId), child: looksLikeChild(prints) });
    }
    // Fețele cu amprentă SFace se grupează după asemănare (lumin/faceIdentity.ts):
    // grupurile de 2+ sunt „Cine e? (N poze)”, restul rămân de ales cu mâna.
    type F = { personId: string | null; box: [number, number, number, number]; embedding?: number[]; embeddingModel?: string; quality?: FaceQuality | null; isBlinking?: boolean; aligned?: boolean; notHuman?: boolean };
    const portrait = new Map<string, number>();
    // Pisica din meme, omul de zăpadă: nu sunt oameni, nici grupate, nici de ales cu mâna.
    const human = (f: F) => !f.notHuman && !noHuman(f.quality);
    // Fața care își așteaptă amprenta nu se dă de sortat cu mâna: în câteva clipe se leagă singură.
    const uri = canEmbedFaces() ? new Set(useStore.getState().photos.filter(p => p.mediaUri).map(p => p.id)) : null;
    const isSface = (f: F) => !f.personId && f.embeddingModel === SFACE && !!f.embedding?.length;
    const sface: FaceRef[] = [];
    const plain = analyses.map(a => {
      const faces = (a.faces ?? []) as F[];
      faces.forEach((f, faceIndex) => { if (!isSface(f) || !human(f)) return;
        portrait.set(`${a.photoId}:${faceIndex}`, portraitScore(a.faces[faceIndex], a.faces.map(x => x.box)));
        sface.push({ photoId: a.photoId, faceIndex, box: f.box, embedding: f.embedding!, quality: f.quality, blinking: !!f.isBlinking, unaligned: f.aligned === false });
      });
      // cele grupate nu mai apar și ca fețe de ales cu mâna
      return { photoId: a.photoId, faces: faces.map(f => (isSface(f) || !human(f) || (uri?.has(a.photoId) && f.embeddingModel !== SFACE) ? { ...f, personId: '__grouped' } : f)) };
    });
    const groups = await clusterFacesAsync(sface, SAME_PERSON);
    const unknown: FaceCluster[] = groups.filter(g => g.length >= 2).slice(0, 12).map(g => ({
      // Prima e fața de pe carte: cea mai limpede și mai singură.
      members: [...g].sort((x, y) => (portrait.get(`${y.photoId}:${y.faceIndex}`) ?? 0) - (portrait.get(`${x.photoId}:${x.faceIndex}`) ?? 0)).map(f => ({ photoId: f.photoId, fileName: '', faceIndex: f.faceIndex, box: f.box, embedding: f.embedding }))
    }));
    const shownGroups = new Set(groups.filter(g => g.length >= 2).slice(0, 12));
    const singles = groups.filter(g => !shownGroups.has(g)).flat().sort((x, y) => Number(weakFace(x)) - Number(weakFace(y)) || y.box[2] * y.box[3] - x.box[2] * x.box[3]);
    return {
      people: people.sort((a, b) => b.photoIds.length - a.photoIds.length),
      unknown,
      loose: [...orderFaces(singles.slice(0, 60).map(({ photoId, faceIndex, box, embedding }) => ({ photoId, faceIndex, box, embedding }))), ...looseFaces(plain)].slice(0, 60)
    };
  });
  shared = { key, persons, promise };
  promise.catch(() => { if (shared?.promise === promise) shared = null; });
  return promise;
}

/** Se termină după ce ecranele au primit fețele de după ultima schimbare: până atunci întrebarea veche stă pe loc. */
export async function peopleSettled(): Promise<void> {
  await new Promise(r => setTimeout(r, 60));
  await shared?.promise.catch(() => undefined);
  await new Promise(r => setTimeout(r, 0));
}

export function usePeopleFaces(persons: readonly KnownPerson[], refresh: number): PeopleFaces {
  const [state, setState] = useState<PeopleFaces>({ people: [], unknown: [], loose: [], loading: true });
  // Un ecran ascuns (altă filă) nu recalculează; o face când e arătat din nou.
  const active = useContext(PaneActive);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    void computePeopleFaces(persons, refresh).then(r => { if (alive) setState(r); }).catch(() => {});
    return () => { alive = false; };
  }, [persons, refresh, active]);
  // Aceleași poze peste tot: fără cele puse deoparte, ascunse sau din afara datei alese. Altfel lista spunea
  // „23 de poze”, iar pagina omului 22 (raportat cu filmare).
  const visible = useLxPhotos();
  return useMemo(() => {
    const ok = new Set(visible.filter(p => !p.aside).map(p => p.id));
    const keep = (l: readonly string[]) => l.filter(id => ok.has(id));
    return {
      ...state,
      people: state.people.map(p => ({ ...p, photoIds: keep(p.photoIds), best: keep(p.best ?? []) })).filter((p, i) => p.photoIds.length > 0 || !state.people[i].photoIds.length)
        .sort((a, b) => b.photoIds.length - a.photoIds.length),
      unknown: state.unknown.map(c => ({ ...c, members: c.members.filter(m => ok.has(m.photoId)) })).filter(c => c.members.length > 1),
      loose: state.loose.filter(f => ok.has(f.photoId))
    };
  }, [state, visible]);
}

/** Fața dintr-o poză, decupată larg, ca fișier — pentru a numi pe cineva din ea (addPerson). */
export async function faceFile(face: LooseFace, url: string): Promise<File | null> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  try { await img.decode(); } catch { return null; }
  const [bx, by, bw, bh] = face.box;
  const pad = 0.6;
  const x = Math.max(0, (bx - bw * pad) * img.naturalWidth);
  const y = Math.max(0, (by - bh * pad) * img.naturalHeight);
  const w = Math.min(img.naturalWidth - x, bw * (1 + pad * 2) * img.naturalWidth);
  const h = Math.min(img.naturalHeight - y, bh * (1 + pad * 2) * img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  canvas.getContext('2d')?.drawImage(img, x, y, w, h, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.92));
  return blob ? new File([blob], 'face.jpg', { type: 'image/jpeg' }) : null;
}
