import { db, type CorrectionRecord, type TagMemoryRecord } from '../core/db';
import { lockedFromAutoDecision } from '../core/aiDecision';
import { hasLife } from '../core/life';
import { chosenMoments, HABIT_MIN, keepHabit } from '../core/moments';
import { favoritePeople, MIN_PERSON_DECISIONS, readPersonTaste, type PersonTaste } from '../core/personTaste';
import { DEFECT_SHARPNESS } from '../core/qualityJudge';
import type { CullingStrictness } from '../core/scoreThresholds';
import { smileProven } from '../core/evidence';
import { yieldToUi } from '../core/yieldToUi';
import { GLOBAL_CONTEXT_KEY } from '../core/learning/ContextEngine';
import { readReasons, rulesFrom, rulesOff, type ReasonEntry, type ReasonRule } from '../core/learning/reasons';
import { MIN_DECISIONS } from '../core/learning/tagMemory';
import type { PhotoView } from '../state/store';
import { beautyScore, blurry } from './beauty';
import { coverable, ownPhoto } from './coverable';
import { hiddenPeople } from './hiddenPeople';

/**
 * lumin/portrait.ts
 * „Ce păstrezi” / „Ce lași” din „AI-ul tău”: tiparele pe care motorul chiar le-a învățat, fiecare cu alegerile pe
 * care se sprijină și cu pozele omului. Nu învață nimic: citește ce există deja (oamenii dragi, memoria de subiecte,
 * motivele, câte păstrezi dintr-un moment, ponderile) și numără în jurnalul alegerilor (`corrections`).
 *
 * Un tipar apare doar dacă trec amândouă: semnalul învățat e pornit ȘI alegerile omului îl arată limpede.
 * La „Ce lași” nu apare nicio poză cu cineva în ea: acolo stau doar cuvintele.
 */
export interface Pattern {
  id: string;
  kind: 'person' | 'subject' | 'look' | 'rule' | 'habit';
  /** Numele, eticheta, `smile` | `blurry` | `dark`, regula sau felul momentului. */
  key: string;
  /** În câte din `total` alegeri a mers în direcția asta; la obicei, câte păstrează din 10 și câte momente a ales. */
  same: number;
  total: number;
  photos: PhotoView[];
  /** Poze nehotărâte de același fel: din ele se corectează tiparul, sortând. */
  more: string[];
}
/** Ce lipsește ca să apară următorul tipar: `left` alegeri la pozele `ids`. */
export interface NextPattern { kind: 'person' | 'subject'; key: string; left: number; ids: string[] }
export interface Portrait { keep: Pattern[]; drop: Pattern[]; next: NextPattern | null }

/** O alegere a omului, din jurnal: ce a hotărât și ce se vedea atunci (0..1). */
export interface Choice { kept: boolean; smile?: number; sharp?: number; light?: number }
export interface PortraitInput {
  /** Pozele vizibile (useLxPhotos): fără cele private și fără arhivă. */
  photos: readonly PhotoView[];
  choices: ReadonlyMap<string, Choice>;
  tags?: TagMemoryRecord;
  weights?: Record<string, number>;
  people?: PersonTaste;
  reasons?: readonly ReasonEntry[];
  strictness: CullingStrictness;
  hidden?: ReadonlySet<string>;
}

/** Sub atâtea alegeri de același fel nu se spune nimic. */
export const MIN_CHOICES = 5;
/** Cât de des (netezit, ca 5 din 5 să nu fie „mereu”) ca să fie un tipar. */
const CLEAR_RATE = 0.7;
/** Și cât mai des decât la celelalte poze: cine păstrează tot nu „ține la zâmbete”. */
const APART = 0.15;
const LEAN = 1.5;
const MAX_KEEP = 5, MAX_DROP = 4, MAX_PEOPLE = 3, SHOWN = 3, MAX_MORE = 12;
const SMILING = 0.6, DARK = 0.28;

/**
 * Subiectele care spun ceva unui om, pe familii: „pizza” și „mâncare” sunt același tipar. Restul etichetelor
 * (piele, păr, în picioare) rămân ale motorului. `living` = nu ajunge niciodată la „Ce lași”.
 */
const FAMILIES: { living?: true; tags: string[] }[] = [
  { living: true, tags: ['child', 'baby', 'toddler'] },
  { living: true, tags: ['group photo', 'selfie'] },
  { living: true, tags: ['dog', 'cat', 'bird', 'horse', 'pet', 'puppy', 'kitten', 'rabbit'] },
  { tags: ['food', 'dish', 'meal', 'pizza', 'cake', 'dessert', 'coffee', 'drink'] },
  { tags: ['beach', 'sea', 'ocean', 'lake', 'river', 'waterfall'] },
  { tags: ['mountain', 'forest', 'landscape', 'snow'] },
  { tags: ['sunset', 'sunrise', 'sky'] },
  { tags: ['city', 'street', 'building'] },
  { tags: ['flower', 'garden'] },
  { tags: ['christmas tree'] },
  { tags: ['party', 'wedding', 'concert'] },
  { tags: ['car'] },
  { tags: ['toy', 'teddy bear'] },
  { tags: ['screenshot', 'meme'] },
  { tags: ['document', 'receipt'] }
];
const FAMILY_OF = new Map(FAMILIES.flatMap((f, i) => f.tags.map(t => [t, i] as const)));

const clear = (same: number, total: number, min = MIN_CHOICES) => total >= min && (same + 1) / (total + 2) >= CLEAR_RATE;
const rate = (same: number, total: number) => (same + 1) / (total + 2);

/**
 * La „Ce lași” se vede o poză doar dacă nu e nimeni în ea și nu e un ecran sau un act. Într-un cadru mișcat fața
 * poate să nu se găsească: nici cele din seria sau din minutele unei poze cu cineva nu se arată.
 */
const NEAR_MS = 5 * 60_000;
const slot = (p: PhotoView) => Math.floor((p.capturedAt ?? p.importedAt) / NEAR_MS);
function showableDrops(photos: readonly PhotoView[], dropped: readonly PhotoView[]): PhotoView[] {
  const alone = dropped.filter(p => !hasLife(p) && ownPhoto(p));
  if (!alone.length) return [];
  const slots = new Set(alone.flatMap(p => [slot(p) - 1, slot(p), slot(p) + 1])), groups = new Set(alone.flatMap(p => p.groupId || []));
  const liveSlots = new Set<number>(), liveGroups = new Set<string>();
  for (const p of photos) {
    const near = slots.has(slot(p)), mate = !!p.groupId && groups.has(p.groupId);
    if (!(near || mate) || !hasLife(p)) continue;
    if (near) liveSlots.add(slot(p));
    if (mate) liveGroups.add(p.groupId!);
  }
  return alone.filter(p => !(p.groupId && liveGroups.has(p.groupId)) && ![-1, 0, 1].some(d => liveSlots.has(slot(p) + d)));
}

/** Tot calculul dintr-o bucată (teste); ecranul îl face pe felii, vezi `readPortrait`. */
export function portraitFrom(o: PortraitInput): Portrait {
  const steps = portraitSteps(o);
  for (;;) { const r = steps.next(); if (r.done) return r.value; }
}

/** Atâtea poze pe felie: la fiecare `yield`, cine o cheamă poate lăsa ecranul să răspundă. */
const SLICE = 2000;
export function* portraitSteps(o: PortraitInput): Generator<undefined, Portrait> {
  const hidden = o.hidden ?? new Set<string>();
  const lower = new Map<string, number | undefined>();
  const familyOf = (tag: string) => { if (!lower.has(tag)) lower.set(tag, FAMILY_OF.get(tag.toLowerCase())); return lower.get(tag); };
  const familiesOf = (p: PhotoView) => new Set((p.sceneTags ?? []).map(familyOf).filter((x): x is number => x !== undefined));

  // O singură trecere prin galerie: ce a ales omul, alegerile pe nume și ce e încă nehotărât.
  const kept: PhotoView[] = [], dropped: PhotoView[] = [], open: PhotoView[] = [];
  const byName = new Map<string, { kept: number; dropped: number }>();
  let seen = 0;
  for (const p of o.photos) {
    if (++seen % SLICE === 0) yield;
    if (p.aside || p.facesPending) continue;
    const names = p.personNames ?? [];
    if (hidden.size && names.some(n => hidden.has(n))) continue;
    const c = o.choices.get(p.id);
    if (c) for (const n of names) {
      const row = byName.get(n) ?? { kept: 0, dropped: 0 };
      if (c.kept) row.kept++; else row.dropped++;
      byName.set(n, row);
    }
    if (p.aiDecided === false) { if (p.status === 'selected') kept.push(p); else if (p.status === 'rejected') dropped.push(p); }
    else open.push(p);
  }
  const newest = (a: PhotoView, b: PhotoView) => (b.capturedAt ?? b.importedAt) - (a.capturedAt ?? a.importedAt);
  kept.sort(newest);
  yield;
  const drops = showableDrops(o.photos, dropped).sort(newest);
  yield;
  // Întâi cele de care AI-ul nu e sigur: la ele alegerea omului învață cel mai mult.
  yield;
  const openFirst = [...open.filter(p => p.status === 'review'), ...open.filter(p => p.status !== 'review')];
  const openByName = new Map<string, string[]>(), openByFamily = new Map<number, string[]>();
  const put = <K,>(m: Map<K, string[]>, k: K, id: string) => { const l = m.get(k); if (!l) m.set(k, [id]); else if (l.length < MAX_MORE) l.push(id); };
  for (const p of openFirst) {
    if (++seen % SLICE === 0) yield;
    for (const n of p.personNames ?? []) put(openByName, n, p.id);
    for (const t of p.sceneTags ?? []) { const f = familyOf(t); if (f !== undefined) { const l = openByFamily.get(f); if (l?.[l.length - 1] !== p.id) put(openByFamily, f, p.id); } }
  }
  const openLike = (is: (p: PhotoView) => boolean) => { const out: string[] = []; for (const p of openFirst) { if (out.length >= MAX_MORE) break; if (is(p)) out.push(p.id); } return out; };

  const used = new Set<string>();
  /** Până la trei poze, câte una din fiecare serie, care n-au apărut deja la alt tipar. */
  const pick = (list: PhotoView[], ok: (p: PhotoView) => boolean, again = false): PhotoView[] => {
    const fit: PhotoView[] = [];
    for (const p of list) { if (fit.length >= 60) break; if ((again || !used.has(p.id)) && ok(p)) fit.push(p); }
    const fresh = fit.filter(p => !used.has(p.id));
    const from = fresh.length ? fresh : fit;
    const score = new Map(from.map(p => [p.id, beautyScore(p)]));
    const groups = new Set<string>(), out: PhotoView[] = [];
    for (const p of from.sort((a, b) => score.get(b.id)! - score.get(a.id)!)) {
      if (p.groupId && groups.has(p.groupId)) continue;
      if (p.groupId) groups.add(p.groupId);
      out.push(p);
      if (out.length === SHOWN) break;
    }
    for (const p of out) used.add(p.id);
    return out;
  };
  const keep: Pattern[] = [], drop: Pattern[] = [];
  const addKeep = (x: Omit<Pattern, 'id'>) => { if (x.photos.length) keep.push({ ...x, id: `${x.kind}:${x.key}` }); };
  const addDrop = (x: Omit<Pattern, 'id'>) => drop.push({ ...x, id: `${x.kind}:${x.key}` });

  // ── Oamenii la care ții: același semnal care le dă prioritate în momente ──
  const taste = o.people ?? {};
  const loved = favoritePeople(taste).flatMap(f => {
    const row = byName.get(f.name);
    if (!row) return [];
    // Pozele lăsate și apoi șterse nu mai sunt în galerie; numărătoarea pe om le ține minte.
    const total = row.kept + Math.max(row.dropped, taste[f.name].rejected);
    return total >= MIN_PERSON_DECISIONS && row.kept / total >= 0.6 ? [{ name: f.name, kept: row.kept, total }] : [];
  }).sort((a, b) => b.total - a.total).slice(0, MAX_PEOPLE);
  for (const f of loved) addKeep({ kind: 'person', key: f.name, same: f.kept, total: f.total, more: openByName.get(f.name) ?? [], photos: pick(kept, p => p.personNames.includes(f.name) && coverable(p), true) });

  yield;
  // ── Regulile din motivele spuse la „De ce?” ──
  const reasons = o.reasons ?? [], rules = rulesFrom(reasons);
  const said = (r: string) => reasons.filter(e => e.r === r && e.f.faceCount + e.f.people > 0);
  if (rules.includes('loved')) {
    const ids = new Set(said('person').map(e => e.id));
    addKeep({ kind: 'rule', key: 'loved', same: ids.size, total: ids.size, more: [], photos: pick(kept, p => ids.has(p.id) && ownPhoto(p), true) });
    // Regula se poate opri și când pozele ei nu mai sunt.
    if (!keep.some(x => x.kind === 'rule')) keep.push({ id: 'rule:loved', kind: 'rule', key: 'loved', same: ids.size, total: ids.size, more: [], photos: [] });
  }

  yield;
  // ── Subiectele: doar când memoria lor chiar intră în notă (MIN_DECISIONS pe fiecare parte) ──
  const m = o.tags;
  const families = new Map<number, { tag: string; kept: number; total: number }>();
  if (m && m.keptTotal >= MIN_DECISIONS && m.rejectedTotal >= MIN_DECISIONS) {
    for (const [tag, c] of Object.entries(m.tags)) {
      const f = familyOf(tag), total = c.kept + c.rejected;
      if (f !== undefined && total > (families.get(f)?.total ?? 0)) families.set(f, { tag, kept: c.kept, total });
    }
    for (const [f, s] of [...families].sort((a, b) => b[1].total - a[1].total)) {
      const lean = rate(s.kept, m.keptTotal) / rate(s.total - s.kept, m.rejectedTotal);
      const more = openByFamily.get(f) ?? [], same = (p: PhotoView) => familiesOf(p).has(f);
      if (clear(s.kept, s.total) && lean >= LEAN) addKeep({ kind: 'subject', key: s.tag, same: s.kept, total: s.total, more, photos: pick(kept, p => same(p) && coverable(p)) });
      else if (!FAMILIES[f].living && clear(s.total - s.kept, s.total) && lean <= 1 / LEAN) addDrop({ kind: 'subject', key: s.tag, same: s.total - s.kept, total: s.total, more, photos: pick(drops, same) });
    }
  }

  yield;
  // ── Cum arată: numărat în jurnalul alegerilor, și doar cât ponderea învățată merge în aceeași direcție ──
  const all = [...o.choices.values()], w = o.weights ?? {};
  const look = (feature: string, has: (c: Choice) => boolean | undefined, wantKept: boolean) => {
    if (!((w[feature] ?? 0) > 0)) return null;
    let same = 0, total = 0, otherSame = 0, other = 0;
    for (const c of all) {
      const h = has(c);
      if (h === undefined) continue;
      const s = c.kept === wantKept ? 1 : 0;
      if (h) { same += s; total++; } else { otherSame += s; other++; }
    }
    return clear(same, total) && other >= MIN_CHOICES && rate(same, total) - rate(otherSame, other) >= APART ? { same, total } : null;
  };
  const smile = look('bestSmile', c => (c.smile === undefined ? undefined : c.smile >= SMILING), true);
  if (smile) addKeep({ kind: 'look', key: 'smile', ...smile, more: openLike(p => smileProven(p) === 'clear'), photos: pick(kept, p => smileProven(p) === 'clear' && coverable(p)) });
  yield;
  const soft = look('sharpness', c => (c.sharp === undefined ? undefined : c.sharp < DEFECT_SHARPNESS / 100), false);
  if (soft) addDrop({ kind: 'look', key: 'blurry', ...soft, more: openLike(blurry), photos: pick(drops, blurry) });
  yield;
  const dark = look('exposureBalance', c => (c.light === undefined ? undefined : c.light < DARK), false);
  if (dark) addDrop({ kind: 'look', key: 'dark', ...dark, more: openLike(p => p.exposure < DARK * 100), photos: pick(drops, p => p.exposure < DARK * 100) });

  yield;
  // ── Câte păstrezi dintr-un moment ──
  const moments = momentsOf(o.photos);
  yield;
  const habit = keepHabit(moments, o.strictness), kind = habit.life !== undefined ? 'life' as const : 'other' as const, share = habit[kind];
  if (share !== undefined) {
    const list = chosenMoments(moments)[kind];
    const ids = new Set(list.slice(-HABIT_MIN).flatMap(x => x.kept.map(p => p.id)));
    addKeep({ kind: 'habit', key: kind, same: Math.max(1, Math.round(share * 10)), total: list.length, more: [], photos: pick(kept, p => ids.has(p.id) && coverable(p), true) });
  }
  if (rules.includes('strangers')) { const n = said('stranger').length; addDrop({ kind: 'rule', key: 'strangers', same: n, total: n, more: [], photos: [] }); }

  return {
    keep: keep.slice(0, MAX_KEEP).concat(keep.slice(MAX_KEEP).filter(x => x.kind === 'rule')),
    // Cele cu poze întâi: restul stau dedesubt, doar în cuvinte.
    drop: [...drop.filter(x => x.photos.length), ...drop.filter(x => !x.photos.length)].filter((x, i) => i < MAX_DROP || x.kind === 'rule'),
    next: keep.length + drop.length < 3 ? nextFrom() : null
  };

  /** Omul sau subiectul căruia îi lipsesc cele mai puține alegeri, dacă are din ce alege. */
  function nextFrom(): NextPattern | null {
    const out: NextPattern[] = [];
    for (const [name, ids] of openByName) {
      const row = byName.get(name), left = MIN_PERSON_DECISIONS - (row ? row.kept + Math.max(row.dropped, taste[name]?.rejected ?? 0) : 0);
      if (left > 0 && ids.length >= left) out.push({ kind: 'person', key: name, left, ids: ids.slice(0, left) });
    }
    for (const [f, s] of families) {
      const ids = openByFamily.get(f) ?? [], left = MIN_CHOICES - s.total;
      if (left > 0 && ids.length >= left) out.push({ kind: 'subject', key: s.tag, left, ids: ids.slice(0, left) });
    }
    return out.sort((a, b) => a.left - b.left)[0] ?? null;
  }
}

/** Doar pozele din preajma zilelor cu alegeri ale omului: restul galeriei nu poate avea un moment ales până la capăt. */
function momentsOf(photos: readonly PhotoView[]) {
  const DAY = 86_400_000, days = new Set<number>();
  for (const p of photos) if (p.aiDecided === false && p.capturedAt !== undefined) { const d = Math.floor(p.capturedAt / DAY); days.add(d - 1).add(d).add(d + 1); }
  if (!days.size) return [];
  const out = [];
  for (const p of photos) {
    if (p.aside || p.capturedAtExact === false || p.capturedAt === undefined || !days.has(Math.floor(p.capturedAt / DAY))) continue;
    const locked = lockedFromAutoDecision(p);
    // Felul momentului contează doar la cele alese întregi de om.
    out.push({ id: p.id, capturedAt: p.capturedAt, status: p.status, aiScore: p.aiScore, faceCount: p.faceCount, people: locked && hasLife(p), locked });
  }
  return out;
}

// ── Citirea ──────────────────────────────────────────────────────────────────

const PAGE = 200;
/** Cele mai noi alegeri: gustul de acum, și cel mult câteva pagini de citit. */
const MAX_READ = 1500;

/** Ultima alegere pentru fiecare poză, citită pe pagini ca ecranul să rămână liber. */
export async function readChoices(): Promise<Map<string, Choice>> {
  const out = new Map<string, Choice>();
  let below: number | null = null;
  for (let read = 0; read < MAX_READ; read += PAGE) {
    const page: CorrectionRecord[] = await (below === null ? db.corrections.orderBy(':id') : db.corrections.where(':id').below(below)).reverse().limit(PAGE).toArray();
    for (const c of page) if (!out.has(c.photoId)) out.set(c.photoId, { kept: c.userDecision, smile: c.features?.bestSmile, sharp: c.features?.sharpness, light: c.features?.exposureRaw });
    if (page.length < PAGE) break;
    below = page[page.length - 1].id!;
    await yieldToUi();
  }
  return out;
}

export async function readPortrait(photos: readonly PhotoView[], strictness: CullingStrictness): Promise<Portrait> {
  const [choices, tags, model] = await Promise.all([readChoices(), db.tagMemory.get('current'), db.contextModels.get(GLOBAL_CONTEXT_KEY)]);
  const steps = portraitSteps({ photos, choices, tags, weights: model?.weights, people: readPersonTaste(), reasons: readReasons(), strictness, hidden: hiddenPeople() });
  for (;;) {
    await yieldToUi();
    const r = steps.next();
    if (r.done) return r.value;
  }
}

export const ruleOff = (key: string): boolean => rulesOff().has(key as ReasonRule);
