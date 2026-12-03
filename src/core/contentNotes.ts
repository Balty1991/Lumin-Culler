/**
 * core/contentNotes.ts
 * Ce se vede concret în poză, ca motiv spus pe înțeles: fața acoperită, privirea în altă
 * parte, omul mic și departe, tăiat de margine, străini în cadru. Raportat: „vreau detalii
 * reale de conținut, de exemplu subiectul nu privește direct la cameră”, nu „nu iese în
 * evidență”. Logică pură, din analiza deja făcută (fețe, CLIP); nu calculează nimic nou.
 */
import { peoplePresence, PEOPLE_AT } from './clip/clipEngine';

export type ContentNote =
  | 'faceHidden' | 'peopleFar' | 'eyesDown' | 'lookingAway' | 'smallSubject' | 'cutOff' | 'strangers' | 'noSmile' | 'tightHead'
  | 'lookingAtCamera' | 'closeUp' | 'smiling' | 'wholeFrame';

interface NoteFace { box: [number, number, number, number]; faceScore?: number; eyeContact?: number; smile?: number; personId?: string | null; eyesOpen?: { left: number; right: number } }
export interface NoteInput {
  faces: readonly NoteFace[];
  faceCount: number;
  knownFaceCount?: number;
  strangerCount?: number;
  bestSmile?: number;
  headroom?: number;
  bodyCroppedAtEdge?: boolean;
  clipEmbedding?: ArrayLike<number>;
  sceneTags?: readonly string[];
}

/** Cusururile (în ordinea în care contează) și calitățile, fiecare cel mult o dată. */
export function contentNotesOf(a: NoteInput): ContentNote[] {
  const out: ContentNote[] = [];
  const faces = a.faces.filter(f => f.box[2] > 0 && f.box[3] > 0);
  const main = faces.length ? faces.reduce((x, y) => (x.box[2] * x.box[3] >= y.box[2] * y.box[3] ? x : y)) : undefined;
  const people = (!!a.clipEmbedding && a.clipEmbedding.length === 512 && peoplePresence(a.clipEmbedding) >= PEOPLE_AT)
    || (a.sceneTags ?? []).some(t => /^(child|baby|person|people|girl|boy|man|woman|toddler)$/i.test(t));
  // Oameni în poză, dar nicio față găsită: prea departe sau cu fața acoperită.
  if (a.faceCount === 0 && people) out.push('peopleFar');
  // Față găsită, dar slab: acoperită (fular, glugă).
  if (main && (main.faceScore ?? 1) < 0.5) out.push('faceHidden');
  if (main) {
    const eyes = main.eyesOpen ? (main.eyesOpen.left + main.eyesOpen.right) / 2 : undefined;
    if (eyes !== undefined && eyes < 0.45 && !out.includes('faceHidden')) out.push('eyesDown');
    const area = main.box[2] * main.box[3];
    const contact = faces.map(f => f.eyeContact).filter((x): x is number => typeof x === 'number');
    if (contact.length && Math.max(...contact) < 0.35) out.push('lookingAway');
    if (area < 0.012) out.push('smallSubject');
    if (a.bodyCroppedAtEdge) out.push('cutOff');
    if ((a.strangerCount ?? 0) > 0 && (a.knownFaceCount ?? 0) > 0) out.push('strangers');
    if (typeof a.headroom === 'number' && a.headroom < 0.2) out.push('tightHead');
    if ((a.bestSmile ?? 0) < 0.15 && !out.includes('faceHidden')) out.push('noSmile');
    if (contact.length && Math.max(...contact) >= 0.6) out.push('lookingAtCamera');
    if (area >= 0.06 && !out.includes('faceHidden')) out.push('closeUp');
    if ((a.bestSmile ?? 0) >= 0.6) out.push('smiling');
    if (!a.bodyCroppedAtEdge && area >= 0.012) out.push('wholeFrame');
  }
  return out;
}

export const BAD_NOTES: ReadonlySet<ContentNote> = new Set(['faceHidden', 'peopleFar', 'eyesDown', 'lookingAway', 'smallSubject', 'cutOff', 'strangers', 'tightHead', 'noSmile']);
