import { describe, expect, it } from 'vitest';
import { clusterFacesAsync } from './faceClusterPool';
import { clusterByMeanSimilarity } from './sfaceClustering';
import type { FaceRef } from '../lumin/faceIdentity';

/**
 * În mediul de test (jsdom) nu există Worker, deci wrapperul cade pe
 * același calcul sincron din core — exact comportamentul de rezervă din
 * medii fără suport de workeri. Important: rezultatul e identic cu
 * funcția pură, doar livrat async.
 */
const box: [number, number, number, number] = [0, 0, 10, 10];
const face = (photoId: string, embedding: number[]): FaceRef => ({ photoId, faceIndex: 0, box, embedding });

const fixture: FaceRef[] = [face('a', [1, 0.1]), face('b', [0, 1]), face('c', [0.95, 0.15])];

describe('clusterFacesAsync', () => {
  it('rezultatul e identic cu funcția pură (calea de rezervă fără Worker)', async () => {
    expect(await clusterFacesAsync(fixture, 0.42)).toEqual(clusterByMeanSimilarity(fixture, 0.42));
  });

  it('respectă pragul primit de la apelant', async () => {
    expect(await clusterFacesAsync(fixture, 0.9999)).toHaveLength(3);
  });
});
