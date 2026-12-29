import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { TagMemoryRecord } from '../core/db';
import type { ReasonEntry } from '../core/learning/reasons';
import { translateSceneTag } from '../core/sceneTagLabels';
import type { PhotoView } from '../state/store';
import { MIN_CHOICES, portraitFrom, portraitSteps, readChoices, type Choice, type PortraitInput } from './portrait';
import { db } from '../core/db';

const DAY = 86_400_000;
let n = 0;
/** O poză clară, fără nimeni; fiecare în ziua ei, ca „momentele” să nu se amestece. */
const photo = (o: Partial<PhotoView> = {}): PhotoView => ({
  id: `p${++n}`, fileName: `IMG_${n}.jpg`, importedAt: 1, capturedAt: n * DAY, status: 'review', aiScore: 60, faceCount: 0, personNames: [],
  sharpness: 90, exposure: 50, bestSmile: 0, allEyesOpen: true, sceneTags: [], aiDecided: true, ...o
} as PhotoView);
const mine = (kept: boolean, o: Partial<PhotoView> = {}) => photo({ aiDecided: false, status: kept ? 'selected' : 'rejected', ...o });
const many = (k: number, f: () => PhotoView) => Array.from({ length: k }, f);
const choicesOf = (photos: readonly PhotoView[]) => new Map<string, Choice>(photos.filter(p => p.aiDecided === false).map(p => [p.id, { kept: p.status === 'selected' }]));
const tags = (t: TagMemoryRecord['tags'], keptTotal = 20, rejectedTotal = 20): TagMemoryRecord => ({ id: 'current', tags: t, keptTotal, rejectedTotal, updatedAt: 1 });
const run = (photos: PhotoView[], o: Partial<PortraitInput> = {}) => portraitFrom({ photos, choices: choicesOf(photos), strictness: 'balanced', ...o });
const ids = (list: { id: string }[]) => list.map(x => x.id);

describe('oamenii la care ții', () => {
  const withMia = (o: Partial<PhotoView> = {}) => ({ personNames: ['Mia'], faceCount: 1, ...o });

  it('apar cu pozele păstrate de om și cu alegerile numărate din jurnal', () => {
    const photos = [...many(5, () => mine(true, withMia())), mine(false, withMia()), ...many(4, () => photo(withMia()))];
    const { keep } = run(photos, { people: { Mia: { kept: 5, rejected: 1 } } });
    expect(keep[0]).toMatchObject({ id: 'person:Mia', same: 5, total: 6 });
    expect(keep[0].photos).toHaveLength(3);
    expect(keep[0].photos.every(p => p.status === 'selected' && p.personNames.includes('Mia'))).toBe(true);
    // „Nu e așa”: sortarea cu poze nehotărâte de același fel.
    expect(keep[0].more).toEqual(ids(photos.slice(6)));
  });

  it('pozele lăsate și șterse între timp rămân la socoteală', () => {
    const photos = many(4, () => mine(true, withMia()));
    expect(run(photos, { people: { Mia: { kept: 4, rejected: 2 } } }).keep[0]).toMatchObject({ same: 4, total: 6 });
    expect(run(photos, { people: { Mia: { kept: 8, rejected: 6 } } }).keep).toEqual([]);
  });

  it('fără destule alegeri nu se spune nimic: se arată ce lipsește', () => {
    const photos = [...many(3, () => mine(true, withMia())), ...many(4, () => photo(withMia()))];
    // Contorul crește și din deschideri sau trimiteri; aici se numără doar alegerile.
    const r = run(photos, { people: { Mia: { kept: 9, rejected: 0 } } });
    expect(r.keep).toEqual([]);
    expect(r.next).toEqual({ kind: 'person', key: 'Mia', left: 1, ids: [photos[3].id] });
  });

  it('omul ascuns din amintiri nu apare, nici în tipare, nici în poze', () => {
    const photos = many(6, () => mine(true, withMia()));
    expect(run(photos, { people: { Mia: { kept: 6, rejected: 0 } }, hidden: new Set(['Mia']) })).toEqual({ keep: [], drop: [], next: null });
  });
});

describe('subiectele', () => {
  const beach = () => mine(true, { sceneTags: ['Beach'] });
  const food = (o: Partial<PhotoView> = {}) => mine(false, { sceneTags: ['Food'], ...o });

  it('ce păstrezi și ce lași, din memoria de subiecte, cu pozele alese de om', () => {
    const photos = [...many(4, beach), ...many(4, () => food())];
    const { keep, drop } = run(photos, { tags: tags({ Beach: { kept: 9, rejected: 1 }, Food: { kept: 1, rejected: 8 }, Pizza: { kept: 0, rejected: 3 } }) });
    expect(keep).toHaveLength(1);
    expect(keep[0]).toMatchObject({ id: 'subject:Beach', same: 9, total: 10 });
    // „Pizza” e tot mâncare: un singur tipar.
    expect(drop).toHaveLength(1);
    expect(drop[0]).toMatchObject({ id: 'subject:Food', same: 8, total: 9 });
    expect(drop[0].photos.every(p => p.status === 'rejected')).toBe(true);
  });

  it('sub prag, sau cât memoria nu intră încă în notă, nu apare nimic', () => {
    const photos = many(4, beach);
    expect(run(photos, { tags: tags({ Beach: { kept: MIN_CHOICES - 1, rejected: 0 } }) }).keep).toEqual([]);
    expect(run(photos, { tags: tags({ Beach: { kept: 9, rejected: 0 } }, 20, 3) }).keep).toEqual([]);
    expect(run(photos, { tags: tags({ Beach: { kept: 5, rejected: 4 } }) }).keep).toEqual([]);
  });

  it('cine păstrează aproape tot nu „ține la plajă”', () => {
    expect(run(many(4, beach), { tags: tags({ Beach: { kept: 9, rejected: 1 } }, 90, 10) }).keep).toEqual([]);
  });

  it('copiii și animalele nu ajung la „Ce lași”, oricâte ar fi scoase', () => {
    const photos = many(9, () => mine(false, { sceneTags: ['child', 'dog'] }));
    expect(run(photos, { tags: tags({ child: { kept: 0, rejected: 9 }, dog: { kept: 0, rejected: 9 }, baby: { kept: 0, rejected: 9 } }) }).drop).toEqual([]);
  });

  it('„Ce lași” nu arată nicio poză cu cineva, nici una din seria sau din minutele ei, nici un ecran', () => {
    const at = 900 * DAY + DAY / 2;
    const alone = food();
    const photos = [
      alone,
      food({ faceCount: 1, personNames: ['Mia'] }), food({ faceCount: 1 }), food({ petNames: ['Rex'] }), food({ sceneTags: ['Food', 'Person'] }), food({ contentNotes: ['peopleFar'] } as Partial<PhotoView>),
      food({ groupId: 's1' }), photo({ groupId: 's1', faceCount: 1 }),
      food({ capturedAt: at }), photo({ capturedAt: at + 60_000, faceCount: 1, personNames: ['Mia'] }),
      food({ aside: 'document' }), food({ fileName: 'Screenshot_1.jpg' }), food({ facesPending: true })
    ];
    expect(ids(run(photos, { tags: tags({ Food: { kept: 0, rejected: 12 } }) }).drop[0].photos)).toEqual([alone.id]);
  });

  it('tiparul rămâne în cuvinte când n-are nicio poză de arătat', () => {
    const { drop } = run([food({ faceCount: 1, personNames: ['Mia'] })], { tags: tags({ Food: { kept: 0, rejected: 8 }, screenshot: { kept: 0, rejected: 7 } }) });
    expect(drop.map(d => [d.key, d.photos.length])).toEqual([['Food', 0], ['screenshot', 0]]);
  });

  it('o poză nu apare la două tipare de subiect', () => {
    const both = many(6, () => mine(true, { sceneTags: ['beach', 'sunset'] }));
    const { keep } = run(both, { tags: tags({ beach: { kept: 9, rejected: 0 }, sunset: { kept: 8, rejected: 0 } }) });
    expect(keep).toHaveLength(2);
    expect(new Set(keep.flatMap(k => ids(k.photos))).size).toBe(6);
  });
});

describe('cum arată', () => {
  const log = (rows: [number, boolean, Partial<Choice>][]) => new Map(rows.flatMap(([k, kept, c], i) => Array.from({ length: k }, (_, j) => [`c${i}-${j}`, { kept, ...c }] as const)));

  it('zâmbetele: doar când se păstrează vizibil mai des decât restul și motorul a învățat la fel', () => {
    const photos = many(3, () => mine(true, { faceCount: 1, bestSmile: 0.9 }));
    const clearly = log([[8, true, { smile: 0.9 }], [1, false, { smile: 0.9 }], [2, true, { smile: 0.1 }], [5, false, { smile: 0.1 }]]);
    expect(run(photos, { choices: clearly, weights: { bestSmile: 0.8 } }).keep[0]).toMatchObject({ id: 'look:smile', same: 8, total: 9 });
    expect(run(photos, { choices: clearly, weights: { bestSmile: -0.1 } }).keep).toEqual([]);
    expect(run(photos, { choices: clearly }).keep).toEqual([]);
    const always = log([[9, true, { smile: 0.9 }], [9, true, { smile: 0.1 }]]);
    expect(run(photos, { choices: always, weights: { bestSmile: 0.8 } }).keep).toEqual([]);
  });

  it('pozele mișcate se numără din jurnal, și după ce au fost șterse', () => {
    const choices = log([[7, false, { sharp: 0.2 }], [1, true, { sharp: 0.2 }], [8, true, { sharp: 0.9 }], [2, false, { sharp: 0.9 }]]);
    expect(run([photo()], { choices, weights: { sharpness: 0.9 } }).drop[0]).toMatchObject({ id: 'look:blurry', same: 7, total: 8, photos: [] });
  });
});

it('regulile din motive apar cu de câte ori au fost spuse; necunoscuții, fără poze', () => {
  const f = { aiScore: 40, faceCount: 1, sharpness: 20, bestSmile: 0, people: 1, factors: [] };
  const photos = many(3, () => mine(true, { faceCount: 1, personNames: ['Mia'] }));
  const reasons = [...photos.map((p, t) => ({ id: p.id, r: 'person', kept: true, f, t })), ...[1, 2, 3].map(t => ({ id: `x${t}`, r: 'stranger', kept: false, f: { ...f, people: 0 }, t }))] as ReasonEntry[];
  const r = run([...photos, ...many(3, () => mine(false, { faceCount: 1 }))], { reasons });
  expect(r.keep.find(x => x.kind === 'rule')).toMatchObject({ key: 'loved', total: 3 });
  expect(r.drop.find(x => x.kind === 'rule')).toMatchObject({ key: 'strangers', total: 3, photos: [] });
  expect(run(photos, { reasons: reasons.slice(0, 2) }).keep).toEqual([]);
});

it('câte păstrezi dintr-un moment: doar din momente alese până la capăt', () => {
  const moment = (day: number, open = false) => Array.from({ length: 10 }, (_, i) => (open && i === 9 ? photo : (o: Partial<PhotoView>) => mine(i < 5, o))({ capturedAt: (5000 + day) * DAY + i * 20_000, faceCount: 1 }));
  const five = [0, 1, 2, 3, 4].flatMap(d => moment(d));
  expect(run(five).keep.find(x => x.kind === 'habit')).toMatchObject({ key: 'life', same: 5, total: 5 });
  expect(run([...five.slice(10), ...moment(9, true)]).keep.find(x => x.kind === 'habit')).toBeUndefined();
});

it('galeria nouă: niciun tipar și nimic inventat', () => {
  expect(run(many(40, () => photo({ sceneTags: ['beach'] })))).toEqual({ keep: [], drop: [], next: null });
});

it('subiectele au nume românești', () => {
  for (const t of ['food', 'dish', 'meal', 'dessert', 'coffee', 'drink', 'waterfall', 'sunrise', 'building', 'garden', 'toy', 'selfie', 'group photo', 'receipt', 'toddler', 'landscape', 'wedding', 'concert', 'kitten', 'puppy', 'pet', 'rabbit']) expect(translateSceneTag(t, 'ro') === t && !['selfie', 'concert'].includes(t) ? t : '').toBe('');
});

it('jurnalul: ultima alegere pentru fiecare poză, pe pagini', async () => {
  await db.corrections.clear();
  const row = (photoId: string, userDecision: boolean, ts: number) => ({ photoId, userDecision, aiDecision: true, contextKey: 'x', ts, features: { bestSmile: 0.7, sharpness: 0.5 } });
  await db.corrections.bulkAdd([row('a', false, 0), ...Array.from({ length: 450 }, (_, i) => row(`m${i}`, true, i + 1)), row('a', true, 999)]);
  const got = await readChoices();
  expect(got.size).toBe(451);
  expect(got.get('a')).toEqual({ kept: true, smile: 0.7, sharp: 0.5, light: undefined });
});

it('30.000 de poze, 1.500 de alegeri: pe felii scurte', () => {
  const T = ['beach', 'food', 'city', 'person', 'sky', 'plant'];
  const photos = Array.from({ length: 30_000 }, (_, i) => photo({
    capturedAt: 1.6e12 + i * 400_000, sceneTags: [T[i % 6], T[(i * 7) % 6]], faceCount: i % 3 ? 1 : 0, bestSmile: (i % 10) / 10, sharpness: i % 100,
    personNames: i % 5 === 0 ? ['Mia'] : i % 7 === 0 ? ['Luca'] : [], ...(i % 20 === 0 ? { aiDecided: false, status: i % 60 ? 'selected' : 'rejected' } : {})
  } as Partial<PhotoView>));
  const choices = new Map([...choicesOf(photos)].map(([k, c], i) => [k, { ...c, smile: (i % 10) / 10, sharp: (i % 100) / 100, light: 0.5 }]));
  const o: PortraitInput = { photos, choices, strictness: 'balanced', people: { Mia: { kept: 200, rejected: 20 }, Luca: { kept: 90, rejected: 9 } }, weights: { bestSmile: 1, sharpness: 1, exposureBalance: 1 }, tags: tags({ beach: { kept: 90, rejected: 5 }, food: { kept: 5, rejected: 90 } }, 1000, 500) };
  const runs = Array.from({ length: 9 }, () => {
    const steps = portraitSteps(o), slices: number[] = [];
    for (let done = false; !done;) { const t = performance.now(); done = !!steps.next().done; slices.push(performance.now() - t); }
    return { all: slices.reduce((a, b) => a + b, 0), slice: Math.max(...slices) };
  });
  const mid = (list: number[]) => list.sort((a, b) => a - b)[4].toFixed(1);
  console.info(`portret, 30.000 de poze: ${mid(runs.map(r => r.all))} ms în total, cea mai lungă felie ${mid(runs.map(r => r.slice))} ms (mediane)`);
  // Larg, ca să nu cadă pe o mașină încărcată; prinde doar o creștere de ordinul ei.
  expect(Math.min(...runs.map(r => r.all))).toBeLessThan(150);
});
