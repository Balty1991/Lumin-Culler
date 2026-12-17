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
  analyzeFaceMesh(options: NativeImageParams & { tiles?: boolean }): Promise<NativeFaceMeshResult>;
}

const FaceMeshNative = registerPlugin<FaceMeshPluginApi>('FaceMesh');

/** Sigur de apelat si pe web — registerPlugin() nu esueaza la incarcare, doar la apelul efectiv al unei metode. */
export function isNativeFaceMeshAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('FaceMesh');
}

export async function analyzeFaceMeshNative(source: NativeImageSource, opts?: { tiles?: boolean }): Promise<NativeFaceMeshResult> {
  if (!isNativeFaceMeshAvailable()) {
    throw new Error('Analiza nativa de fata (mesh) e disponibila doar in aplicatia Android (Capacitor), nu in browser.');
  }
  return FaceMeshNative.analyzeFaceMesh({ ...(await nativeImageParams(source)), ...(opts?.tiles ? { tiles: true } : {}) });
}
