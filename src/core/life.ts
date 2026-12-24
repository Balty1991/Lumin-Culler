/**
 * core/life.ts
 * Oameni sau animale în poză, după orice semn avem: fețe, nume, CLIP („oamenii sunt departe”), etichete.
 * Regula comună a hotărârilor în lot. Găsit la verificare (24 dec.): „Decid tot” se uita doar la fețe și la
 * pisici/câini, deci un copil văzut din spate putea ajunge la „Nu păstrez”.
 */
export interface LifeInput { faceCount?: number; personNames?: readonly string[]; petNames?: readonly string[]; contentNotes?: readonly string[]; sceneTags?: readonly string[] }

const LIFE_TAG = /^(child|baby|person|people|girl|boy|man|woman|toddler|selfie|group photo|cat|kitten|dog|puppy|pet|animal|bird|horse|rabbit|hamster)$/i;

export function hasLife(p: LifeInput): boolean {
  return (p.faceCount ?? 0) > 0 || (p.personNames?.length ?? 0) > 0 || (p.petNames?.length ?? 0) > 0
    || (p.contentNotes ?? []).includes('peopleFar') || (p.sceneTags ?? []).some(t => LIFE_TAG.test(t) || /\b(cat|dog|kitten|puppy|pet)\b/i.test(t));
}
