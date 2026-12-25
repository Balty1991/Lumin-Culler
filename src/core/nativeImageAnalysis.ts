/**
 * core/nativeImageAnalysis.ts
 * Punte catre plugin-ul Capacitor local ImageAnalysis (vezi
 * android/app/src/main/java/com/luminculler/app/plugins/ImageAnalysisPlugin.kt
 * + ImageMath.kt), port Kotlin 1:1 al matematicii de
 * compozitie/claritate/expunere/culoare din workers/faceAnalysis.worker.ts.
 *
 * LEGAT de fluxul real de analiza — apelat din core/nativeAnalysis.ts
 * (orchestratorul pipeline-ului nativ), el insusi apelat din
 * core/workerPool.ts (AnalysisPool) pe Android/Capacitor.
 */
import { registerPlugin, Capacitor } from '@capacitor/core';
import { nativeImageParams, type NativeImageParams, type NativeImageSource } from './nativeImageSource';

export interface NativeImageAnalysisResult {
  sharpness: number;
  exposure: number;
  highlightClipping: number;
  shadowClipping: number;
  /** Absente pe un APK mai vechi decât câmpurile — vezi AnalysisRecord.peakSharpness/motionRatio/brightLevel. */
  peakSharpness?: number;
  motionRatio?: number;
  brightLevel?: number;
  /** Marginile feței și ale cadrului (EdgeDetail.kt, port al core/edgeDetail.ts). */
  faceEdge?: number;
  faceEdgeFine?: number;
  faceStreak?: number;
  frameEdge?: number;
  /** Urma de mișcare a cadrului întreg (core/edgeDetail.ts). */
  sweepEdge?: number;
  sweepStreak?: number;
  /** Cât din poză acoperă un deget pus peste obiectiv (core/lensCover.ts). */
  lensCover?: number;
  horizonTiltDeg?: number;
  ruleOfThirds: number;
  headroom: number;
  compositionScore: number;
  leadingLinesDetected: boolean;
  symmetryDetected: boolean;
  negativeSpaceScore: number;
  lightQuality: 'soft' | 'hard' | 'mixed' | 'unknown';
  goldenHourDetected: boolean;
  subjectInFocus?: boolean;
  bokehQuality: 'good' | 'average' | 'poor' | 'n/a';
  colorHarmonyScore: number;
  dominantColors: string[];
}

interface ImageAnalysisPluginApi {
  analyze(options: NativeImageParams & { faceBoxes?: string }): Promise<NativeImageAnalysisResult>;
}

const ImageAnalysisNative = registerPlugin<ImageAnalysisPluginApi>('ImageAnalysis');

/** Sigur de apelat si pe web — registerPlugin() nu esueaza la incarcare, doar la apelul efectiv al unei metode. */
export function isNativeImageAnalysisAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('ImageAnalysis');
}

export async function analyzeImageNative(
  source: NativeImageSource,
  faceBoxes?: Array<{ x: number; y: number; w: number; h: number }>
): Promise<NativeImageAnalysisResult> {
  if (!isNativeImageAnalysisAvailable()) {
    throw new Error('Analiza nativa de imagine e disponibila doar in aplicatia Android (Capacitor), nu in browser.');
  }
  const params = await nativeImageParams(source);
  return ImageAnalysisNative.analyze(faceBoxes?.length
    ? { ...params, faceBoxes: JSON.stringify(faceBoxes) }
    : params);
}
