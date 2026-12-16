/**
 * core/stageOneNative.ts
 * Etapa 1 pe telefon: miniatura și dHash-ul se calculează în Kotlin, din
 * content://. Fișierul original nu trece puntea Capacitor.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { withTimeout } from './workerPool';

/**
 * Plafoanele etapei 1 (raportul Muse val 2, S8-1). Partea nativă are propriul plafon
 * de 30 s pe poză; aici e plasa de deasupra, pentru cazul în care puntea însăși nu
 * mai răspunde. Lotul primește timp după mărime: pozele lui rulează pe 2 fire.
 */
export const SINGLE_TIMEOUT_MS = 35_000;
export function batchTimeoutMs(count: number): number { return 35_000 + count * 3_000; }

export interface StageOneNativeResult {
  dHash: string;
  width: number;
  height: number;
  sharpness: number;
  /** Claritate pe 96 px. Lipsește la un plugin vechi: atunci nu schimbăm decizia. */
  fineSharpness?: number;
  exposure: number;
  paperScore?: number;
  previewBase64: string;
  thumbBase64: string;
  lqipBase64?: string;
}

interface StageOnePluginApi {
  fingerprint(options: { imageUri: string }): Promise<StageOneNativeResult>;
  fingerprintBatch(options: { imageUris: string[] }): Promise<{ items: StageOneNativeResult[] }>;
}

const StageOneNative = registerPlugin<StageOnePluginApi>('StageOne');

export function isStageOneAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('StageOne');
}

export async function fingerprintUri(imageUri: string): Promise<StageOneNativeResult> {
  if (!isStageOneAvailable()) {
    throw new Error('Etapa 1 nativă există doar în aplicația Android.');
  }
  return withTimeout(StageOneNative.fingerprint({ imageUri }), SINGLE_TIMEOUT_MS, 'Amprenta pozei a durat prea mult.');
}

/** Mai multe poze, decodate în paralel pe telefon. Nu trece prin 1280 px. */
export async function fingerprintBatch(imageUris: string[]): Promise<StageOneNativeResult[]> {
  if (!isStageOneAvailable()) {
    throw new Error('Etapa 1 nativă există doar în aplicația Android.');
  }
  const result = await withTimeout(StageOneNative.fingerprintBatch({ imageUris }), batchTimeoutMs(imageUris.length), 'Amprenta lotului a durat prea mult.');
  return result.items ?? [];
}

export function base64ToBlob(b64: string, type = 'image/jpeg'): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}
