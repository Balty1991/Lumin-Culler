/**
 * core/life.ts
 * Oameni sau animale în poză, după orice semn avem: fețe, nume, CLIP („oamenii sunt departe”), etichete.
 * Regula comună a hotărârilor în lot. Găsit la verificare (24 dec.): „Decid tot” se uita doar la fețe și la
 * pisici/câini, deci un copil văzut din spate putea ajunge la „Nu păstrez”.
 */
export interface LifeInput { faceCount?: number; personNames?: readonly string[]; petNames?: readonly string[]; contentNotes?: readonly string[]; sceneTags?: readonly string[] }

const PEOPLE_TAG = /^(child|baby|person|people|girl|boy|man|woman|toddler|selfie|group photo)$/i;
const ANIMAL_TAG = /^(animal|bird|horse|rabbit|hamster)$|\b(cat|dog|kitten|puppy|pet)\b/i;

/** Un animal în poză, numit sau doar văzut în etichete. */
export function hasAnimal(p: LifeInput): boolean {
  return (p.petNames?.length ?? 0) > 0 || (p.sceneTags ?? []).some(t => ANIMAL_TAG.test(t));
}

export function hasLife(p: LifeInput): boolean {
  return (p.faceCount ?? 0) > 0 || (p.personNames?.length ?? 0) > 0 || hasAnimal(p)
    || (p.contentNotes ?? []).includes('peopleFar') || (p.sceneTags ?? []).some(t => PEOPLE_TAG.test(t));
}
