/**
 * lumin/trashBreakdown.ts
 * Înainte de o ștergere în bloc: DE CE pleacă fiecare poză, pe grupuri, și care merită
 * privite întâi. Cercetarea de piață (docs/cercetare/piata-2026.md): frica nr. 1 din
 * recenziile aplicațiilor de curățat e „a șters poze care nu semănau” / „a preselectat
 * o grămadă”. O listă de „N poze” nu răspunde la frica asta; „12 mișcate, 8 dubluri,
 * 5 alese de tine, 3 cu oameni (primele de mai jos)” răspunde.
 *
 * Funcție pură: primește pozele, întoarce grupurile și ordinea exemplelor. Textele le pune
 * interfața (TrashPreview.tsx).
 */
import { reasonsFor, type ReasonInput } from './reasons';

/** De ce pleacă o poză, într-un singur cuvânt. Ordinea e cea de afișare. */
export const TRASH_KINDS = ['yours', 'blurry', 'eyesClosed', 'light', 'duplicate', 'aside', 'other'] as const;
export type TrashKind = (typeof TRASH_KINDS)[number];

export interface TrashPhoto extends ReasonInput {
  id: string;
  aiScore: number;
  /** false = a pus-o omul la „Nu păstrez”; altfel motorul. */
  aiDecided?: boolean;
  personNames?: readonly string[] | null;
}

export function trashKind(p: TrashPhoto): TrashKind {
  // Ce a scos omul e alegerea lui: nu-i mai explicăm motivul motorului.
  if (p.aiDecided === false) return 'yours';
  if (p.aside === 'document' || p.aside === 'screenshot' || p.aside === 'received') return 'aside';
  const bad = reasonsFor(p).find(r => r.tone === 'bad')?.key;
  if (bad === 'lx.reason.blurry' || bad === 'lx.reason.blurSevere') return 'blurry';
  if (bad === 'lx.reason.eyesClosed' || bad === 'lx.reason.eyesMinor') return 'eyesClosed';
  if (bad === 'lx.reason.dark' || bad === 'lx.reason.noVisible' || bad === 'lx.reason.bright') return 'light';
  if (p.groupId) return 'duplicate';
  return 'other';
}

/**
 * Pozele aflate în cel puțin un album al omului (val 9, Y3-7). Dosarul privat nu se numără:
 * apartenența la el nu se semnalează nicăieri.
 */
export function inAlbumIds(collections: readonly { isPrivate?: boolean; memberIds: readonly string[] }[]): Set<string> {
  const out = new Set<string>();
  for (const c of collections) if (!c.isPrivate) for (const id of c.memberIds) out.add(id);
  return out;
}

/** Are oameni în cadru (fețe văzute sau oameni numiți)? Acestea se arată primele. */
export function hasPeople(p: TrashPhoto): boolean {
  return p.faceCount > 0 || (p.personNames?.length ?? 0) > 0;
}

export interface TrashBreakdown {
  /** Câte poze pe fiecare motiv, doar motivele prezente, în ordinea TRASH_KINDS. */
  groups: { kind: TrashKind; count: number }[];
  /** Câte au oameni în cadru. */
  withPeople: number;
  /** Exemplele de arătat: întâi cele cu oameni, apoi cele mai reușite (unde o greșeală e plauzibilă). */
  sample: string[];
}

export function trashBreakdown(photos: readonly TrashPhoto[], sampleSize = 12): TrashBreakdown {
  const counts = new Map<TrashKind, number>();
  let withPeople = 0;
  for (const p of photos) {
    const k = trashKind(p);
    counts.set(k, (counts.get(k) ?? 0) + 1);
    if (hasPeople(p)) withPeople++;
  }
  const groups = TRASH_KINDS.filter(k => counts.has(k)).map(k => ({ kind: k, count: counts.get(k)! }));
  const sample = [...photos]
    .sort((a, b) => Number(hasPeople(b)) - Number(hasPeople(a)) || b.aiScore - a.aiScore)
    .slice(0, Math.max(0, sampleSize))
    .map(p => p.id);
  return { groups, withPeople, sample };
}
