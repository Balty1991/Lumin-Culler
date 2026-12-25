import { contextEngine } from '../core/learning/ContextEngine';
import { db, type AnalysisRecord, type PhotoRecord } from '../core/db';
import { applyNotSo, setNotSo, type NotSo } from '../core/notSo';
import { lockedFromAutoDecision } from '../core/aiDecision';
import { decidePhotoStatus } from '../core/photoVerdict';
import { applyStrictness, deriveThresholds } from '../core/scoreThresholds';
import { readLibraryScores } from '../core/importPipeline';
import { toView, useStore, type PhotoView } from '../state/store';

/**
 * lumin/notSoFix.ts
 * „Nu e așa”: scoate o afirmație greșită a AI-ului de pe O poză. Semnalul contrazis pleacă din analiza ei
 * (core/notSo.ts), nota și verdictul se refac pe loc, iar corecția rămâne pe rândul pozei. Nu învață modelul nimic:
 * o măsură greșită pe o poză nu e o alegere a omului. Numele și „e bună / nu e bună” au drumurile lor, care învață.
 */
interface Claimed { status: string; sentence: string; personNames: readonly string[]; groupId?: string; notSo?: readonly NotSo[] }
type Tr = (key: string, vars?: Record<string, string | number>) => string;

/** După ce cuvinte se recunoaște fiecare afirmație: foaia arată doar ce chiar s-a spus. */
const SAID: Partial<Record<NotSo, readonly string[]>> = {
  blurry: ['lx.reason.blurry.why', 'lx.reason.blurSevere.why', 'lx.whyDown.sharpness'],
  eyes: ['lx.reason.eyesClosed.why', 'lx.reason.eyesClosed.whyOne', 'lx.reason.eyesMinor.why', 'v40.alege.eyesDown.why', 'lx.note.eyesDown'],
  sleep: ['lx.reason.sleeping.why'],
  cry: ['v40.alege.cryLead', 'v40.alege.cryOneLead', 'v40.alege.mixedLead'],
  smile: ['lx.note.smiling', 'lx.why.softSmile', 'lx.why2.smileOne', 'lx.reason.smile.why', 'lx.reason.laughEyes.why', 'lx.reason.moment.why',
    'v40.alege.m.happy', 'v40.alege.m.inHappy', 'v40.alege.m.smileAt.all', 'v40.alege.m.smileAt.two', 'v40.alege.m.smileAt.one', 'v40.alege.m.smile.one', 'v40.alege.mixedLead'],
  pet: ['lx.why.withPet'],
  place: ['tree', 'cake', 'beach', 'park', 'snow', 'restaurant', 'mountain', 'santa', 'wedding', 'show', 'party', 'folk'].flatMap(k => [`lx.why.place.${k}`, `v40.alege.at.${k}`]).concat('v40.alege.folkOne', 'v40.alege.at.folkOne')
};
export interface Claim { kind: NotSo; text: string }

export function claimsOf(p: Claimed, seriesSize: number, tr: Tr): Claim[] {
  const said = p.sentence.toLowerCase();
  const out: Claim[] = [];
  for (const [kind, keys] of Object.entries(SAID) as [NotSo, readonly string[]][]) {
    // „nu zâmbește” nu e „zâmbește”.
    const hit = keys.find(k => { const s = tr(k).toLowerCase(), at = said.indexOf(s); return at >= 0 && !/\b(nu|not|n't)\s$/.test(said.slice(0, at)); });
    if (hit) out.push({ kind, text: kind === 'place' ? cap(tr(hit)) : tr(`v40.alege.claim.${kind}`) });
  }
  if (p.groupId && seriesSize > 1) out.push({ kind: 'series', text: tr('v40.alege.claim.series', { count: seriesSize }) });
  return out;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ── Câte corecții, pe feluri: doar numere, pentru raportul de probleme ───────

const COUNT_KEY = 'cp.notSo.counts.v1';
export type FixKind = NotSo | 'person' | 'keep' | 'drop';
export function readFixCounts(): Record<string, number> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(COUNT_KEY) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => typeof e[1] === 'number')) : {};
  } catch { return {}; }
}
export function countFix(kind: FixKind, by = 1): void {
  const c = readFixCounts();
  c[kind] = Math.max(0, (c[kind] ?? 0) + by);
  try { localStorage.setItem(COUNT_KEY, JSON.stringify(c)); } catch { /* fără stocare */ }
}
export const fixCountsLine = (): string => Object.entries(readFixCounts()).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${n}`).join(', ') || '0';

// ── Corecția ─────────────────────────────────────────────────────────────────

interface Before { photo: Pick<PhotoRecord, 'status' | 'aiDecided' | 'groupId' | 'notSo'>; analysis: AnalysisRecord; kind: NotSo }

const show = (photo: PhotoRecord, analysis: AnalysisRecord) => {
  const view = toView(photo, analysis);
  useStore.setState(s => ({ photos: s.photos.map(p => (p.id === photo.id ? { ...p, ...view } : p)) }));
};

/** Scoate afirmația și reface verdictul. Întoarce starea de dinainte, pentru „Anulează”, sau `null` dacă poza nu mai e. */
export async function fixClaim(id: string, kind: NotSo): Promise<Before | null> {
  const [rec, analysis] = await Promise.all([db.photos.get(id), db.analyses.get(id)]);
  if (!rec || !analysis) return null;
  const before: Before = { photo: { status: rec.status, aiDecided: rec.aiDecided, groupId: rec.groupId, notSo: rec.notSo }, analysis, kind };
  const notSo = [...new Set([...(rec.notSo ?? []), kind])];
  const next = applyNotSo(analysis, notSo);
  const p = await contextEngine.predict(next, rec.genre);
  Object.assign(next, { aiScore: p.score, aiFactors: p.topFactors, aiUncertainty: p.uncertainty, aiPersonalDelta: p.personalDelta });
  const groupId = kind === 'series' ? '' : rec.groupId;
  let status = rec.status;
  if (!lockedFromAutoDecision(rec) && !rec.aside) {
    const limits = applyStrictness(deriveThresholds(await readLibraryScores()), useStore.getState().cullingStrictness);
    status = decidePhotoStatus(p.score, next, limits);
    // O corecție nu aruncă poza, iar într-o serie cu un cadru deja păstrat al doilea rămâne întrebare.
    if (status === 'rejected' || (status === 'selected' && groupId && useStore.getState().photos.some(x => x.id !== id && x.groupId === groupId && x.status === 'selected'))) status = 'review';
  }
  setNotSo(id, notSo);
  await db.transaction('rw', db.photos, db.analyses, async () => {
    await db.photos.update(id, { notSo, groupId, status });
    await db.analyses.put(next);
  });
  show({ ...rec, notSo, groupId, status }, next);
  countFix(kind);
  return before;
}

export async function undoFix(id: string, before: Before): Promise<void> {
  const rec = await db.photos.get(id);
  if (!rec) return;
  // Ce a hotărât omul între timp rămâne.
  const photo: PhotoRecord = { ...rec, ...before.photo, ...(rec.aiDecided === false ? { status: rec.status, aiDecided: false } : {}) };
  setNotSo(id, before.photo.notSo);
  await db.transaction('rw', db.photos, db.analyses, async () => { await db.photos.put(photo); await db.analyses.put(before.analysis); });
  show(photo, before.analysis);
  countFix(before.kind, -1);
}

/** Părerea AI-ului după corecție, cum o arată cardul de sortare. */
export const leanOf = (p: Pick<PhotoView, 'status' | 'aiDecided'> | undefined): 'keep' | 'drop' | 'unsure' =>
  !p || p.aiDecided === false ? 'unsure' : p.status === 'selected' ? 'keep' : p.status === 'rejected' ? 'drop' : 'unsure';
