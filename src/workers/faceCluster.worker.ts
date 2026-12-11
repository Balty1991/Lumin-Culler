/// <reference lib="webworker" />
/**
 * workers/faceCluster.worker.ts
 *
 * Gruparea fețelor SFace fără nume („Cine e? (N poze)") rula pe firul
 * principal, în lumin/faces.ts, la fiecare reîmprospătare a ecranelor cu
 * oameni (șase ecrane împart același calcul, dar firul tot principal era).
 * Calculul e pătratic în practică — fiecare față se compară cu suma
 * fiecărui grup existent — deci la mii de fețe fără nume blochează
 * vizibil interfața. Algoritmul e cel pur din core/sfaceClustering.ts
 * (același folosit sincron de lumin/faceIdentity.ts), doar firul pe care
 * rulează se schimbă: aici, în worker, rezultatele rămân identice.
 *
 * Tiparul e cel al proiectului (hashCompare.worker.ts): clasă de serviciu
 * expusă prin Comlink, testabilă direct, fără postMessage brut.
 */
import * as Comlink from 'comlink';
import { clusterByMeanSimilarity } from '../core/sfaceClustering';
import type { FaceRef } from '../lumin/faceIdentity';

export class FaceClusterService {
  async clusterSface(faces: FaceRef[], threshold: number): Promise<FaceRef[][]> {
    return clusterByMeanSimilarity(faces, threshold);
  }
}

export type FaceClusterAPI = FaceClusterService;

Comlink.expose(new FaceClusterService());
