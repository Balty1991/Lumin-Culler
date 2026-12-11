import { describe, expect, it } from 'vitest';
import { FaceClusterService } from './faceCluster.worker';
import { clusterByMeanSimilarity } from '../core/sfaceClustering';
import type { FaceRef } from '../lumin/faceIdentity';

/**
 * Serviciul din worker trebuie să dea EXACT aceleași grupări ca funcția
 * pură din core — mutarea în worker schimbă doar firul de execuție, nu
 * rezultatul. Același motiv pentru care hashCompare.worker.test.ts
 * verifică serviciul complet, nu doar piesele lui.
 */
const box: [number, number, number, number] = [0, 0, 10, 10];
const face = (photoId: string, embedding: number[]): FaceRef => ({ photoId, faceIndex: 0, box, embedding });

const fixture: FaceRef[] = [
  face('a', [1, 0.1]),
  face('b', [0, 1]),
  face('c', [0.95, 0.15]),
  face('d', [1, 0])
];

describe('FaceClusterService.clusterSface', () => {
  it('grupează fețele aproape identice și le separă pe cele diferite', async () => {
    const service = new FaceClusterService();
    const groups = await service.clusterSface(fixture, 0.42);
    expect(groups.map(g => g.map(f => f.photoId).sort())).toEqual([['a', 'c', 'd'], ['b']]);
  });

  it('dă rezultate identice cu funcția pură din core', async () => {
    const service = new FaceClusterService();
    expect(await service.clusterSface(fixture, 0.42)).toEqual(clusterByMeanSimilarity(fixture, 0.42));
  });
});
