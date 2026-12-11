/**
 * core/sfaceClustering.ts
 * Gruparea fețelor SFace după asemănare — algoritmul din
 * lumin/faceIdentity.ts (fiecare față intră în grupul a cărui SUMĂ de
 * amprente e cea mai apropiată, peste prag), mutat aici ca funcție pură,
 * fără dependențe de Capacitor/bază de date/store, ca să poată rula și
 * într-un worker (workers/faceCluster.worker.ts). faceIdentity.clusterFaces
 * delegă aici, deci comportamentul e unic, nu copiat: aceeași ordine de
 * parcurgere, aceeași alegere a grupului (primul cel mai bun, strict mai
 * mare), aceeași sortare descrescătoare după mărime.
 */

function cosine(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || !a.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** Grupare simplă: fiecare față intră în grupul cu media cea mai apropiată, peste prag. */
export function clusterByMeanSimilarity<T extends { embedding: number[] }>(faces: readonly T[], threshold: number): T[][] {
  const groups: { members: T[]; sum: number[] }[] = [];
  for (const f of faces) {
    let best: { g: (typeof groups)[number]; s: number } | null = null;
    for (const g of groups) {
      const s = cosine(f.embedding, g.sum);
      if (s >= threshold && (!best || s > best.s)) best = { g, s };
    }
    if (best) {
      best.g.members.push(f);
      for (let i = 0; i < f.embedding.length; i++) best.g.sum[i] += f.embedding[i];
    } else {
      groups.push({ members: [f], sum: [...f.embedding] });
    }
  }
  return groups.map(g => g.members).sort((a, b) => b.length - a.length);
}
