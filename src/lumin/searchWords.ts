/**
 * lumin/searchWords.ts
 * Cuvintele căutării: când sunt două forme același cuvânt („munți” / „munte”, „cakes” / „cake”),
 * ce etichete stau sub un cuvânt de om și ce rude au mai multe nume („bunica” / „grandma”).
 */
import { SYNONYMS, termOptions } from './textSearch';
import { oSinguraGreseala } from '../core/searchFuzzy';

/** Completări la textSearch.SYNONYMS: primul cuvânt e cel mai apropiat de ce cere omul. */
const MORE: Record<string, string[]> = {
  cadou: ['gift', 'present'], cadouri: ['gift', 'present'], inghetata: ['ice cream', 'gelato'], sanie: ['sled', 'sledding', 'snow'],
  sanius: ['sled', 'sledding', 'snow'], patine: ['skating', 'ice skating', 'ice'], patinoar: ['skating', 'ice skating', 'ice'], schi: ['skiing', 'skis', 'ski'],
  drumetie: ['hiking', 'trail', 'mountain'], excursie: ['hiking', 'travel', 'mountain', 'beach'], concediu: ['vacation', 'beach', 'sea', 'mountain', 'pool', 'travel'],
  lumanari: ['candle'], lumanare: ['candle'], artificii: ['fireworks'], prajitura: ['cake', 'cookie', 'pastry', 'dessert'], fursecuri: ['cookie', 'baking'],
  serbare: ['stage', 'costume', 'performance', 'concert', 'choir'], cai: ['horse'], pui: ['chicken', 'puppy', 'kitten'], acvariu: ['aquarium', 'fish'],
  munti: ['mountain', 'hill', 'rock', 'landscape'], peisaj: ['landscape', 'natural landscape', 'mountain', 'nature'], natura: ['nature', 'forest', 'landscape', 'tree'],
  bebelusi: ['baby', 'infant', 'toddler'], nas: ['nose'], gratar: ['barbecue', 'grill', 'food'], dans: ['dancing', 'dance'], somn: ['sleeping', 'sleep'], doarme: ['sleeping', 'sleep', 'asleep'],
  catel: ['dog', 'puppy'], catei: ['dog', 'puppy'], pisoi: ['cat', 'kitten'], motan: ['cat'],
  oameni: ['people', 'person', 'crowd', 'persoana'], persoane: ['people', 'person', 'persoana'],
  kids: ['child', 'baby', 'kid', 'toddler', 'person'], children: ['child', 'baby', 'kid', 'toddler', 'person'], kid: ['child', 'baby', 'toddler', 'person'], child: ['child', 'kid', 'toddler', 'baby'],
  birthday: ['birthday', 'candle', 'balloon', 'party', 'cake'], vacation: ['vacation', 'beach', 'sea', 'mountain', 'pool', 'travel'], holiday: ['vacation', 'holiday', 'beach', 'sea', 'mountain', 'pool'],
  seaside: ['beach', 'sea', 'ocean', 'sand'], sea: ['sea', 'beach', 'ocean', 'water'], beach: ['beach', 'sea', 'sand'], friends: ['friendship', 'people', 'person'], family: ['family', 'people', 'person'],
  plane: ['airplane', 'aircraft', 'airport'], bike: ['bicycle', 'bike', 'cycling'], food: ['food', 'dish', 'meal', 'cuisine'], people: ['people', 'person', 'crowd', 'persoana'],
  dog: ['dog', 'puppy'], cat: ['cat', 'kitten'], pets: ['dog', 'cat', 'pet', 'kitten', 'puppy'], receipt: ['receipt', 'document'], document: ['document', 'receipt', 'paper'],
  christmas: ['christmas', 'christmas tree', 'santa'], snow: ['snow', 'winter', 'ice'], flower: ['flower', 'flowering plant', 'bouquet'], skating: ['skating', 'ice skating', 'ice'],
};

/** Expresii care înseamnă altceva decât cuvintele lor luate pe rând. */
export const PHRASES: Record<string, string[]> = {
  'om de zapada': ['snowman'], 'oameni de zapada': ['snowman'], 'apus de soare': ['sunset', 'dusk'], 'rasarit de soare': ['sunrise', 'dawn'], 'brad de craciun': ['christmas tree'], 'bradul de craciun': ['christmas tree'],
  'pom de craciun': ['christmas tree'], 'loc de joaca': ['playground'], 'locul de joaca': ['playground'], 'zi de nastere': ['birthday', 'candle', 'balloon', 'party', 'cake'], 'ziua de nastere': ['birthday', 'candle', 'balloon', 'party', 'cake'],
  'christmas tree': ['christmas tree'], 'ice cream': ['ice cream', 'gelato'], 'teddy bear': ['teddy bear'], 'ursulet de plus': ['teddy bear'], 'mic dejun': ['breakfast'], 'captura de ecran': ['screenshot'], 'capturi de ecran': ['screenshot'],
};

/** Etichete prea largi ca să fie „exact ce ai cerut”: ajung la „Poate și acestea”. */
const LOOSE = new Set(['person', 'persoana', 'people', 'face', 'text', 'paper', 'water', 'sky', 'clothing', 'tree', 'plant', 'grass', 'rock', 'landscape', 'fun', 'travel', 'dessert', 'drink', 'cup', 'glass',
  'room', 'building', 'light', 'vehicle', 'sport', 'art', 'nature', 'food', 'interior', 'cloud', 'home', 'headwear', 'footwear', 'outerwear', 'winter', 'autumn', 'ice', 'cap', 'garden', 'dress', 'toy', 'dish', 'meal', 'bed', 'book']);

/** Rudele: omul scrie „bunica”, dar a numit-o „Buni” (sau invers, în engleză). */
const KIN = [
  ['bunica', 'buni', 'mamaie', 'grandma', 'granny', 'nana', 'grandmother'], ['bunicul', 'bunicu', 'bunic', 'tataie', 'grandpa', 'granddad', 'grandfather'],
  ['mama', 'mami', 'mamica', 'mommy', 'mom', 'mum', 'mummy', 'mother'], ['tata', 'tati', 'taticul', 'dad', 'daddy', 'father'],
];
export const kinOf = (w: string): readonly string[] | null => KIN.find(k => k.includes(w)) ?? null;

const SUFFIX = ['urilor', 'urile', 'elor', 'ilor', 'ului', 'iile', 'ile', 'ele', 'uri', 'lor', 'ii', 'ie', 'le', 'ul', 'ei', 'es', 'a', 'e', 'i', 'u', 's'];
function stem(w: string): string {
  let s = w.endsWith('ies') ? `${w.slice(0, -3)}y` : w;
  for (const x of SUFFIX) if (s.length - x.length >= 3 && s.endsWith(x)) { s = s.slice(0, -x.length); break; }
  return s.replace(/oa/g, 'o').replace(/ea/g, 'e').replace(/z$/, 'd');
}
const stems = new Map<string, string>();
const stemOf = (w: string): string => { let s = stems.get(w); if (s === undefined) { s = stem(w); if (stems.size > 20_000) stems.clear(); stems.set(w, s); } return s; };

/** Același cuvânt, altă formă. Cuvintele scurte cer potrivire strictă: „mar” (măr) nu e „mare”. */
export function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length < 3) return false;
  if (short.length === 3) return long.startsWith(short) && ['s', 'es', 'ul', 'uri', 'ului', 'urile'].includes(long.slice(3));
  const s = stemOf(short);
  return s === stemOf(long) && (s.length >= 4 || a.length === b.length || long.startsWith(short));
}

const KEYS = [...new Set([...Object.keys(SYNONYMS), ...Object.keys(MORE)])];

/** Etichetele de sub un cuvânt: `clear` = chiar asta, `loose` = prin apropiere. Null: nu-l știu. */
export function conceptOf(w: string): { key: string; clear: string[]; loose: string[] } | null {
  let key: string | undefined = MORE[w] || SYNONYMS[w] ? w : undefined;
  let tags = MORE[w] ?? SYNONYMS[w];
  if (!tags) {
    const opt = termOptions(w);
    if (opt.length > 1) { key = opt[1]; tags = MORE[opt[1]] ?? opt.slice(2); }
    else { key = Object.keys(MORE).find(k => w.startsWith(k) && sameWord(k, w)) ?? Object.keys(MORE).find(k => sameWord(k, w)); tags = key ? MORE[key] : tags; }
  }
  if (!tags || !key) return null;
  const people = /^(oameni|people|persoane)$/.test(key);
  const clear = tags.filter((x, i) => !(LOOSE.has(x) && (i > 0 || x === 'person')) || people);
  return { key, clear, loose: tags.filter(x => !clear.includes(x)) };
}

/** Cel mai apropiat cuvânt pentru unul scris greșit; mai strict la cuvintele scurte. */
export function nearest(w: string, pool: Iterable<string>): string | null {
  const plain = w.replace(/sh/g, 's').replace(/tz/g, 't').replace(/(.)\1+/g, '$1');
  let far: string | null = null;
  for (const c of pool) {
    if (c.length < 3 || Math.abs(c.length - w.length) > 2) continue;
    if (plain !== w && plain.length > 3 && c === plain) return c;
    if (w.length === 4 ? c.length === 4 && [...w].sort().join('') === [...c].sort().join('') && oSinguraGreseala(w, c) : w.length > 4 && c.length >= 4 && oSinguraGreseala(w, c)) return c;
    if (!far && w.length >= 8 && c.length >= 7 && c[0] === w[0] && twoSlips(w, c)) far = c;
  }
  return far;
}
/** Două greșeli, la cuvintele lungi: o literă scoasă din fiecare parte le aduce la una singură. */
function twoSlips(a: string, b: string): boolean {
  for (let i = 0; i < a.length; i++) if (oSinguraGreseala(a.slice(0, i) + a.slice(i + 1), b)) return true;
  for (let i = 0; i < b.length; i++) if (oSinguraGreseala(a, b.slice(0, i) + b.slice(i + 1))) return true;
  return false;
}
export const conceptKeys = (): readonly string[] => KEYS;
