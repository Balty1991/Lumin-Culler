/**
 * core/nativeFaceMesh.ts
 * Analiza AI nativa (Faza 4) — punte catre plugin-ul Capacitor local FaceMesh
 * (vezi android/app/src/main/java/com/luminculler/app/plugins/FaceMeshPlugin.kt
 * + FaceMeshMath.kt), port catre MediaPipe Face Landmarker al semnalelor fine
 * de fata din faceAnalysis.worker.ts (zambet autentic, emotie aproximata,
 * contact vizual) — dincolo de simpla detectie+procent zambet din Faza 1
 * (ML Kit).
 *
 * emotionSurprise/emotionNegative/engagement/eyeContact sunt APROXIMARI din
 * blendshape-uri MediaPipe (coeficienti de pozitie musculara), NU un port fidel
 * al modelului de emotie dedicat (FER) folosit de Human.js in JS — Google nu
 * publica un clasificator de emotie oficial (vezi comentariul din
 * FaceMeshMath.kt pentru motiv).
 *
 * LEGAT de fluxul real de analiza — apelat din core/nativeAnalysis.ts
 * (orchestratorul pipeline-ului nativ), el insusi apelat din
 * core/workerPool.ts (AnalysisPool) pe Android/Capacitor, DOAR cand exista
 * cel putin o fata detectata (vezi faceMeshGroupStats in nativeAnalysis.ts).
 */
import { registerPlugin, Capacitor } from '@capacitor/core';
import { nativeImageParams, type NativeImageParams, type NativeImageSource } from './nativeImageSource';

export interface NativeFaceMeshInsight {
  /**
   * Caseta fetei, in PIXELI, dedusa din min/max peste cele 478 de puncte.
   *
   * Absenta pe inregistrarile venite dintr-o versiune mai veche a plugin-ului —
   * de-aia e optionala si de-aia calea "landmarker" din nativeAnalysis.ts sare
   * peste fetele fara ea in loc sa presupuna zero.
   */
  boundingBox?: { left: number; top: number; width: number; height: number };
  /** = emotion.happy aproximat (acelasi lucru ca FaceInsight.smile din JS). */
  smile: number;
  emotionSurprise: number;
  emotionNegative: number;
  eyesOpen: { left: number; right: number };
  /** Înclinarea capului sus/jos, în grade (absentă pe pluginuri mai vechi). */
  pitch?: number;
  mouthOpen: boolean;
  genuineSmile: boolean;
  awkwardExpression: boolean;
  engagement: number;
  /** Absent daca matricea de transformare faciala n-a putut fi obtinuta pentru aceasta fata. */
  eyeContact?: number;
}

export interface NativeFaceMeshResult {
  faces: NativeFaceMeshInsight[];
  /** Dimensiunile pe care s-au masurat casetele. Absente pe plugin-uri mai vechi. */
  imageWidth?: number;
  imageHeight?: number;
}

interface FaceMeshPluginApi {
  analyzeFaceMesh(options: NativeImageParams & { grid?: number }): Promise<NativeFaceMeshResult>;
  /** Doar casetele, pe un fir cu prioritate, în afara cozii analizei din fundal. */
  findFaces(options: NativeImageParams & { whole: boolean; grid: number; last: boolean; /** Și fețele din profil sau departe. */ sharp?: boolean }): Promise<NativeFaceMeshResult>;
}

const FaceMeshNative = registerPlugin<FaceMeshPluginApi>('FaceMesh');

/** Sigur de apelat si pe web — registerPlugin() nu esueaza la incarcare, doar la apelul efectiv al unei metode. */
export function isNativeFaceMeshAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('FaceMesh');
}

export async function analyzeFaceMeshNative(source: NativeImageSource, opts?: { grid?: 2 | 3 }): Promise<NativeFaceMeshResult> {
  if (!isNativeFaceMeshAvailable()) {
    throw new Error('Analiza nativa de fata (mesh) e disponibila doar in aplicatia Android (Capacitor), nu in browser.');
  }
  return FaceMeshNative.analyzeFaceMesh({ ...(await nativeImageParams(source)), ...(opts?.grid ? { grid: opts.grid } : {}) });
}

type Box = NonNullable<NativeFaceMeshInsight['boundingBox']>;
const centerIn = (a: Box, b: Box) => {
  const x = a.left + a.width / 2, y = a.top + a.height / 2;
  return x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height;
};

/** Fețele din `more` care lipsesc din `base`, aduse în pixelii lui `base`. O față nu intră de două ori. */
export function mergeFaceMesh(base: NativeFaceMeshResult, more: NativeFaceMeshResult): NativeFaceMeshResult {
  if (!base.faces.length) return more;
  const kx = base.imageWidth && more.imageWidth ? base.imageWidth / more.imageWidth : 1;
  const ky = base.imageHeight && more.imageHeight ? base.imageHeight / more.imageHeight : 1;
  const faces = [...base.faces];
  for (const f of more.faces) {
    if (!f.boundingBox) continue;
    const b = f.boundingBox;
    const box = { left: b.left * kx, top: b.top * ky, width: b.width * kx, height: b.height * ky };
    if (faces.some(o => o.boundingBox && (centerIn(box, o.boundingBox) || centerIn(o.boundingBox, box)))) continue;
    faces.push({ ...f, boundingBox: box });
  }
  return { ...base, faces };
}

/** Sub cât din lățimea pozei o față cere și căutarea pe bucăți: lângă ea pot fi altele nevăzute. */
export const CLOSE_FACE = 0.3;

/**
 * Detectorul vede fețele apropiate. Când toate cele găsite sunt mici, lângă ele rămân des altele
 * nevăzute (măsurat pe 48 de poze: familia la brad, 2 din 4 fețe; cu bucățile, 4 din 4).
 */
export function facesMayBeMissing(r: NativeFaceMeshResult): boolean {
  if (!r.faces.length || !r.imageWidth) return false;
  return r.faces.every(f => (f.boundingBox?.width ?? 0) / r.imageWidth! < CLOSE_FACE);
}

export type FaceBox = [number, number, number, number];

/**
 * Toate fețele, oricât de mici: pentru „Trimite protejat”, unde o față nevăzută pleacă neacoperită.
 *
 * Doi pași: întâi poza întreagă și bucățile 2×2, într-un singur apel (o familie în cadru: 4 din 4);
 * `onFirst` spune că partea fără de care nu se trimite e gata. Apoi bucățile 3×3, pentru oameni departe.
 * `searched` = ce a căutat deja analiza (AnalysisRecord.facesSearched); fețele acelea sunt salvate. Căutarea
 * `sharp` (profil, departe) nu face parte din analiză, deci se face mereu: fără ea rămâneau copii neacoperiți.
 * Aruncă doar dacă prima parte n-a reușit deloc.
 */
export async function findAllFaces(source: NativeImageSource, onFirst?: (found: FaceBox[]) => void, searched = 0): Promise<FaceBox[]> {
  const params = await nativeImageParams(source);
  // O căutare care pică nu le aruncă pe cele dinainte: fețele deja găsite rămân acoperite.
  const near = await FaceMeshNative.findFaces({ ...params, whole: searched < 2, grid: searched < 2 ? 2 : 0, last: searched >= 3, sharp: true }).catch(async () => {
    if (searched >= 2) return null;
    const whole = await analyzeFaceMeshNative(source).catch(() => null);
    const parts = await analyzeFaceMeshNative(source, { grid: 2 }).catch(() => null);
    if (!whole && !parts) throw new Error('fețele n-au putut fi căutate');
    return whole && parts ? mergeFaceMesh(whole, parts) : whole ?? parts;
  });
  if (near) onFirst?.(normBoxes(near));
  if (searched >= 3) return near ? normBoxes(near) : [];
  const far = await FaceMeshNative.findFaces({ ...params, whole: false, grid: 3, last: true })
    .catch(() => analyzeFaceMeshNative(source, { grid: 3 }).catch(() => null));
  const all = near && far ? mergeFaceMesh(near, far) : near ?? far;
  return all ? normBoxes(all) : [];
}
function normBoxes(all: NativeFaceMeshResult): [number, number, number, number][] {
  const w = all.imageWidth ?? 0, h = all.imageHeight ?? 0;
  if (!w || !h) return [];
  return all.faces.flatMap(f => f.boundingBox
    ? [[f.boundingBox.left / w, f.boundingBox.top / h, f.boundingBox.width / w, f.boundingBox.height / h] as [number, number, number, number]] : []);
}
