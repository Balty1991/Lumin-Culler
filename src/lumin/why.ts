import { usePacedPhotos } from './useLxPhotos';
import { useEffect, useMemo, useState } from 'react';
import { contextEngine } from '../core/learning/ContextEngine';
import { favoritePeople } from '../core/personTaste';
import { seriesLeader, useStore, type PhotoView } from '../state/store';
import { seenSharpness } from '../core/qualityJudge';
import { explainWhy, type WhyResult, type WhySignals } from './whyText';

/**
 * lumin/why.ts
 * De ce ar păstra-o omul, spus ca o propoziție către el, nu ca etichete:
 * „Am păstrat-o: e Angi — păstrezi 9 din 10 poze cu Angi, zâmbește și e clară.”
 * Aici se adună ce știe Lumi (oamenii la care ții, subiectele pe care le păstrezi,
 * seriile); textul îl scrie funcția pură din whyText.ts.
 */
export interface WhyPhoto extends WhySignals {
  personNames: string[];
  sceneTags?: string[];
  groupId?: string;
}

export interface WhyContext {
  loved: { name: string; rate: number }[];
  subjects: string[];
  /** Cel mai bun scor din fiecare serie: „mai e una aproape la fel, mai bună”. */
  groupBest?: ReadonlyMap<string, number>;
  /** Claritatea celui mai bun cadru din fiecare serie: „…una mai clară”. */
  groupBestSharp?: ReadonlyMap<string, number>;
  /** Câte cadre are fiecare serie (doar seriile de cel puțin două contează). */
  groupSize?: ReadonlyMap<string, number>;
  /** Fețele celui mai bun cadru din fiecare serie: „…una în care are ochii deschiși / zâmbește”. */
  groupBestFace?: ReadonlyMap<string, TwinFace>;
}

/** Ce se vede pe fețele cadrului mai reușit (doar ce s-a măsurat). */
export interface TwinFace { faceCount: number; allEyesOpen: boolean; bestSmile: number }
type Twin = { sharpness: number } & Partial<TwinFace>;

/**
 * Ce anume e mai bun la celălalt cadru, spus concret (raportat: „nu explică de ce poza e oprită”):
 * ochii deschiși acolo unde aici sunt închiși, apoi mai clar, apoi zâmbetul. Doar diferențe măsurate.
 */
export function twinEdge(p: WhySignals, twin: Twin | undefined): { sharper: boolean; slight?: boolean; eyes?: boolean; smile?: boolean } {
  const sharper = !!twin && twin.sharpness >= seenSharpness(p) + SHARPER_BY;
  // Treapta dintre „mai clară” și „mai reușită” (Muse val 19, V12): un pic mai clară, sub 10 puncte.
  const slight = !!twin && !sharper && twin.sharpness > seenSharpness(p);
  const base = slight ? { sharper, slight } : { sharper };
  if (!twin || p.faceCount <= 0 || !twin.faceCount) return base;
  const eyes = !p.allEyesOpen && twin.allEyesOpen === true;
  const smile = p.bestSmile < 0.3 && (twin.bestSmile ?? 0) >= 0.6;
  return { ...base, ...(eyes ? { eyes } : {}), ...(smile ? { smile } : {}) };
}

type Tr = (key: string, vars?: Record<string, string | number>) => string;

let cachedSubjects: string[] | null = null;
const GENERIC = new Set(['person', 'people', 'face', 'smile', 'fun', 'selfie', 'skin', 'hair', 'eyelash', 'clothing', 'sleeve', 'jacket', 'happy', 'child', 'baby']);
/** Cu cât trebuie să fie mai clar celălalt cadru ca să spunem „mai clară”, nu doar „mai reușită”. */
const SHARPER_BY = 10;

/** Ce știe Lumi despre gustul omului (subiectele se citesc o dată, apoi din memorie). */
export function useWhyContext(): WhyContext {
  const [subjects, setSubjects] = useState<string[]>(cachedSubjects ?? []);
  useEffect(() => {
    if (cachedSubjects) return;
    void contextEngine.keptSubjects(8).then(list => {
      cachedSubjects = list.map(x => x.tag.toLowerCase());
      setSubjects(cachedSubjects);
    }).catch(() => {});
  }, []);
  const photos = usePacedPhotos();
  const series = useMemo(() => {
    const best = new Map<string, number>();
    const sharp = new Map<string, number>();
    const size = new Map<string, number>();
    const face = new Map<string, TwinFace>();
    const members = new Map<string, PhotoView[]>();
    for (const p of photos) {
      if (!p.groupId || p.aside) continue;
      const g = members.get(p.groupId);
      if (g) g.push(p); else members.set(p.groupId, [p]);
    }
    // Același cadru ca steaua din sortare, nu nota cea mai mare.
    for (const [id, g] of members) {
      const p = seriesLeader(g);
      if (!p) continue;
      size.set(id, g.length); best.set(id, p.aiScore); sharp.set(id, seenSharpness(p));
      face.set(id, { faceCount: p.faceCount, allEyesOpen: p.allEyesOpen, bestSmile: p.bestSmile });
    }
    return { best, sharp, size, face };
  }, [photos]);
  return { loved: favoritePeople(), subjects, groupBest: series.best, groupBestSharp: series.sharp, groupSize: series.size, groupBestFace: series.face };
}

/**
 * Propoziția și etichetele pentru o poză. `twin` = cadrul mai reușit arătat pe ecran
 * (sau doar `true` când știm că e acolo, fără detalii).
 */
export function personalWhyFull(p: WhyPhoto, ctx: WhyContext, tr: Tr, twin?: boolean | Twin | null): WhyResult {
  const inSeries = !!p.groupId && (ctx.groupSize?.get(p.groupId) ?? 0) > 1;
  const best = inSeries && p.groupId ? ctx.groupBest?.get(p.groupId) : undefined;
  const bestSharp = inSeries && p.groupId ? ctx.groupBestSharp?.get(p.groupId) : undefined;
  let betterTwin: { sharper: boolean; slight?: boolean; eyes?: boolean; smile?: boolean } | null = null;
  if (twin && typeof twin === 'object') betterTwin = twinEdge(p, twin);
  else if (twin) betterTwin = { sharper: false };
  // Din serie, doar unde verdictul e deja „n-ai păstra-o” (nu contrazice eticheta AI-ului).
  // Scoasă de AI dintr-o serie = dublura uneia păstrate, chiar cu nota apropiată (raportat: poza de
  // grup, „din 2 poze aproape la fel”, explicată cu „nu are un subiect clar”).
  else if (best !== undefined && ((p.status === 'rejected' && p.aiDecided !== false) || (best > p.aiScore + 3 && p.status !== 'selected' && p.aiScore < 50))) {
    const face = p.groupId ? ctx.groupBestFace?.get(p.groupId) : undefined;
    betterTwin = bestSharp !== undefined ? twinEdge(p, { sharpness: bestSharp, ...face }) : { sharper: false };
  }
  // „Genul de poză pe care o păstrezi” doar pe subiecte care spun ceva
  // (nu „persoană”, „zâmbet”, prezente pe orice poză).
  const keptSubject = (p.sceneTags ?? []).some(t => !GENERIC.has(t.toLowerCase()) && ctx.subjects.includes(t.toLowerCase()));
  // Descrierea scenei, doar în limba omului: traducerea locală sau, pentru engleză, originalul.
  const lang = useStore.getState().locale.slice(0, 2);
  const d = p as { aiDescription?: string; aiDescriptionTr?: string; aiDescriptionLang?: string };
  const scene = d.aiDescriptionTr && d.aiDescriptionLang === lang ? d.aiDescriptionTr : lang === 'en' ? d.aiDescription : undefined;
  return explainWhy(p, {
    scene,
    loved: ctx.loved,
    keptSubject,
    betterTwin,
    bestOfSeries: best !== undefined && p.aiScore >= best && !betterTwin
  }, tr);
}

export function personalWhy(p: WhyPhoto, ctx: WhyContext, tr: Tr, twin?: boolean | Twin | null): string {
  return personalWhyFull(p, ctx, tr, twin).sentence;
}
