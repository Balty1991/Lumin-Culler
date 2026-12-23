/**
 * core/captionTags.ts
 * Ce „citește” Florence-2 în poză („two children in traditional costumes with santa claus”), întors
 * în etichetele pe care le folosesc deja decizia (momentKind), explicațiile (whyText) și căutarea.
 * Raportat cu video, 23 dec.: pozele de la serbare erau judecate doar după claritate și lumină, fără să
 * se știe că sunt copiii cu Moș Crăciun. Doar cuvinte care chiar apar în descriere; nimic ghicit.
 */
const RULES: readonly [RegExp, string][] = [
  [/\b(child|children|kid|kids|boy|boys|girl|girls|toddler|toddlers)\b/, 'child'],
  [/\b(baby|babies|infant|newborn)\b/, 'baby'],
  [/\bsanta( claus)?\b/, 'santa'],
  [/\bchristmas tree\b/, 'christmas tree'],
  [/\b(christmas|nativity|manger)\b/, 'christmas'],
  [/\btraditional (dress|dresses|clothes|clothing|costume|costumes|outfit|outfits)\b|\bfolk (costume|costumes|dress)\b/, 'folk costume'],
  [/\bcostumes?\b/, 'costume'],
  [/\bbirthday\b/, 'birthday'],
  [/\bcake\b/, 'cake'],
  [/\b(wedding|bride|groom)\b/, 'wedding'],
  [/\bparty\b/, 'party'],
  [/\b(stage|performing|performance|recital|concert)\b/, 'concert'],
  [/\b(hug|hugs|hugging|embrace|embracing)\b/, 'hug'],
  [/\b(dance|dances|dancing)\b/, 'dancing'],
  [/\bplaying\b/, 'play'],
  [/\blaugh(s|ing)?\b/, 'laughing'],
  [/\b(sleep|sleeps|sleeping|asleep)\b/, 'sleeping'],
  [/\b(dog|puppy)\b/, 'dog'],
  [/\b(cat|kitten)\b/, 'cat'],
  [/\bbeach\b/, 'beach'],
  [/\bsnow\b/, 'snow'],
  [/\bwaterfall\b/, 'waterfall']
];

export function tagsFromCaption(caption: string | null | undefined): string[] {
  const text = (caption ?? '').toLowerCase();
  if (!text.trim()) return [];
  const out: string[] = [];
  for (const [re, tag] of RULES) if (re.test(text) && !out.includes(tag)) out.push(tag);
  return out;
}

/** Etichetele vechi plus cele citite din descriere, fără dubluri. */
export function mergeCaptionTags(tags: readonly string[] | undefined, caption: string | null | undefined): string[] {
  const out = [...(tags ?? [])];
  for (const t of tagsFromCaption(caption)) if (!out.some(x => x.toLowerCase() === t)) out.push(t);
  return out;
}
