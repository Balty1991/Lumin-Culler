/**
 * lumin/textSearch.ts
 * Căutarea în cuvinte: „pisică pe pat”, „Ana”, „bon”, „octombrie”. Fără model
 * nou: caută în ce știe deja AI-ul despre fiecare poză — etichetele de scenă
 * (în română și engleză), descrierea făcută pe telefon, textul citit din poză,
 * oamenii și animalele numite, luna și ziua. Fără diacritice, fără majuscule.
 */
import { translateSceneTag } from '../core/sceneTagLabels';
import { cuvinteDinText, seGasesteAproape, LUNGIME_MINIMA } from '../core/searchFuzzy';

export interface SearchablePhoto {
  id: string;
  fileName: string;
  capturedAt?: number;
  importedAt: number;
  sceneTags?: string[];
  aiDescription?: string;
  aiDescriptionTr?: string;
  ocrText?: string;
  personNames: string[];
  petNames?: string[];
  aside?: string;
  faceCount: number;
  /** Cele mai frecvente 3 culori din cadru (hex), din analiza de la import. */
  dominantColors?: string[];
}

/** Cuvinte pe care oamenii le caută, legate de etichetele modelului. */
export const SYNONYMS: Record<string, string[]> = {
  copil: ['child', 'baby', 'person', 'persoana', 'copil', 'kid', 'toddler'],
  copii: ['child', 'baby', 'person', 'kid'],
  bebe: ['baby', 'child', 'infant'],
  oameni: ['person', 'people', 'persoana'],
  selfie: ['selfie', 'person', 'face'],
  mare: ['beach', 'sea', 'ocean', 'water', 'plaja'],
  plaja: ['beach', 'sea', 'sand'],
  munte: ['mountain', 'hill', 'rock', 'landscape'],
  zapada: ['snow', 'winter'],
  mancare: ['food', 'dish', 'meal', 'cuisine', 'pizza', 'cake'],
  tort: ['cake', 'dessert'],
  masina: ['car', 'vehicle'],
  // Fără „pet”: aducea și pisicile la câini și invers (raportat cu captură).
  caine: ['dog', 'puppy'],
  pisica: ['cat', 'kitten'],
  animal: ['dog', 'cat', 'pet', 'bird', 'horse', 'kitten', 'puppy'],
  bon: ['receipt', 'paper', 'text', 'document'],
  document: ['document', 'paper', 'text', 'receipt'],
  acte: ['document', 'paper', 'text'],
  // Actele de identitate se caută după numele lor („buletin”, „pașaport”), dar în poză
  // scrie „carte de identitate”, iar modelul vede doar hârtie/document (verificat: nu găsea nimic).
  buletin: ['document', 'paper', 'text', 'act'],
  pasaport: ['document', 'paper', 'text', 'act'],
  identitate: ['document', 'paper', 'text', 'act'],
  captura: ['screenshot'],
  flori: ['flower', 'plant', 'garden'],
  parc: ['park', 'tree', 'grass', 'garden', 'playground'],
  apus: ['sunset', 'sky', 'dusk'],
  noapte: ['night', 'dark'],
  craciun: ['christmas', 'christmas tree', 'santa'],
  petrecere: ['party', 'cake', 'balloon', 'celebration'],
  // „Aniversare” nu e o etichetă: e tort, lumânări, baloane, petrecere (raportat: nu găsea nimic potrivit).
  aniversare: ['birthday', 'cake', 'candle', 'balloon', 'party', 'tort', 'petrecere', 'celebration'],
  aniversari: ['birthday', 'cake', 'candle', 'balloon', 'party'],
  ziua: ['birthday', 'cake', 'candle', 'balloon', 'party'],
  nastere: ['birthday', 'cake', 'candle', 'balloon', 'party'],
  scoala: ['school', 'classroom', 'book'],
  gradinita: ['child', 'classroom', 'toy', 'playground'],
  soare: ['sun', 'sunny', 'sky', 'sunset'],
  cer: ['sky', 'cloud'],
  nori: ['cloud', 'sky'],
  zambet: ['smile', 'smiling', 'laugh', 'fun'],
  rade: ['laughing', 'laugh', 'smiling'],
  ras: ['laughing', 'laugh'],
  veseli: ['laughing', 'smiling', 'happy'],
  zambind: ['smile', 'smiling', 'laugh'],
  bebelus: ['baby', 'infant', 'toddler'],
  fetita: ['child', 'girl', 'baby'],
  baiat: ['child', 'boy'],
  familie: ['person', 'people', 'persoana', 'family'],
  prieteni: ['person', 'people', 'persoana', 'fun'],
  bicicleta: ['bicycle', 'bike', 'cycling'],
  minge: ['ball', 'football', 'sport'],
  fotbal: ['football', 'soccer', 'ball', 'sport'],
  piscina: ['pool', 'swimming', 'water'],
  lac: ['lake', 'water', 'river'],
  rau: ['river', 'water', 'lake'],
  padure: ['forest', 'tree', 'woodland', 'jungle'],
  copac: ['tree', 'plant'],
  iarba: ['grass', 'lawn', 'field'],
  gradina: ['garden', 'flower', 'plant', 'grass'],
  frunze: ['leaf', 'leaves', 'autumn', 'plant'],
  oras: ['city', 'building', 'street', 'skyscraper', 'town'],
  strada: ['street', 'road', 'city'],
  casa: ['house', 'home', 'building', 'room'],
  camera: ['room', 'bedroom', 'interior'],
  nunta: ['wedding', 'bride', 'dress', 'flower', 'celebration'],
  botez: ['church', 'baby', 'celebration', 'candle'],
  biserica: ['church', 'temple', 'cathedral'],
  rochie: ['dress', 'gown', 'clothing'],
  haine: ['clothing', 'dress', 'shirt', 'jacket'],
  pantofi: ['shoe', 'footwear', 'sneakers'],
  cafea: ['coffee', 'cup', 'drink'],
  vin: ['wine', 'glass', 'drink'],
  bere: ['beer', 'drink', 'glass'],
  cina: ['dinner', 'food', 'dish', 'meal', 'restaurant'],
  restaurant: ['restaurant', 'food', 'dish', 'meal'],
  jucarie: ['toy', 'teddy bear', 'doll', 'lego'],
  jucarii: ['toy', 'teddy bear', 'doll', 'lego'],
  desen: ['drawing', 'art', 'paper', 'paint'],
  carte: ['book', 'paper', 'text'],
  telefon: ['phone', 'mobile phone', 'screenshot'],
  foc: ['fire', 'flame', 'bonfire', 'candle'],
  lumini: ['light', 'lights', 'night', 'christmas'],
  ploaie: ['rain', 'umbrella', 'cloud'],
  pasare: ['bird'],
  cal: ['horse'],
  avion: ['airplane', 'aircraft', 'airport'],
  tren: ['train', 'railway', 'station'],
  barca: ['boat', 'ship', 'water'],
  vacanta: ['beach', 'sea', 'mountain', 'pool', 'travel', 'vara'],
  // Îmbrăcăminte și accesorii (raportat: „poze cu căciula” / „cu fes” nu găsea nimic).
  caciula: ['hat', 'cap', 'beanie', 'headwear', 'knit cap'],
  fes: ['hat', 'cap', 'beanie', 'headwear', 'knit cap'],
  palarie: ['hat', 'sun hat', 'headwear', 'cap'],
  sapca: ['cap', 'hat', 'baseball cap', 'headwear'],
  ochelari: ['glasses', 'sunglasses', 'eyewear', 'goggles'],
  geaca: ['jacket', 'coat', 'outerwear', 'clothing'],
  scurta: ['jacket', 'coat', 'outerwear'],
  palton: ['coat', 'jacket', 'outerwear'],
  fular: ['scarf', 'clothing'],
  manusi: ['glove', 'gloves', 'mitten'],
  cizme: ['boot', 'boots', 'footwear'],
  adidasi: ['sneakers', 'shoe', 'footwear'],
  tricou: ['shirt', 't-shirt', 'clothing'],
  pijama: ['pajamas', 'clothing', 'bed'],
  umbrela: ['umbrella', 'rain'],
  trotineta: ['scooter', 'kick scooter', 'vehicle'],
  leagan: ['swing', 'playground', 'park'],
  tobogan: ['slide', 'playground', 'park'],
  papusa: ['doll', 'toy'],
  ursulet: ['teddy bear', 'toy', 'stuffed toy'],
  unicorn: ['unicorn', 'toy', 'horse'],
  balon: ['balloon', 'party'],
  baloane: ['balloon', 'party'],
  brad: ['christmas tree', 'tree', 'christmas'],
};

/** Cuvintele de legătură nu se caută: „copil pe plajă la apus” = copil + plajă + apus. */
export const STOP = new Set(['pe', 'la', 'in', 'cu', 'de', 'si', 'din', 'un', 'o', 'cel', 'cea', 'lui', 'ei', 'al', 'ale', 'sau',
  // Cererea în sine, nu ce se caută: „poze cu …”, „arată-mi toate …”, „fes pe cap”.
  'poze', 'poza', 'pozele', 'fotografii', 'fotografia', 'imagini', 'arata', 'aratami', 'gaseste', 'cauta', 'vreau', 'toate', 'mele', 'meu', 'mea', 'cap',
  'the', 'a', 'an', 'at', 'on', 'with', 'of', 'and', 'or', 'by', 'my']);

export const SEASONS_RO = ['iarna', 'iarna', 'primavara', 'primavara', 'primavara', 'vara', 'vara', 'vara', 'toamna', 'toamna', 'toamna', 'iarna'];
const SEASONS_EN = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];

export const MONTHS_RO = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
export const MONTHS_EN = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Cuvântul și sinonimele lui, cu formele românești aduse la cuvântul de bază:
 * „pisici”, „pisicile”, „pisicii” → „pisica”; „câini” → „câine”; „torturi” → „tort”.
 * Fără asta, pluralul nu găsea nimic din ce se vede în poze.
 */
const ENDINGS = ['ilor', 'elor', 'ului', 'ile', 'uri', 'lor', 'ii', 'le', 'ul', 'ei', 'i', 'e', 'a'];
const TAILS = ['', 'a', 'e', 'i', 'ie'];
export function termOptions(term: string): string[] {
  const direct = SYNONYMS[term];
  if (direct) return [term, ...direct];
  for (const end of ENDINGS) {
    if (term.length - end.length < 3 || !term.endsWith(end)) continue;
    const stem = term.slice(0, -end.length);
    for (const tail of TAILS) {
      const key = stem + tail;
      if (SYNONYMS[key]) return [term, key, ...SYNONYMS[key]];
    }
  }
  return [term];
}

function words(s: string): string[] {
  return fold(s).split(/[^a-z0-9]+/).filter(w => w.length > 1 && !STOP.has(w));
}

/** Numele culorilor (ro + en, toate formele), după nuanța unei culori hex. */
export function colorWords(hex: string): string[] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [];
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) h = max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  if (h < 0) h += 360;
  const RED = ['rosu', 'rosie', 'rosii', 'red'], PINK = ['roz', 'pink'];
  if (l < 0.13) return ['negru', 'neagra', 'negre', 'black'];
  if (l > 0.88 && sat < 0.25) return ['alb', 'alba', 'albe', 'white'];
  if (sat < 0.15) return ['gri', 'gray', 'grey'];
  if (h < 15 || h >= 345) return RED;
  if (h >= 320) return [...PINK, ...RED];
  if (h < 40) return l < 0.4 ? ['maro', 'brown'] : ['portocaliu', 'portocalie', 'orange'];
  if (h < 70) return ['galben', 'galbena', 'galbene', 'yellow'];
  if (h < 170) return ['verde', 'verzi', 'green'];
  if (h < 255) return ['albastru', 'albastra', 'albastre', 'blue'];
  if (h < 290) return ['mov', 'violet', 'purple'];
  return l > 0.55 ? PINK : ['mov', 'roz', 'purple', 'pink'];
}
export const COLOR_TERMS = new Set(['rosu', 'rosie', 'rosii', 'red', 'roz', 'pink', 'negru', 'neagra', 'negre', 'black', 'alb', 'alba', 'albe', 'white',
  'gri', 'gray', 'grey', 'maro', 'brown', 'portocaliu', 'portocalie', 'orange', 'galben', 'galbena', 'galbene', 'yellow', 'verde', 'verzi', 'green',
  'albastru', 'albastra', 'albastre', 'blue', 'mov', 'violet', 'purple']);

/**
 * Textul în care se caută, pentru o poză — ținut minte pe obiectul poză.
 * La fiecare apăsare de tastă, căutarea ar reconstrui textul ăsta pentru toate
 * pozele din galerie (etichete traduse, culori, descriere, OCR), de mai multe
 * ori pe poză; măsurat ~0,5 s la 2.000 de poze, la fiecare literă. Câmpurile
 * unei poze nu se schimbă între două apăsări, deci textul se face o dată
 * (același tipar ca `cuvinteCache` din state/store.ts).
 */
const textCache = new WeakMap<SearchablePhoto, { full: string; visual: string }>();

export function searchText(p: SearchablePhoto, withOcr = true): string {
  let hit = textCache.get(p);
  if (!hit) {
    hit = { full: buildSearchText(p, true), visual: buildSearchText(p, false) };
    textCache.set(p, hit);
  }
  return withOcr ? hit.full : hit.visual;
}

function buildSearchText(p: SearchablePhoto, withOcr = true): string {
  const tags = [
    ...(p.sceneTags ?? []).flatMap(t => [t, translateSceneTag(t, 'ro')]),
    ...(p.dominantColors ?? []).flatMap(colorWords)
  ];
  const when = new Date(p.capturedAt ?? p.importedAt);
  const parts = [
    ...tags,
    // Numele fișierului: „buletin-maria.jpg” sau pozele primite pe WhatsApp se caută
    // des chiar după numele ăsta; motorul vechi (matchesSearch) îl căuta, ăsta nu.
    p.fileName,
    p.aiDescription ?? '',
    p.aiDescriptionTr ?? '',
    withOcr ? (p.ocrText ?? '').slice(0, 400) : '',
    ...p.personNames,
    ...(p.petNames ?? []),
    p.aside === 'document' ? 'document bon act' : p.aside === 'screenshot' ? 'captura screenshot' : '',
    p.faceCount > 0 ? 'persoana oameni person' : '',
    MONTHS_RO[when.getMonth()], MONTHS_EN[when.getMonth()], SEASONS_RO[when.getMonth()], SEASONS_EN[when.getMonth()], String(when.getFullYear())
  ];
  return fold(parts.join(' '));
}

/**
 * Pozele potrivite, cele mai potrivite primele. Fiecare cuvânt din căutare
 * trebuie găsit (direct sau printr-un sinonim); scorul crește cu potrivirile exacte.
 */
export function searchPhotos<P extends SearchablePhoto>(photos: readonly P[], query: string): P[] {
  const terms = words(query);
  if (!terms.length) return [];
  const strict = searchTerms(photos, terms);
  if (strict.length) return strict;
  if (terms.length < 2) return fuzzyFallback(photos, terms);
  // Nimic cu toate cuvintele: cele care nu apar nicăieri în galerie (greșeli de scriere,
  // „fes pe fap”) nu mai blochează restul. Raportat: „nu a găsit, deși erau”.
  const texts = photos.map(p => ' ' + searchText(p).replace(/[^a-z0-9]+/g, ' '));
  const known = terms.filter(term => termOptions(term).some(o => texts.some(t => t.includes(' ' + fold(o)))));
  // O culoare nu se aruncă: „geacă roșie” fără nimic roșu nu întoarce toate gecile (raportat:
  // aducea și geaca albastră). Fără rezultat, asistentul trece la căutarea CLIP.
  if (terms.some(term => COLOR_TERMS.has(term) && !known.includes(term))) return [];
  const relaxed = known.length && known.length < terms.length ? searchTerms(photos, known) : [];
  return relaxed.length ? relaxed : fuzzyFallback(photos, terms);
}

/**
 * Ultima plasă, doar când tot ce e mai sus a dat gol: același cuvânt, scris cu o
 * singură greșeală („nunat” pentru „nuntă”, litere inversate pe tastatura
 * telefonului). Motorul vechi o avea (matchesSearch, prin core/searchFuzzy);
 * căutarea din Galerie nu — o greșeală de tastare dădea zero rezultate, deși
 * pozele existau. Rulează doar la rezultat gol, deci nu costă nimic căutările
 * care găsesc. Paznicul de culoare de mai sus rămâne înaintea ei: o culoare
 * scrisă corect, dar inexistentă, nu e „salvată” de plasă.
 */
function fuzzyFallback<P extends SearchablePhoto>(photos: readonly P[], terms: string[]): P[] {
  if (!terms.some(t => t.length >= LUNGIME_MINIMA)) return [];
  const out: { p: P; t: number }[] = [];
  for (const p of photos) {
    const text = ' ' + searchText(p).replace(/[^a-z0-9]+/g, ' ');
    const bag = cuvinteDinText(text);
    const ok = terms.every(term =>
      termOptions(term).some(o => text.includes(' ' + fold(o))) || seGasesteAproape(term, bag));
    if (ok) out.push({ p, t: p.capturedAt ?? p.importedAt });
  }
  return out.sort((a, b) => b.t - a.t).map(x => x.p);
}

function searchTerms<P extends SearchablePhoto>(photos: readonly P[], terms: string[]): P[] {
  const scored: { p: P; score: number; t: number; seen: boolean }[] = [];
  for (const p of photos) {
    // Potrivire de la începutul cuvântului: „Ana” nu mai găsește „banana”, „Ioana”,
    // „canapea” (raportat). Prefixul rămâne: „pisic” găsește „pisică”.
    const text = ' ' + searchText(p).replace(/[^a-z0-9]+/g, ' ');
    const names = ' ' + fold(p.personNames.join(' ')).replace(/[^a-z0-9]+/g, ' ');
    let score = 0;
    let all = true;
    for (const term of terms) {
      const options = termOptions(term);
      const hit = options.find(o => text.includes(' ' + fold(o)));
      if (!hit) { all = false; break; }
      score += hit === term ? 2 : 1;
      // Persoana numită exact cum ai scris: prima.
      if (names.includes(' ' + fold(term) + ' ') || names.endsWith(' ' + fold(term))) score += 6;
    }
    if (all) {
      // „Văzut” = cuvintele se regăsesc în ce e ÎN poză (etichete, descriere, oameni), nu doar
      // în textul citit de pe ea. Raportat: „poze cu pisici” întorcea un bon de mâncare pentru pisici.
      const visual = ' ' + searchText(p, false).replace(/[^a-z0-9]+/g, ' ');
      const seen = terms.every(term => termOptions(term).some(o => visual.includes(' ' + fold(o))));
      scored.push({ p, score, t: p.capturedAt ?? p.importedAt, seen });
    }
  }
  // La scor egal, cele mai noi întâi (nu ordinea importului).
  // Dacă există poze în care subiectul se vede, cele găsite doar după textul de pe ele rămân afară;
  // când nu există (ex. numele unui magazin), textul citit e tot ce avem și se întoarce el.
  const pool = scored.some(x => x.seen) ? scored.filter(x => x.seen) : scored;
  return pool.sort((a, b) => b.score - a.score || b.t - a.t).map(x => x.p);
}

/**
 * O potrivire „doar din text”: poza e un document/captură, sau cuvântul apare doar în
 * textul citit din ea (OCR), nu în oameni, etichete sau descriere. Raportat: căutarea
 * „Ada” arăta analizele medicale cu numele ei amestecate printre poze.
 */
export function isTextOnlyMatch(p: SearchablePhoto, query: string): boolean {
  if (p.aside === 'document' || p.aside === 'screenshot' || p.aside === 'received') return true;
  const terms = words(query);
  if (!terms.length || !p.ocrText) return false;
  const ocr = fold(p.ocrText.slice(0, 400));
  const rest = fold(searchText({ ...p, ocrText: '' }));
  return terms.some(t => {
    const options = [t, ...(SYNONYMS[t] ?? [])].map(fold);
    return options.some(o => ocr.includes(o)) && !options.some(o => rest.includes(o));
  });
}

/**
 * Căutarea numește doar lucruri pe care le recunoaștem după etichete („câine”, „pisici”,
 * „tort”), într-un singur cuvânt. Atunci etichetele decid, iar căutarea „după cum arată”
 * (CLIP) nu mai adaugă nimic: aducea pisici, o ladă cu carne și un pachet de vitamine la
 * „câine” (raportat). Combinațiile („copii la apus”) rămân și la CLIP.
 */
export function isLabelQuery(query: string): boolean {
  const terms = words(query);
  // Animalele nu: pentru ele, căutarea CLIP întoarce doar pozele în care specia e chiar
  // animalul cel mai probabil (clipSearch.speciesOf), deci adaugă exact ce lipsește din etichete.
  if (terms.length === 1 && /^(pisi|pisoi|motan|cat|kitten|cain|catel|catei|dog|pupp)/.test(terms[0])) return false;
  return terms.length === 1 && termOptions(terms[0]).length > 1;
}

/**
 * De unde vine potrivirea, pentru APK-ul de test: câmpul și cuvântul găsit
 * (ex. „etichete: dog”). Folosit ca să vedem de ce o poză apare la o căutare.
 */
export function matchReason(p: SearchablePhoto, query: string): string | null {
  const terms = words(query);
  if (!terms.length) return null;
  const when = new Date(p.capturedAt ?? p.importedAt);
  const fields: [string, string][] = [
    ['etichete', (p.sceneTags ?? []).flatMap(t => [t, translateSceneTag(t, 'ro')]).join(' ')],
    ['culori', (p.dominantColors ?? []).flatMap(colorWords).join(' ')],
    ['descriere', `${p.aiDescription ?? ''} ${p.aiDescriptionTr ?? ''}`],
    ['text', (p.ocrText ?? '').slice(0, 400)],
    ['oameni', p.personNames.join(' ')],
    ['animale', (p.petNames ?? []).join(' ')],
    ['fel', p.aside === 'document' ? 'document bon act' : p.aside === 'screenshot' ? 'captura screenshot' : ''],
    ['fete', p.faceCount > 0 ? 'persoana oameni person' : ''],
    ['data', [MONTHS_RO[when.getMonth()], MONTHS_EN[when.getMonth()], SEASONS_RO[when.getMonth()], SEASONS_EN[when.getMonth()], String(when.getFullYear())].join(' ')],
  ];
  for (const term of terms) {
    for (const o of termOptions(term)) {
      for (const [name, txt] of fields) {
        const text = ' ' + fold(txt).replace(/[^a-z0-9]+/g, ' ');
        const i = text.indexOf(' ' + fold(o));
        if (i >= 0) return `${name}: ${text.slice(i + 1).split(' ').slice(0, 3).join(' ')}`;
      }
    }
  }
  return null;
}
