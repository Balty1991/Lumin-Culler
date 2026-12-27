/**
 * lumin/assistantIdeas.ts
 * Cele 3–4 întrebări cu care se deschide Asistentul, făcute din pozele omului: „Mia la zăpadă”,
 * „Ce am făcut pe 1 decembrie?”. Fiecare e pusă întâi căutării: apare doar dacă are răspuns, iar
 * coperta ei e chiar prima poză din răspuns. Se schimbă de la o zi la alta.
 */
import { yieldToUi } from '../core/yieldToUi';
import type { PhotoView } from '../state/store';
import { baseLocale, intlTag } from '../i18n';
import { answer } from './assistantBrain';
import { realPet } from '../core/evidence';
import { groupDays, photoTime } from './days';
import { withoutHidden } from './hiddenPeople';
import type { SearchContext } from './smartSearch';

export interface Idea { q: string; cover: PhotoView; count: number }

/** Unde sau cu ce, după eticheta văzută în poze: doar lucruri care merg după un nume. */
const SCENES: [RegExp, string, string][] = [
  [/^(snow)$/, 'la zăpadă', 'in the snow'], [/^(beach|sea)$/, 'la mare', 'at the beach'], [/^(mountain)$/, 'la munte', 'in the mountains'],
  [/^(cake)$/, 'și tortul', 'and the cake'], [/^(christmas tree)$/, 'lângă brad', 'by the Christmas tree'], [/^(pool|swimming pool)$/, 'la piscină', 'at the pool'],
  [/^(playground)$/, 'la locul de joacă', 'at the playground'], [/^(cat)$/, 'și pisica', 'and the cat'], [/^(dog)$/, 'și câinele', 'and the dog'],
  [/^(ice skating)$/, 'la patinoar', 'ice skating'], [/^(bicycle)$/, 'și bicicleta', 'and the bicycle'], [/^(gift)$/, 'și cadourile', 'and the gifts'], [/^(forest)$/, 'în pădure', 'in the forest']
];
/** Un ren de pluș pe pulover nu e câinele familiei (raportat cu filmare: „Test 1 și câinele”, fără niciun câine). */
const PET_SCENES = new Set(SCENES.flatMap(([re], i) => (re.test('dog') || re.test('cat') ? [i] : [])));
const TOY = /\b(toy|stuffed|plush|teddy|doll|sweater|costume)/i;
const DAY = 86_400_000;

export function assistantIdeas(all: readonly PhotoView[], locale: string, now = Date.now(), max = 4, ctx: SearchContext = {}): Idea[] {
  const steps = ideaSteps(all, locale, now, max, ctx);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}

/** Aceleași întrebări, cu pauze pentru ecran între pași: la 20.000 de poze, deschiderea stătea peste o secundă. */
export async function assistantIdeasLater(all: readonly PhotoView[], locale: string, now: number, max: number, ctx: SearchContext, alive: () => boolean): Promise<Idea[]> {
  const steps = ideaSteps(all, locale, now, max, ctx);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
    await yieldToUi();
    if (!alive()) return [];
  }
}

function* ideaSteps(all: readonly PhotoView[], locale: string, now: number, max: number, ctx: SearchContext): Generator<void, Idea[]> {
  const photos = withoutHidden(all).filter(p => !p.aside && p.status !== 'rejected');
  const en = baseLocale(locale) === 'en';
  const turn = Math.floor(now / DAY);
  /** Aceleași pentru toată ziua, altele mâine: din primele câteva, una pe rând. */
  const today = <T,>(list: readonly T[], from = 3): T[] => { const n = Math.min(from, list.length); return n ? [...list.slice(turn % n, n), ...list.slice(0, turn % n), ...list.slice(n)] : []; };
  const date = (t: number, year: boolean) => new Date(t).toLocaleDateString(intlTag(locale as never), { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });

  const names = new Map<string, number>(), pairs = new Map<string, number>(), scenes = new Map<string, number>(), alone = new Map<number, number>();
  yield;
  let n = 0;
  for (const p of photos) {
    if (++n % 3000 === 0) yield;
    const who = [...new Set(p.personNames ?? [])].sort();
    const seen = new Set<number>();
    for (const t of p.sceneTags ?? []) { const k = SCENES.findIndex(([re]) => re.test(t.toLowerCase())); if (k >= 0 && (!PET_SCENES.has(k) || realPet(p) && !TOY.test((p.sceneTags ?? []).join(' ')))) seen.add(k); }
    for (const n of who) { names.set(n, (names.get(n) ?? 0) + 1); for (const k of seen) scenes.set(`${n}\0${k}`, (scenes.get(`${n}\0${k}`) ?? 0) + 1); }
    for (const k of seen) alone.set(k, (alone.get(k) ?? 0) + 1);
    for (let i = 0; i < who.length; i++) for (let j = i + 1; j < who.length; j++) { const k = `${who[i]}\0${who[j]}`; pairs.set(k, (pairs.get(k) ?? 0) + 1); }
  }
  const top = <K,>(m: Map<K, number>, least = 2): K[] => [...m].filter(e => e[1] >= least).sort((a, b) => b[1] - a[1]).map(e => e[0]);
  const scene = (k: number) => SCENES[k][en ? 2 : 1];

  const withScene = today(top(scenes), 4).map(k => { const [n, s] = k.split('\0'); return `${n} ${scene(Number(s))}`; });
  yield;
  // Zilele pline, cu oameni: despre ele întreabă cineva „ce am făcut”.
  const days = today(groupDays(photos).filter(d => d.photos.length >= 3 && d.start < now - DAY)
    .map(d => ({ d, s: Math.min(12, d.photos.length) + 2 * Math.min(6, d.photos.filter(p => p.faceCount > 0).length) }))
    .sort((a, b) => b.s - a.s || b.d.start - a.d.start), 3).slice(0, 4) // se întreabă cel mult patru; scrisul datei costă la mii de zile
    .map(({ d }) => { const t = photoTime(d.photos[0]); const old = new Date(t).getFullYear() !== new Date(now).getFullYear(); return en ? `What did we do on ${date(t, old)}?` : `Ce am făcut pe ${date(t, old)}?`; });
  yield;
  const together = today(top(pairs), 3).map(k => { const [a, b] = k.split('\0').sort((x, y) => names.get(y)! - names.get(x)!); return en ? `${a} and ${b} together` : `${a} și ${b} împreună`; });
  const lastTime = today([0, 1, 2, 5].filter(k => (alone.get(k) ?? 0) >= 2), 3).map(k => (en ? `When were we last ${scene(k)}?` : `Când am fost ultima dată ${scene(k)}?`));
  const lead = top(names)[0];
  const bestOf = lead ? [en ? `The nicest photos of ${lead}` : `Cele mai frumoase poze cu ${lead}`] : [en ? 'The nicest photos' : 'Cele mai frumoase poze'];

  const out: Idea[] = [];
  const used = new Set<string>();
  const add = function* (list: readonly string[]): Generator<void, void> {
    for (const q of list.slice(0, 3)) {
      if (out.length >= max || out.some(x => x.q === q)) return;
      yield;
      const r = answer(q, photos, now, { ...ctx, locale });
      if ((r.kind !== 'results' && r.kind !== 'when') || r.photos.length < 2) continue;
      // O copertă nouă, cu oameni dacă sunt: patru întrebări cu aceeași poză nu invită pe nimeni.
      const cover = r.photos.find(p => !p.poster && !used.has(p.id) && p.faceCount > 0 && p.sharpness >= 45) ?? r.photos.find(p => !p.poster && !used.has(p.id));
      if (!cover) continue;
      used.add(cover.id);
      for (const p of photos) if (cover.groupId && p.groupId === cover.groupId) used.add(p.id);
      out.push({ q, cover, count: r.photos.length });
      return;
    }
  };
  for (const list of [withScene, days, together, lastTime, withScene.slice(1), bestOf, days.slice(1)]) yield* add(list);
  return out;
}
