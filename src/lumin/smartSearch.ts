/**
 * lumin/smartSearch.ts
 * O singură căutare pentru Galerie și Asistent: „mia tort 2025”, „bunica vara”, „munte noiembrie”.
 * Desface cererea în părți (cine, când, unde, ce se vede), fiecare arătată omului ca o etichetă pe
 * care o poate scoate; pozele se potrivesc cu TOATE părțile. Fără model nou și fără rețea: doar ce
 * știe deja telefonul despre poze. Căutarea după cum arată (CLIP) completează prin `addVisual`.
 */
import type { PhotoView } from '../state/store';
import { translateSceneTag } from '../core/sceneTagLabels';
import { countryName, findNearestPlace, getLoadedPlaceIndex, type PlaceIndex } from '../core/placeNames';
import { BLURRY_SHARPNESS } from '../state/batchOps';
import { baseLocale } from '../i18n';
import { photoTime } from './days';
import { beautyScore } from './beauty';
import { ownPhoto } from './coverable';
import { applyFilters, parseQuery, type ParsedQuery } from './assistantQuery';
import { COLOR_TERMS, colorWords, fold, MONTHS_EN, MONTHS_RO, STOP } from './textSearch';
import { conceptKeys, conceptOf, kinOf, nearest, PHRASES, sameWord } from './searchWords';
import type { Birthday } from './birthdays';

export type PartKind = 'person' | 'when' | 'place' | 'thing' | 'color' | 'filter';
export interface Part {
  kind: PartKind;
  /** Cum se arată omului: numele cum l-a scris el, luna cu diacritice, cuvântul corectat. */
  label: string;
  /** Ce cuvinte din cerere ocupă: scoase când se scoate eticheta. */
  at: number[];
  /** „fără Luca”. */
  not?: boolean;
  /** Nicio poză din galerie nu are asta. */
  missing?: boolean;
  /** Un cuvânt pe care nu-l știm deloc (nici etichetă, nici nume): nu blochează restul cererii. */
  unknown?: boolean;
  /** Rudă („bunica”) fără niciun om cu numele ăsta: omul trebuie întâi arătat. */
  kin?: boolean;
  test: (d: Doc) => number;
}
export interface Understood {
  query: string;
  words: string[];
  parts: Part[];
  best: boolean;
  newest: boolean;
  limit?: number;
  /** Doar ce se vede în poză, pentru căutarea vizuală („tort”, fără „Mia” și „2025”). */
  subject: string;
}
export interface Found {
  u: Understood;
  /** Se potrivesc cu tot ce s-a cerut. */
  exact: PhotoView[];
  /** Doar prin apropiere („stâncă” la „munte”) sau după cum arată. */
  maybe: PhotoView[];
  /** Documente și potriviri doar în textul de pe poză: la cerere. */
  docs: PhotoView[];
  /** Câte din `maybe` au venit din căutarea vizuală. */
  visual: number;
}

interface Doc {
  p: PhotoView; t: number; y: number; m: number; d: number; wd: number; h: number;
  tags: string; desc: string; text: string; colors: string[]; names: string[]; pets: string[]; place: string[];
}
const CLEAR = 3, SAID = 2.5, LOOSELY = 1, WRITTEN = 0.5;

const flat = (s: string): string => ` ${fold(s).replace(/[^a-z0-9]+/g, ' ').trim()} `;
const docs = new WeakMap<PhotoView, Doc>();
const tagText = new Map<string, string>();
/** Toate cuvintele care se văd în galerie; crește odată cu pozele citite. */
const vocab = new Set<string>();
const labels = new Map<string, string>();
const learn = (s: string) => { for (const w of s.split(' ')) if (w.length > 2 && !STOP.has(w)) vocab.add(w); };

function tagWords(tag: string): string {
  let s = tagText.get(tag);
  if (s === undefined) {
    const ro = translateSceneTag(tag, 'ro');
    s = `${flat(tag)}|${flat(ro)}`;
    tagText.set(tag, s);
    learn(s.replace('|', ' '));
    for (const w of ro.split(/[\s/]+/)) labels.set(fold(w), w);
  }
  return s;
}

let placeIndex: PlaceIndex | null = null;
const placeCache = new Map<string, string[]>();
/** Localitatea și țara pozei, din coordonatele scrise de cameră (lista e în aplicație). */
export function placeOf(p: PhotoView): string[] {
  const idx = getLoadedPlaceIndex();
  if (idx !== placeIndex) { placeIndex = idx; placeCache.clear(); }
  if (p.iptcCity) return [p.iptcCity, ...(p.iptcCountry ? [p.iptcCountry] : [])];
  const { gpsLatitude: la, gpsLongitude: lo } = p;
  if (!idx || la === undefined || lo === undefined || (la === 0 && lo === 0)) return [];
  const key = `${la.toFixed(2)},${lo.toFixed(2)}`;
  let hit = placeCache.get(key);
  if (!hit) {
    const near = findNearestPlace(idx, la, lo);
    hit = near ? [near.name, near.country] : [];
    placeCache.set(key, hit);
  }
  return hit;
}

function docOf(p: PhotoView): Doc {
  let d = docs.get(p);
  if (!d) {
    const t = photoTime(p);
    // Ora și ziua din locul pozei, nu din fusul telefonului de acum.
    const w = p.capturedAt !== undefined && p.capturedOffsetMin !== undefined ? new Date(t + p.capturedOffsetMin * 60_000) : null;
    const l = new Date(t);
    const desc = flat(`${p.aiDescription ?? ''} ${p.aiDescriptionTr ?? ''} ${p.iptcCaption ?? ''} ${(p.iptcKeywords ?? []).join(' ')}`);
    learn(desc);
    d = {
      p, t, y: w ? w.getUTCFullYear() : l.getFullYear(), m: w ? w.getUTCMonth() : l.getMonth(), d: w ? w.getUTCDate() : l.getDate(),
      wd: w ? w.getUTCDay() : l.getDay(), h: p.capturedAt === undefined ? -1 : w ? w.getUTCHours() : l.getHours(),
      tags: `${(p.sceneTags ?? []).map(tagWords).join('|')}${p.aside === 'document' ? '| document | bon | act ' : p.aside === 'screenshot' ? '| screenshot | captura ' : ''}${p.faceCount > 0 ? '| person | persoana ' : ''}`,
      desc, text: flat(`${p.fileName ?? ''} ${(p.ocrText ?? '').slice(0, 400)}`),
      colors: (p.dominantColors ?? []).flatMap(colorWords), names: (p.personNames ?? []).map(fold), pets: (p.petNames ?? []).map(fold), place: []
    };
    docs.set(p, d);
  }
  d.place = placeOf(p);
  return d;
}

interface Lexicon { docs: Doc[]; names: Map<string, string>; places: Map<string, string>; index: PlaceIndex | null }
const lexicons = new WeakMap<readonly PhotoView[], Lexicon>();
function lexiconOf(photos: readonly PhotoView[], locale: string): Lexicon {
  const idx = getLoadedPlaceIndex();
  let x = lexicons.get(photos);
  if (!x || x.index !== idx) {
    x = { docs: photos.map(docOf), names: new Map(), places: new Map(), index: idx };
    for (const p of photos) for (const n of [...(p.personNames ?? []), ...(p.petNames ?? [])]) x.names.set(fold(n), n);
    for (const d of x.docs) if (d.place.length) {
      const [city, country] = d.place;
      if (city) x.places.set(fold(city), city);
      if (country) for (const l of new Set([locale, 'ro', 'en'])) {
        const name = country.length === 2 ? countryName(country, l) : country;
        if (!x.places.has(fold(name))) x.places.set(fold(name), name);
      }
    }
    lexicons.set(photos, x);
  }
  return x;
}
/** Pregătește textele pozelor pe bucăți, înainte de prima literă: tastarea nu mai plătește pentru tot. */
export async function warmSearch(photos: readonly PhotoView[], alive: () => boolean = () => true): Promise<void> {
  for (let i = 0; i < photos.length && alive(); i += 400) {
    for (const p of photos.slice(i, i + 400)) docOf(p);
    await new Promise<void>(r => setTimeout(r, 0));
  }
}

const SEASONS: Record<string, [string, string, number[]]> = {
  vara: ['vara', 'summer', [5, 6, 7]], toamna: ['toamna', 'autumn', [8, 9, 10]], iarna: ['iarna', 'winter', [11, 0, 1]], primavara: ['primăvara', 'spring', [2, 3, 4]]
};
const SEASON_OF: Record<string, string> = { vara: 'vara', veri: 'vara', verii: 'vara', summer: 'vara', toamna: 'toamna', toamnei: 'toamna', autumn: 'toamna', fall: 'toamna', iarna: 'iarna', ierni: 'iarna', iernii: 'iarna', winter: 'iarna', primavara: 'primavara', primaverii: 'primavara', spring: 'primavara' };
const DAYS_OF: Record<string, number[]> = { luni: [1], monday: [1], marti: [2], tuesday: [2], miercuri: [3], wednesday: [3], joi: [4], thursday: [4], vineri: [5], friday: [5], sambata: [6], sambete: [6], saturday: [6], duminica: [0], duminici: [0], sunday: [0], weekend: [0, 6], weekenduri: [0, 6], weekendul: [0, 6], weekends: [0, 6] };
const PARTS_OF_DAY: Record<string, [number, number]> = { dimineata: [5, 11], morning: [5, 11], seara: [17, 23], evening: [17, 23], pranz: [11, 15], amiaza: [11, 15], noon: [11, 15] };
const SHORT_MONTHS: Record<string, number> = { ian: 0, jan: 0, feb: 1, apr: 3, iun: 5, jun: 5, iul: 6, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, noi: 10, nov: 10, dec: 11 };
const monthOf = (w: string): number => { const i = MONTHS_RO.indexOf(w); if (i >= 0) return i; const j = MONTHS_EN.indexOf(w); return j >= 0 ? j : SHORT_MONTHS[w] ?? -1; };
const MONTH_LABELS = (locale: string): readonly string[] => (baseLocale(locale) === 'en' ? MONTHS_EN.map(m => m[0].toUpperCase() + m.slice(1)) : MONTHS_RO);

/** Cuvintele cererii, nu ale pozei: „arată-mi”, „unde e”, „ce am făcut pe”. */
const ASKING = new Set(('arata mi imi vreau sa vad vezi gaseste cauta da poze poza pozele fotografii fotografiile fotografie unde e este sunt eram toate ce am fost facut facem ' +
  'tu te rog mie noi cand cat ziua zi anul an luna lunii lui ei lor cel cea cei cele al ale sau pe la in cu de din si un o pentru langa impreuna doar numai mai ' +
  'show me find search photos photo pictures picture pics of with the from in on at my all and where is are was were what did we do please day year month a an i together only to for by').split(' '));
const BEST = /^(frumoas|reusit|superb)|^(bune|buna|bun|best|top|beautiful|nicest|prettiest|great)$/;
const WITHOUT = new Set(['fara', 'without']);
/** Cuvinte de umplutură care, la capătul cererii, n-au voie să rămână singure după ce scoți o etichetă. */
const filler = (w: string) => ASKING.has(w) || STOP.has(w) || WITHOUT.has(w);

/** Duminica Paștelui: ortodox și catolic (în România se țin amândouă). */
function easters(y: number): number[] {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  const d = (19 * a + 15) % 30, e = (2 * (y % 4) + 4 * (y % 7) - d + 34) % 7, k = d + e + 114;
  return [new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1).getTime(), new Date(y, Math.floor(k / 31) - 1, (k % 31) + 14).getTime()];
}
const easterCache = new Map<number, number[]>();
const nearEaster = (d: Doc): boolean => {
  let e = easterCache.get(d.y);
  if (!e) { e = easters(d.y); easterCache.set(d.y, e); }
  const day = new Date(d.y, d.m, d.d).getTime();
  return e.some(x => Math.abs(Math.round((day - x) / 86_400_000) - .5) <= 1.5);
};

const hasWord = (text: string, w: string) => text.includes(` ${w} `);

export interface SearchContext { now?: number; locale?: string; birthdays?: Record<string, Birthday> }

/** Desface cererea. Corectează greșelile doar la cuvintele pe care nu le știe nicicum. */
export function understand(query: string, photos: readonly PhotoView[], ctx: SearchContext = {}): Understood {
  const now = ctx.now ?? Date.now(), locale = ctx.locale ?? 'ro';
  const lex = lexiconOf(photos, locale);
  const raw = query.trim().split(/\s+/).filter(Boolean).map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/['’]s$/i, '')).flatMap(w => (/^\d+[./]\d/.test(w) ? [w] : w.split(/[^\p{L}\p{N}]+/u))).filter(Boolean);
  const w = raw.map(fold);
  const parts: Part[] = [];
  const used = new Set<number>();
  let best = false, newest = false, limit: number | undefined;
  const typing = !/\s$/.test(query);
  let negate = -1;
  const put = (kind: PartKind, label: string, at: number[], test: (d: Doc) => number, extra: Partial<Part> = {}) => {
    parts.push({ kind, label, at: negate >= 0 ? [negate, ...at] : at, test: negate >= 0 ? d => (test(d) >= LOOSELY ? 0 : CLEAR) : test, ...(negate >= 0 ? { not: true } : {}), ...extra });
    at.forEach(i => used.add(i));
    negate = -1;
  };
  const span = (i: number, n: number) => Array.from({ length: n }, (_, k) => i + k);
  const said = (i: number, n: number) => raw.slice(i, i + n).join(' ');
  const months = MONTH_LABELS(locale);
  const month = (m: number, at: number[]) => put('when', months[m], at, d => (d.m === m ? CLEAR : 0));

  const tryWhen = (i: number): number => {
    const dotted = /^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?$/.exec(raw[i]);
    if (dotted && Number(dotted[2]) >= 1 && Number(dotted[2]) <= 12 && Number(dotted[1]) <= 31) {
      const [dd, mm] = [Number(dotted[1]), Number(dotted[2]) - 1], yy = dotted[3] ? Number(dotted[3].length === 2 ? `20${dotted[3]}` : dotted[3]) : null;
      put('when', `${dd} ${months[mm]}${yy ? ` ${yy}` : ''}`, [i], d => (d.d === dd && d.m === mm && (yy === null || d.y === yy) ? CLEAR : 0));
      return 1;
    }
    const num = (s?: string) => { const m = /^(\d{1,2})(st|nd|rd|th)?$/.exec(s ?? ''); const n = m ? Number(m[1]) : 0; return n >= 1 && n <= 31 ? n : 0; };
    const dm = num(w[i]) && monthOf(w[i + 1] ?? '') >= 0 ? [num(w[i]), monthOf(w[i + 1])] : monthOf(w[i]) >= 0 && num(w[i + 1]) ? [num(w[i + 1]), monthOf(w[i])] : null;
    if (dm) { put('when', baseLocale(locale) === 'en' ? `${months[dm[1]]} ${dm[0]}` : `${dm[0]} ${months[dm[1]]}`, [i, i + 1], d => (d.d === dm[0] && d.m === dm[1] ? CLEAR : 0)); return 2; }
    if (/^(19|20)\d\d$/.test(w[i])) { const y = Number(w[i]); put('when', w[i], [i], d => (d.y === y ? CLEAR : 0)); return 1; }
    for (let n = Math.min(4, w.length - i); n >= 1; n--) {
      const q = parseQuery(w.slice(i, i + n).join(' '), now);
      if (q.rest) continue;
      if (q.limit || q.newest) { limit = q.limit ?? limit; newest = newest || !!q.newest; span(i, n).forEach(k => used.add(k)); return n; }
      if (q.from !== undefined) { const { from, to } = q; put('when', said(i, n), span(i, n), d => (d.t >= from && d.t < to! ? CLEAR : 0)); return n; }
      if (q.status || q.quality) { const only: ParsedQuery = { ...q, rest: '' }; put('filter', said(i, n), span(i, n), d => (applyFilters([d.p], only).length ? CLEAR : 0)); return n; }
    }
    const m = monthOf(w[i]);
    // „Cele mai frumoase”, „unde mai apare”: aici „mai” nu e luna.
    const more = /^(mai|may)$/.test(w[i]) && (/^(cel|cea|cei|cele)$/.test(w[i - 1] ?? '') || (i < w.length - 1 && !/^\d+$/.test(w[i + 1])));
    if (m >= 0 && !more) { month(m, [i]); return 1; }
    const s = SEASONS[SEASON_OF[w[i]] ?? ''];
    if (s) { put('when', baseLocale(locale) === 'en' ? s[1] : s[0], [i], d => (s[2].includes(d.m) ? CLEAR : 0)); return 1; }
    const wd = DAYS_OF[w[i]];
    if (wd && !(w[i] === 'luni' && (num(w[i - 1]) || /^(doua|trei|patru|cinci|sase|cateva)$/.test(w[i - 1] ?? '')))) { put('when', said(i, 1), [i], d => (wd.includes(d.wd) ? CLEAR : 0)); return 1; }
    const pd = PARTS_OF_DAY[w[i]];
    if (pd) { put('when', said(i, 1), [i], d => (d.h >= pd[0] && d.h < pd[1] ? CLEAR : 0)); return 1; }
    if (/^(revelion|revelionul|revelionului)$/.test(w[i])) { put('when', 'Revelion', [i], d => ((d.m === 11 && d.d === 31) || (d.m === 0 && d.d === 1) ? CLEAR : 0)); return 1; }
    if (/^(craciun|craciunul|craciunului|christmas|xmas)$/.test(w[i])) { put('when', baseLocale(locale) === 'en' ? 'Christmas' : 'Crăciun', [i], d => (d.m === 11 && d.d >= 24 && d.d <= 26 ? CLEAR : /\| ?christmas| christmas /.test(d.tags) || hasWord(d.desc, 'christmas') ? SAID : 0)); return 1; }
    if (/^(paste|pasti|pastele|pastelui|easter)$/.test(w[i])) { put('when', baseLocale(locale) === 'en' ? 'Easter' : 'Paște', [i], d => (nearEaster(d) || hasWord(d.tags, 'easter') ? CLEAR : 0)); return 1; }
    return 0;
  };

  const people = [...lex.names.keys()];
  /** „Mariei”, „Miei” → „Maria”, „Mia”. */
  const bases = (x: string) => [x, ...(x.endsWith('iei') ? [`${x.slice(0, -3)}ia`] : []), ...(x.endsWith('ei') ? [`${x.slice(0, -2)}a`] : []), ...(x.length > 4 && x.endsWith('ului') ? [x.slice(0, -4), `${x.slice(0, -4)}u`] : [])];
  const person = (keys: string[], at: number[]) => {
    const set = new Set(keys);
    put('person', [...new Set(keys.map(k => lex.names.get(k)!))].join(' / '), at, d => (d.names.some(n => set.has(n)) || d.pets.some(n => set.has(n)) ? CLEAR : 0));
  };
  const tryPerson = (i: number): number => {
    for (let n = Math.min(3, w.length - i); n >= 1; n--) for (const b of bases(w.slice(i, i + n).join(' '))) if (lex.names.has(b)) { person([b], span(i, n)); return n; }
    const first = people.filter(k => k.includes(' ') && bases(w[i]).includes(k.split(' ')[0]));
    if (first.length && w[i].length > 2) { person(first, [i]); return 1; }
    const kin = bases(w[i]).map(kinOf).find(Boolean);
    if (kin) {
      const same = people.filter(k => k.split(' ').some(x => kin.includes(x)));
      if (same.length) person(same, [i]); else put('person', said(i, 1), [i], () => 0, { kin: true });
      return 1;
    }
    return 0;
  };
  const tryPlace = (i: number): number => {
    for (let n = Math.min(4, w.length - i); n >= 1; n--) {
      const x = w.slice(i, i + n).join(' ');
      const key = [x, x.replace(/(ului|ul)$/, ''), x.replace(/ei$/, 'a'), x.replace(/iei$/, 'ia')].find(k => k.length > 2 && lex.places.has(k));
      if (!key) continue;
      const label = lex.places.get(key)!;
      put('place', label, span(i, n), d => (d.place.some(c => fold(c) === key || (c.length === 2 && [locale, 'ro', 'en'].some(l => fold(countryName(c, l)) === key))) ? CLEAR : 0));
      return n;
    }
    return 0;
  };
  const words = [...vocab];
  const thing = (label: string, at: number[], clear: readonly string[], loose: readonly string[], extra: Partial<Part> = {}, written = fold(label)) =>
    put('thing', label, at, d => {
      if (clear.some(c => hasWord(d.tags, c))) return CLEAR;
      if (clear.some(c => hasWord(d.desc, c))) return SAID;
      if (loose.some(c => hasWord(d.tags, c))) return LOOSELY;
      return written.length > 2 && d.text.includes(` ${written}`) ? WRITTEN : 0;
    }, extra);
  const tryPhrase = (i: number): number => {
    for (let n = Math.min(4, w.length - i); n >= 2; n--) {
      const key = w.slice(i, i + n).join(' ');
      const own = lex.docs.length > 0 && !filler(w[i]) && !filler(w[i + n - 1]) && [...tagText.values()].some(s => hasWord(s, key));
      const tags = PHRASES[key] ?? (own ? [key] : null);
      if (tags && (own || tags.some(x => x.split(' ').every(y => vocab.has(y))))) { thing(said(i, n), span(i, n), [key, ...tags], []); return n; }
    }
    return 0;
  };
  const tryColor = (i: number): number => {
    if (!COLOR_TERMS.has(w[i])) return 0;
    const same = new Set(['#d02020', '#101010', '#fafafa', '#808080', '#5a3a1a', '#f08020', '#f0d820', '#30a040', '#2060d0', '#8030c0', '#f070b0'].map(colorWords).find(c => c.includes(w[i])) ?? [w[i]]);
    put('color', said(i, 1), [i], d => (d.colors.some(c => same.has(c)) ? CLEAR : 0));
    return 1;
  };
  const tryThing = (i: number, x: string, fixed: boolean): number => {
    const label = fixed ? labels.get(x) ?? x : said(i, 1);
    const c = conceptOf(x);
    const mine = words.filter(v => sameWord(v, x));
    if (c) { thing(label, [i], [...new Set([...mine, c.key, ...c.clear])], c.loose); return 1; }
    if (mine.length) { thing(label, [i], mine, []); return 1; }
    return 0;
  };

  let i = 0;
  while (i < w.length) {
    if (used.has(i)) { i++; continue; }
    if (WITHOUT.has(w[i])) { negate = i; i++; continue; }
    if (BEST.test(w[i])) { best = true; i++; continue; }
    // „Ziua lui Mia”: ziua ei de naștere, dacă o știm; altfel ce se vede de obicei atunci (tort, lumânări).
    if (/^(ziua|birthday|aniversarea|aniversare)$/.test(w[i]) && !/^(de|asta|aceea)$/.test(w[i + 1] ?? '')) {
      const who = Object.entries(ctx.birthdays ?? {}).find(([n]) => w.some(x => bases(x).includes(fold(n))));
      if (who) {
        const day = new Date(2024, who[1].month - 1, who[1].day).getTime();
        put('when', `${who[1].day} ${months[who[1].month - 1]}`, [i], d => (Math.abs(new Date(2024, d.m, d.d).getTime() - day) <= 86_400_000 * 1.1 ? CLEAR : 0));
        i++; continue;
      }
      if (w[i] === 'ziua' && w.some((x, k) => k !== i && bases(x).some(b => lex.names.has(b) || kinOf(b)))) { thing(said(i, 1), [i], PHRASES['zi de nastere'].filter(t => t !== 'cake'), ['cake']); i++; continue; }
    }
    const n = tryPerson(i) || tryPhrase(i) || tryWhen(i) || tryPlace(i) || tryColor(i);
    if (n) { i += n; continue; }
    if (filler(w[i]) || (w[i].length < 2 && !/\d/.test(w[i]))) { i++; continue; }
    if (tryThing(i, w[i], false)) { i++; continue; }
    const last = typing && i === w.length - 1;
    // Cuvântul încă în scris: „mun” e deja muntele, „noi” e deja noiembrie.
    const start = (pool: Iterable<string>) => [...pool].filter(v => v.startsWith(w[i]));
    if (w[i].length >= 2) {
      const who = last ? start(people) : [];
      if (who.length) { person(who, [i]); i++; continue; }
      if (last || w[i].length >= 4) {
        const mo = w[i].length >= 3 ? [...MONTHS_RO, ...MONTHS_EN].findIndex(x => x.startsWith(w[i])) % 12 : -1;
        if (mo >= 0) { month(mo, [i]); i++; continue; }
        const where = w[i].length >= 3 ? start(lex.places.keys())[0] : undefined;
        if (where) { const keep = w[i]; w[i] = where; const ok = where.includes(' ') ? 0 : tryPlace(i); w[i] = keep; if (ok) { i++; continue; } }
        const ideas = w[i].length >= 3 ? start(conceptKeys()).map(k => conceptOf(k)!).filter(x => x.clear.some(t => t.split(' ').every(y => vocab.has(y)))).slice(0, 4) : [];
        const seen = start(words).slice(0, 40);
        if (ideas.length || (seen.length && w[i].length >= 3)) { thing(said(i, 1), [i], [...new Set([...seen, ...ideas.flatMap(x => [x.key, ...x.clear])])], ideas.flatMap(x => x.loose)); i++; continue; }
      }
    }
    // Necunoscut: scris greșit? Întâi oamenii, apoi lunile și locurile, apoi ce se vede în galerie.
    const near = people.find(k => k.length >= 3 && w[i].length >= 3 && Math.abs(k.length - w[i].length) <= 1 && parseable(k, w[i]))
      ?? nearest(w[i], [...MONTHS_RO, ...MONTHS_EN, ...Object.keys(SEASON_OF), 'craciun', 'christmas', 'revelion', 'saptamana']) ?? nearest(w[i], lex.places.keys()) ?? nearest(w[i], conceptKeys()) ?? nearest(w[i], words);
    if (near) {
      const keep = w[i]; w[i] = near;
      const ok = tryPerson(i) || tryWhen(i) || tryPlace(i) || tryThing(i, near, true);
      if (!ok) w[i] = keep;
      if (ok) { i += ok; continue; }
    }
    if (w[i].length >= 3) thing(said(i, 1), [i], [w[i]], [], { unknown: true });
    i++;
  }
  // Ce părți n-au nicio poză, oricare ar fi restul cererii.
  for (const p of parts) if (!p.not && !lex.docs.some(d => p.test(d) > 0)) p.missing = true;
  const things = parts.filter(p => (p.kind === 'thing' || p.kind === 'color') && !p.not).flatMap(p => p.at);
  return { query, words: raw, parts, best, newest, ...(limit ? { limit } : {}), subject: [...new Set(things)].sort((a, b) => a - b).map(k => raw[k]).join(' ') };
}

/** Un nume cu o singură literă greșită („Ady” / „Ada”). */
function parseable(name: string, typed: string): boolean {
  if (name.length === typed.length) {
    const bad = [...name].filter((c, i) => c !== typed[i]).length;
    return bad <= 1 || (bad === 2 && name.length > 3 && [...name].sort().join('') === [...typed].sort().join(''));
  }
  const [a, b] = name.length < typed.length ? [name, typed] : [typed, name];
  return a.length >= 3 && [...b].some((_, i) => b.slice(0, i) + b.slice(i + 1) === a);
}

/** Cererea fără una dintre părți: scoasă din text, ca omul să vadă exact ce a rămas. */
export function without(u: Understood, part: Part): string {
  const kept = u.words.map((x, i) => (part.at.includes(i) ? null : x));
  const out = kept.filter((x): x is string => x !== null);
  while (out.length && filler(fold(out[out.length - 1]))) out.pop();
  while (out.length && filler(fold(out[0])) && !WITHOUT.has(fold(out[0]))) out.shift();
  return out.join(' ');
}

/** Mișcată, cu ochii închiși sau scoasă de om: nu stă în față. */
export const spoiled = (p: PhotoView): boolean => (p.sharpness < BLURRY_SHARPNESS && !p.subjectInFocus) || (p.faceCount > 0 && p.allEyesOpen === false) || p.status === 'rejected';

/** Felicitare, meme, reclamă sau altă imagine primită: nu e o poză făcută de om. */
export function sentImage(p: PhotoView): boolean {
  if (p.aside || !ownPhoto(p)) return true;
  return !p.cameraMake && !p.faceCount && (p.sceneTags ?? []).some(t => /^(font|text|logo|poster|banner|illustration|cartoon|graphics?|greeting card|calligraphy|graphic design)$/i.test(t));
}
/** Cine e în poză: oamenii numiți, apoi alți oameni, apoi locuri și lucruri, la urmă imaginile primite. */
export const peopleFirst = (p: PhotoView): number => (sentImage(p) ? 3 : (p.personNames ?? []).length ? 0 : p.faceCount > 0 || (p.contentNotes ?? []).includes('peopleFar') ? 1 : 2);

/**
 * Ordinea: întâi potrivirea, apoi frumusețea. O poză mișcată, cu ochii închiși sau scoasă nu stă
 * înaintea uneia bune, iar dintr-o serie se vede întâi un singur cadru.
 */
export function rank(list: readonly { p: PhotoView; s: number }[], asked: { spoiled?: boolean; newest?: boolean; /** Doar o zi sau un loc: oamenii înaintea străzilor goale. */ people?: boolean } = {}): PhotoView[] {
  if (asked.newest) return [...list].sort((a, b) => photoTime(b.p) - photoTime(a.p)).map(x => x.p);
  const beauty = (p: PhotoView) => beautyScore(p) + (p.status === 'selected' ? 1 : 0);
  const key = list.map(x => ({ ...x, bad: !asked.spoiled && spoiled(x.p) ? 1 : 0, b: beauty(x.p), again: 0, w: asked.people ? peopleFirst(x.p) : sentImage(x.p) ? 1 : 0 }));
  const order = (a: typeof key[number], b: typeof key[number]) => a.bad - b.bad || a.w - b.w || b.s - a.s || a.again - b.again || b.b - a.b || photoTime(b.p) - photoTime(a.p);
  key.sort(order);
  const seen = new Set<string>();
  for (const x of key) { if (!x.p.groupId) continue; if (seen.has(x.p.groupId)) x.again = 1; else seen.add(x.p.groupId); }
  return key.sort(order).map(x => x.p);
}

const asksDocs = (u: Understood) => u.words.some(x => /^(bon|bonul|bonuri|bonurile|factur|chitant|act$|acte|buletin|pasaport|document|captur|screenshot|receipt|invoice)/.test(fold(x)));
const asksSpoiled = (u: Understood) => u.parts.some(p => p.kind === 'filter' && /neclar|miscat|blur|focus|ochi|eyes|clipi|blink|azi|respins|reject|aruncat/.test(fold(p.label)));

/**
 * „tort” scris doar în dreptul cadrului mișcat: cel păstrat din aceeași serie arată același tort, deci
 * vine și el, iar ordinea îl pune în față. Restul cererii (cine, când, unde) trebuie să i se potrivească.
 */
function withBetterTwin(exact: { p: PhotoView; s: number }[], maybe: { p: PhotoView; s: number }[], parts: readonly Part[], docs: readonly Doc[]): void {
  const things = parts.filter(p => p.kind === 'thing' && !p.not);
  if (!things.length) return;
  const rest = parts.filter(p => !things.includes(p));
  const best = new Map<string, number>(), kept = new Set<string>();
  for (const { p, s } of exact) {
    if (!p.groupId) continue;
    best.set(p.groupId, Math.max(best.get(p.groupId) ?? 0, s));
    if (p.status === 'selected' && !spoiled(p)) kept.add(p.groupId);
  }
  if (best.size === kept.size) return;
  for (const d of docs) {
    const g = d.p.groupId;
    if (!g || kept.has(g) || !best.has(g) || d.p.aside || d.p.status !== 'selected' || spoiled(d.p) || !rest.every(x => x.test(d) > 0)) continue;
    exact.push({ p: d.p, s: best.get(g)! });
    const i = maybe.findIndex(m => m.p.id === d.p.id);
    if (i >= 0) maybe.splice(i, 1);
  }
}

export function find(query: string | Understood, photos: readonly PhotoView[], ctx: SearchContext = {}): Found {
  const u = typeof query === 'string' ? understand(query, photos, ctx) : query;
  const lex = lexiconOf(photos, ctx.locale ?? 'ro');
  const live = u.parts.filter(p => !(p.missing && p.unknown));
  const none = u.parts.length > 0 && !live.length;
  const wantDocs = asksDocs(u);
  const exact: { p: PhotoView; s: number }[] = [], maybe: typeof exact = [], papers: typeof exact = [];
  if (!none) for (const d of lex.docs) {
    let s = 0, low = CLEAR;
    for (const part of live) { const v = part.test(d); if (v <= 0) { s = -1; break; } s += v; low = Math.min(low, v); }
    if (s < 0) continue;
    if ((d.p.aside && !wantDocs) || low === WRITTEN) papers.push({ p: d.p, s });
    else if (low <= LOOSELY) maybe.push({ p: d.p, s });
    else if (!live.length && u.best && d.p.status !== 'selected') continue;
    else exact.push({ p: d.p, s });
  }
  const how = { spoiled: asksSpoiled(u), newest: u.newest, people: !u.parts.some(p => (p.kind === 'thing' || p.kind === 'color') && !p.not) };
  if (!how.spoiled) withBetterTwin(exact, maybe, live, lex.docs);
  let a = rank(exact, how), b = rank(maybe, how), c = rank(papers, how);
  // Doar numele unui magazin sau al unui fișier: textul e tot ce avem, deci el e răspunsul.
  if (!a.length && !b.length) { a = c; c = []; }
  // Nimic exact: ce e aproape nu mai stă sub un titlu gol.
  else if (!a.length) { a = b; b = []; }
  if (u.limit) { a = a.slice(0, u.limit); b = []; }
  return { u, exact: a, maybe: b, docs: c, visual: 0 };
}

/** Se adaugă ce a găsit căutarea vizuală (CLIP), doar unde restul cererii (cine, când, unde) se potrivește. */
export function addVisual(f: Found, ids: readonly string[], photos: readonly PhotoView[]): Found {
  const things = f.u.parts.filter(p => p.kind === 'thing' && !p.not);
  if (!ids.length || !things.length || f.u.limit) return f;
  const have = new Set([...f.exact, ...f.maybe].map(p => p.id));
  const byId = new Map(photos.map(p => [p.id, p]));
  const rest = f.u.parts.filter(p => !things.includes(p) && !(p.missing && p.unknown));
  const seen = ids.map(id => byId.get(id)).filter((p): p is PhotoView => !!p && !p.aside && !have.has(p.id)).filter(p => { const d = docOf(p); return rest.every(x => x.test(d) > 0); });
  if (!seen.length) return f;
  // Ordinea lor vine de la potrivirea vizuală; doar cele stricate coboară.
  const good = [...seen.filter(p => !spoiled(p)), ...seen.filter(spoiled)];
  return f.exact.length ? { ...f, maybe: [...f.maybe, ...good], visual: good.length } : { ...f, exact: good, visual: good.length };
}

/** Merită și căutarea vizuală? Un lucru știut și găsit limpede nu mai are nevoie de ghicit. */
export function wantsVisual(f: Found): boolean {
  const things = f.u.parts.filter(p => p.kind === 'thing' && !p.not);
  if (!things.length || f.u.subject.length < 3) return false;
  if (/^(pisi|pisoi|motan|cat|kitten|cain|catel|dog|pupp)/.test(fold(f.u.subject))) return true;
  return things.length > 1 || things.some(p => p.unknown) || f.exact.length < 3;
}

export interface Hint { drop: Part; query: string; count: number; photos: PhotoView[] }
/** Când toate părțile la un loc nu dau nimic: ce s-ar găsi fără una dintre ele. Cifrele sunt numărate. */
export function hints(f: Found, photos: readonly PhotoView[], ctx: SearchContext = {}): Hint[] {
  if (f.u.parts.length < 2) return [];
  return f.u.parts.map(drop => {
    const query = without(f.u, drop);
    if (!query) return { drop, query, count: 0, photos: [] };
    const g = find(query, photos, ctx);
    return { drop, query, count: g.exact.length, photos: g.exact.slice(0, 3) };
  }).filter(h => h.count > 0 && h.query).sort((a, b) => Number(!!b.drop.missing) - Number(!!a.drop.missing) || a.count - b.count).slice(0, 3);
}

/** Are cererea ceva de căutat? O singură literă sau „poze cu” nu amestecă galeria. */
export const asksSomething = (u: Understood): boolean => u.parts.length > 0 || u.best || u.newest || !!u.limit;
