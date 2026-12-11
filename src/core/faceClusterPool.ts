/**
 * core/faceClusterPool.ts
 * Wrapper subțire peste faceCluster.worker.ts — un singur worker dedicat,
 * creat leneș la prima folosire și refolosit toată sesiunea (același tipar
 * ca hashComparePool.ts). Consumatorul e lumin/faces.ts (ecranele cu
 * oameni din aplicația live); pragul vine de la apelant
 * (lumin/faceIdentity.ts, SAME_PERSON), ca modulul de aici să nu tragă
 * după el Capacitor/baza de date.
 */
import * as Comlink from 'comlink';
import type { FaceClusterAPI } from '../workers/faceCluster.worker';
import { clusterByMeanSimilarity } from './sfaceClustering';
import { withTimeout } from './workerPool';
import type { FaceRef } from '../lumin/faceIdentity';

let api: Comlink.Remote<FaceClusterAPI> | null = null;
let worker: Worker | null = null;

function getApi(): Comlink.Remote<FaceClusterAPI> {
  if (typeof Worker === 'undefined') throw new Error('Worker indisponibil în acest mediu.');
  if (!api) {
    worker = new Worker(new URL('../workers/faceCluster.worker.ts', import.meta.url), { type: 'module' });
    api = Comlink.wrap<FaceClusterAPI>(worker);
  }
  return api;
}

/** Buget generos, scalat cu numărul de fețe — calculul e pătratic în cel mai rău caz. */
function clusterTimeoutMs(faceCount: number): number {
  return Math.max(60000, faceCount * 50);
}

/**
 * Gruparea fețelor SFace fără nume, pe worker. Dacă workerul nu poate
 * porni (mediu fără Worker, eroare de încărcare) sau depășește bugetul de
 * timp, cădem pe același calcul sincron din core/sfaceClustering.ts:
 * rezultatele sunt identice, doar firul diferă. Instanța de worker
 * blocată se aruncă și se recreează la următorul apel, ca la
 * hashComparePool.
 */
export async function clusterFacesAsync(faces: FaceRef[], threshold: number): Promise<FaceRef[][]> {
  try {
    return await withTimeout(
      getApi().clusterSface(faces, threshold),
      clusterTimeoutMs(faces.length),
      'Gruparea fețelor a durat prea mult.'
    );
  } catch {
    worker?.terminate();
    worker = null;
    api = null;
    return clusterByMeanSimilarity(faces, threshold);
  }
}
