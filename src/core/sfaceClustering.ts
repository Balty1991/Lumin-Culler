/**
 * core/sfaceClustering.ts
 * Numele sub care ecranele și workerul cer gruparea fețelor; regulile stau în core/faceSpace.ts.
 */
import { groupFaces, type GroupFace } from './faceSpace';

export function clusterByMeanSimilarity<T extends GroupFace>(faces: readonly T[], threshold: number): T[][] {
  return groupFaces(faces, threshold);
}
