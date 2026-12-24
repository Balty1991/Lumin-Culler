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
  [/\bsanta( claus)?\b(?! (hat|hats|costume|figurine|ornament|decoration))/, 'santa'],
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
  [/\b(cry|cries|crying|sobbing|in tears)\b/, 'crying'],
  [/\b(sleep|sleeps|sleeping|asleep)\b(?! bags?)/, 'sleeping'],
  [/\b(dog|puppy)\b/, 'dog'],
  [/\b(cat|kitten)\b/, 'cat'],
  [/\bbeach\b/, 'beach'],
  [/\bsnow\b(?! globes?)/, 'snow'],
  [/\bwaterfall\b/, 'waterfall']
];

/**
 * Ce e în descriere, dar nu e în fața aparatului: „a toy dog”, „a clock with cats painted on it”,
 * „a baby doll”, „hot dog”. Scos înainte de potrivire; rămâne „toy” sau „drawing”, ca restul să știe.
 */
const THING = '(dogs?|pupp(?:y|ies)|cats?|kittens?|bab(?:y|ies)|child(?:ren)?|boys?|girls?|cake|horses?)';
const PRETEND = new RegExp(`\\b(?:toy|stuffed|plush|ceramic|wooden|plastic|knitted|fake|cartoon|painted|porcelain) (?:\\w+ )?${THING}\\b|\\b${THING}(?:'s)? (?:dolls?|toys?|statues?|figurines?|costumes?|ears|masks?|plush(?:ie)?s?|drawings?|stickers?|topper)\\b`, 'g');
const PICTURED = new RegExp(`\\b(?:drawings?|paintings?|pictures?|posters?|statues?|sculptures?|illustrations?|prints?|figurines?|images?|clock|mug|shirt|sweater|pillow|blanket) (?:of|with|showing) (?:\\w+ ){0,4}?${THING}\\b`, 'g');
function onlyReal(text: string): { text: string; extra: string[] } {
  // „A picture of a cat” la începutul descrierii e chiar poza, nu un tablou.
  const lead = text.replace(/^\s*(?:this is |it is |the image is )?(?:an? |the )?(?:close[- ]?up )?(?:picture|image|photo|photograph) (?:of|with|showing) /, '');
  const extra: string[] = [];
  const out = lead.replace(/\bhot dogs?\b/g, ' ')
    .replace(PRETEND, () => { extra.push('toy'); return ' '; })
    .replace(PICTURED, () => { extra.push('drawing'); return ' '; });
  return { text: out, extra: [...new Set(extra)] };
}

export function tagsFromCaption(caption: string | null | undefined): string[] {
  const raw = (caption ?? '').toLowerCase();
  if (!raw.trim()) return [];
  const { text, extra } = onlyReal(raw);
  const out: string[] = [];
  for (const [re, tag] of RULES) if (re.test(text) && !out.includes(tag)) out.push(tag);
  for (const tag of extra) if (!out.includes(tag)) out.push(tag);
  return out;
}

/** Etichetele vechi plus cele citite din descriere, fără dubluri. */
export function mergeCaptionTags(tags: readonly string[] | undefined, caption: string | null | undefined): string[] {
  const out = [...(tags ?? [])];
  for (const t of tagsFromCaption(caption)) if (!out.some(x => x.toLowerCase() === t)) out.push(t);
  return out;
}
