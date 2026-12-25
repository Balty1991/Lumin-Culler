/**
 * core/faceKeep.ts
 * O poză recitită (fețe mici, postură, etichete) își măsoară fețele din nou și scria peste cele vechi:
 * amprenta, numele pus de om și „nu e Mia” se pierdeau, iar fața ajungea la „Alte fețe”, de sortat cu
 * mâna. Pe telefon, la două minute de la instalare, aproape toate fețele arătau așa.
 * Aici, la orice scriere a unei analize, o față nouă fără amprentă o moștenește pe a feței vechi din
 * același loc. Cine schimbă numele cu bună știință scrie fața cu amprenta ei, deci trece neatins.
 */
import type { DBCore, DBCoreMutateRequest, Middleware } from 'dexie';

interface AnyFace { box?: number[]; embedding?: number[]; embeddingModel?: string; [k: string]: unknown }
const KEPT = ['embedding', 'embeddingModel', 'aligned', 'quality', 'personId', 'personName', 'autoNamed', 'similarity', 'confirmed', 'notPersonIds', 'notHuman'] as const;

function overlap(a: readonly number[], b: readonly number[]): number {
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / (a[2] * a[3] + b[2] * b[3] - w * h);
}

/** Fețele noi, cu ce se știa despre cele vechi din același loc. Aceeași listă, dacă nu e nimic de păstrat. */
export function keepFaces<T extends AnyFace>(fresh: readonly T[], stored: readonly AnyFace[]): readonly T[] {
  const old = stored.filter(f => f.box && (f.embeddingModel || f.personId || f.notHuman));
  if (!old.length || !fresh.some(f => f.box && !f.embeddingModel)) return fresh;
  const used = new Set<AnyFace>();
  return fresh.map(f => {
    if (!f.box || f.embeddingModel) return f;
    let best: AnyFace | null = null, top = 0.45;
    for (const o of old) { const s = used.has(o) ? 0 : overlap(f.box, o.box!); if (s > top) { best = o; top = s; } }
    // Fără amprentă în bază, fața aceea a fost scrisă la fel: un nume scos rămâne scos.
    if (!best || (!best.embeddingModel && f.personId === null && top > 0.999)) return f;
    used.add(best);
    const out: AnyFace = { ...f };
    for (const k of KEPT) if (best[k] !== undefined && (out[k] === undefined || out[k] === null || k === 'similarity' || k === 'embeddingModel')) (out as Record<string, unknown>)[k] = best[k];
    if (best.similarity === undefined) delete out.similarity;
    return out as T;
  });
}

const recount = (row: Record<string, unknown>, faces: readonly AnyFace[]) => ({ ...row, faces, knownFaceCount: faces.filter(f => f.personId).length, strangerCount: faces.filter(f => !f.personId).length });

export const faceKeepMiddleware: Middleware<DBCore> = {
  stack: 'dbcore', name: 'cp.faceKeep', level: 3,
  create: core => ({
    ...core,
    table: name => {
      const t = core.table(name);
      if (name !== 'analyses') return t;
      return {
        ...t,
        mutate: (req: DBCoreMutateRequest) => {
          if (req.type !== 'put') return t.mutate(req);
          const rows = req.values as { photoId: string; faces?: AnyFace[] }[];
          const at = rows.map((r, i) => (r.faces?.some(f => f?.box && !f.embeddingModel) ? i : -1)).filter(i => i >= 0);
          if (!at.length) return t.mutate(req);
          return t.getMany({ trans: req.trans, keys: at.map(i => rows[i].photoId) }).then(old => {
            const values = [...req.values];
            at.forEach((i, k) => {
              const kept = old[k]?.faces ? keepFaces(rows[i].faces!, old[k].faces) : rows[i].faces!;
              if (kept !== rows[i].faces) values[i] = recount(rows[i] as unknown as Record<string, unknown>, kept);
            });
            return t.mutate({ ...req, values });
          });
        }
      };
    }
  })
};
