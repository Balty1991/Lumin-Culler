import type { DBCore, DBCoreMutateRequest, Middleware } from 'dexie';
import type { AnalysisRecord } from './db';

/**
 * core/notSo.ts
 * „AI greșit”: ce a spus omul că NU e adevărat despre o poză. Corecția stă pe rândul pozei (PhotoRecord.notSo) și se
 * aplică la fiecare scriere a analizei ei (stratul de mai jos, pe tabela `analyses`), deci o citire nouă a pozei
 * nu aduce greșeala înapoi. Schimbă doar poza asta: nu e o lecție despre celelalte.
 */
export const NOT_SO = ['blurry', 'eyes', 'sleep', 'cry', 'smile', 'pet', 'place', 'series'] as const;
export type NotSo = typeof NOT_SO[number];
export const isNotSo = (v: unknown): v is NotSo => (NOT_SO as readonly unknown[]).includes(v);

const known = new Map<string, readonly NotSo[]>();
export function notSoOf(id: string): readonly NotSo[] { return known.get(id) ?? []; }
export function setNotSo(id: string, list: readonly NotSo[] | undefined): void { if (list?.length) known.set(id, list); else known.delete(id); }
/** La citirea galeriei: corecțiile din bază, înainte să se mai scrie vreo analiză. */
export function loadNotSo(rows: readonly { id: string; notSo?: readonly string[] }[]): void {
  known.clear();
  for (const r of rows) if (r.notSo?.length) setNotSo(r.id, r.notSo.filter(isNotSo));
}

const DROP_TAGS: Partial<Record<NotSo, RegExp>> = {
  sleep: /^(sleep|sleeping|asleep|nap)$/i,
  cry: /^(cry|crying|tears)$/i,
  smile: /^(smile|smiling|happy|laugh|laughing)$/i,
  pet: /^(cat|kitten|dog|puppy|horse|rabbit|bird|hamster|pet|animal)$/i,
  place: /^(christmas tree|cake|birthday cake|beach|park|playground|snow|restaurant|mountain|santa|wedding|concert|party|folk costume)$/i
};
/** O poză despre care omul a spus că e clară: atât, nu mai mult („foarte clară” ar fi inventat). */
const CLEAR_ENOUGH = 70;

/** Analiza, cu semnalele contrazise de om scoase. Fără corecții, același obiect. */
export function applyNotSo<T extends Partial<AnalysisRecord>>(a: T, list: readonly NotSo[]): T {
  if (!list.length) return a;
  const out: T = { ...a };
  const faces = (f: (x: AnalysisRecord['faces'][number]) => AnalysisRecord['faces'][number]) => { if (out.faces) out.faces = out.faces.map(f); };
  for (const k of list) {
    const re = DROP_TAGS[k];
    if (re && out.sceneTags) { const tags = out.sceneTags.filter(t => !re.test(t)); out.sceneTags = tags.length ? tags : undefined; }
    if (k === 'blurry') {
      out.sharpness = Math.max(out.sharpness ?? 0, CLEAR_ENOUGH);
      for (const key of ['faceEdge', 'faceEdgeFine', 'faceStreak', 'frameEdge', 'sweepEdge', 'sweepStreak', 'motionRatio', 'peakSharpness'] as const) delete out[key];
      if (out.subjectInFocus === false) delete out.subjectInFocus;
    } else if (k === 'eyes') {
      faces(f => ({ ...f, isBlinking: false, eyesOpen: { left: 1, right: 1 } }));
      out.allEyesOpen = true;
      if (out.groupEyesOpenRatio !== undefined) out.groupEyesOpenRatio = 1;
      if (out.mainEyesOpenRatio !== undefined) out.mainEyesOpenRatio = 1;
    } else if (k === 'cry') {
      faces(f => ({ ...f, distress: 0, ...(f.emotion ? { emotion: { ...f.emotion, negative: 0 } } : {}) }));
    } else if (k === 'smile') {
      faces(f => ({ ...f, smile: 0, ...(f.emotion ? { emotion: { ...f.emotion, happy: 0 } } : {}) }));
      out.bestSmile = 0; if (out.joy !== undefined) out.joy = 0;
      if (out.groupSmileRatio !== undefined) out.groupSmileRatio = 0;
    }
  }
  return out;
}
export const corrected = <T extends Partial<AnalysisRecord> & { photoId?: string }>(a: T): T => applyNotSo(a, notSoOf(a.photoId ?? ''));

/** Orice scriere a unei analize trece pe aici, oricine ar face-o. */
export const notSoMiddleware: Middleware<DBCore> = {
  stack: 'dbcore', name: 'cp.notSo', level: 2,
  create: core => ({
    ...core,
    table: name => {
      const t = core.table(name);
      if (name !== 'analyses') return t;
      return {
        ...t,
        mutate: (req: DBCoreMutateRequest) => (known.size && (req.type === 'put' || req.type === 'add')
          ? t.mutate({ ...req, values: req.values.map(v => corrected(v as AnalysisRecord)) }) : t.mutate(req))
      };
    }
  })
};
