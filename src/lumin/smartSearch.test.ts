import { describe, expect, it } from 'vitest';
import type { PhotoView } from '../state/store';
import { addVisual, find, hints, understand, wantsVisual, without } from './smartSearch';

/**
 * Setul de interogări ale căutării (ro + en): ce scrie un om cu degetul mare și ce trebuie să iasă.
 * Galeria de mai jos e mică, dar cu capcane: „carte” lângă „car”, „mare” lângă „Mara”, bonul pe
 * care scrie „pisici”, poza mișcată cu scor mare, aceeași lună în ani diferiți.
 */
const now = new Date(2026, 11, 24, 12).getTime();
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const p = (id: string, capturedAt: number, x: Partial<PhotoView> = {}) => ({
  id, fileName: `IMG_${id}.jpg`, importedAt: now, capturedAt, status: 'selected', aiScore: 70, aesthetic: 6, faceCount: 0, allEyesOpen: true, sharpness: 80, personNames: [], sceneTags: [], ...x
}) as unknown as PhotoView;
const who = (...personNames: string[]) => ({ personNames, faceCount: personNames.length });

const lib = [
  p('tort25', at(2025, 12, 13), { ...who('Mia'), sceneTags: ['Cake', 'Child'] }),
  p('tort25b', at(2025, 12, 13), { ...who('Mia'), sceneTags: ['Cake'], aesthetic: 9, sharpness: 10 }),
  p('tort26', at(2026, 12, 13), { ...who('Mia', 'Luca'), sceneTags: ['Cake', 'Candle'] }),
  p('zapada', at(2026, 12, 1), { ...who('Mia'), sceneTags: ['Snow', 'Winter'], aiDescription: 'A girl in a red jacket next to a snowman', dominantColors: ['#d02020', '#fafafa'] }),
  p('bunica-vara', at(2026, 7, 5), { ...who('Buni'), sceneTags: ['Garden', 'Flower'] }),
  p('bunica-iarna', at(2026, 1, 9), { ...who('Buni'), sceneTags: ['Kitchen'] }),
  p('munte-nov', at(2025, 11, 8), { sceneTags: ['Mountain', 'Sky'], gpsLatitude: 0, iptcCity: 'Sinaia' }),
  p('munte-aug', at(2026, 8, 20), { sceneTags: ['Mountain'], aesthetic: 8 }),
  p('stanca-nov', at(2025, 11, 9), { sceneTags: ['Rock'] }),
  p('mare', at(2025, 7, 19), { ...who('Mia', 'Mara'), sceneTags: ['Beach', 'Sea'], iptcCity: 'Constanța' }),
  p('mara', at(2026, 3, 3), who('Mara')),
  p('pisica', at(2026, 5, 2), { sceneTags: ['Cat'] }),
  p('caine', at(2026, 5, 3), { sceneTags: ['Dog'] }),
  p('masina', at(2026, 4, 24), { sceneTags: ['Car'], dominantColors: ['#2060d0'] }),
  p('carte', at(2026, 4, 25), { sceneTags: ['Book'] }),
  p('brad', at(2026, 12, 23, 19), { ...who('Mia', 'Luca', 'Buni'), sceneTags: ['Christmas tree', 'Family'] }),
  p('ajun25', at(2025, 12, 24, 18), { ...who('Luca'), sceneTags: ['Gift'] }),
  p('sibiu', at(2026, 12, 6), { ...who('Mia'), sceneTags: ['Market', 'Night'], iptcCity: 'Sibiu' }),
  p('ieri', at(2026, 12, 23, 9), { ...who('Luca'), status: 'review' }),
  p('neclara', at(2026, 10, 10), { sharpness: 9, status: 'rejected' }),
  p('clipit', at(2026, 10, 11), { faceCount: 1, allEyesOpen: false }),
  p('copil', at(2026, 6, 1), { sceneTags: ['Child', 'Playground'], faceCount: 1 }),
  p('adult', at(2026, 6, 2), { sceneTags: ['Person'], faceCount: 1 }),
  p('inghetata', at(2026, 7, 7), { sceneTags: ['Ice cream'] }),
  p('bon', at(2026, 5, 9), { aside: 'document', sceneTags: ['Receipt'], ocrText: 'WHISKAS hrana pisici KAUFLAND' } as Partial<PhotoView>),
  p('revelion', at(2026, 1, 1, 0), { sceneTags: ['Fireworks'] }),
  p('paste', at(2026, 4, 12), { sceneTags: ['Egg'], faceCount: 0 }),
];
const all = (q: string, birthdays?: Record<string, { day: number; month: number }>) => { const f = find(q, lib, { now, locale: 'ro', birthdays }); return f.exact.map(x => x.id); };

/** [ce scrie omul, prima poză, ce altceva mai apare (în orice ordine), ce n-are voie să apară] */
const QUERIES: [string, string[], string[]?][] = [
  // cine + ce + când
  ['mia tort 2025', ['tort25', 'tort25b']],
  ['Mia tort', ['tort26', 'tort25', 'tort25b']],
  ['tortul Miei din 2025', ['tort25', 'tort25b']],
  ['bunica vara', ['bunica-vara']],
  ['poze cu bunica', ['bunica-vara', 'bunica-iarna', 'brad']],
  ['munte noiembrie', ['munte-nov']],
  ['munții în noiembrie 2025', ['munte-nov']],
  ['Mia și Luca', ['tort26', 'brad']],
  ['Mia fără Luca 2026', ['zapada', 'sibiu']],
  ['Mia la zăpadă', ['zapada']],
  ['om de zăpadă', ['zapada']],
  ['Mara', ['mare', 'mara']],
  ['mare', ['mare']],
  // greșeli, fără diacritice, plural
  ['zapda', ['zapada']], ['trot mia 2026', ['tort26']], ['noimebrie', ['munte-nov', 'stanca-nov']], ['pisci', ['pisica']],
  ['masini', ['masina']], ['mașinile', ['masina']], ['pisicile', ['pisica']], ['cățel', ['caine']], ['inghetate', ['inghetata']], ['cadouri', ['ajun25']], ['mya zapada', ['zapada']], ['mashina', ['masina']],
  // când
  ['1 decembrie', ['zapada']], ['ce am făcut pe 1 decembrie?', ['zapada']], ['13.12.2025', ['tort25', 'tort25b']], ['ieri', ['brad', 'ieri']], ['luca ieri', ['brad', 'ieri']],
  ['crăciun 2025', ['ajun25']], ['revelion', ['revelion']], ['paște 2026', ['paste']], ['seara', ['brad', 'ajun25']], ['vara trecută', ['bunica-vara', 'munte-aug', 'copil', 'adult', 'inghetata']],
  ['acum un an cu mia', ['tort25', 'mare', 'tort25b']],
  // unde, culori, filtre
  ['Sibiu', ['sibiu']], ['mia la constanta', ['mare']], ['geacă roșie', ['zapada']], ['mașină albastră', ['masina']], ['poze neclare', ['neclara', 'tort25b']], ['ochi închiși', ['clipit']],
  // documente
  ['bonuri', ['bon']], ['kaufland', ['bon']], ['pisici', ['pisica']],
  // engleză
  ['cake 2025', ['tort25', 'tort25b']], ["mia's cake", ['tort26', 'tort25', 'tort25b']], ['grandma summer', ['bunica-vara']], ['mountains november', ['munte-nov']], ['kids', ['copil', 'tort25']],
  ['december 1', ['zapada']], ['christmas tree', ['brad']], ['cats', ['pisica']], ['red jacket', ['zapada']], ['snowman', ['zapada']], ['beech', ['mare']], ['yesterday', ['brad', 'ieri']], ['last summer', ['bunica-vara', 'munte-aug', 'copil', 'adult', 'inghetata']], ['photos of mia without luca 2026', ['zapada', 'sibiu']],
];

describe('căutarea: setul de interogări', () => {
  it('are cel puțin 40 de cereri', () => expect(QUERIES.length).toBeGreaterThanOrEqual(40));
  it.each(QUERIES)('„%s”', (q, want) => { expect(all(q).slice().sort()).toEqual(want.slice().sort()); });
});

describe('ordinea rezultatelor', () => {
  it('o poză mișcată nu stă în față, oricât scor ar avea', () => expect(all('mia tort 2025')).toEqual(['tort25', 'tort25b']));
  it('la aceeași potrivire, cea mai frumoasă prima', () => expect(all('munte')).toEqual(['munte-aug', 'munte-nov']));
  it('ce e doar aproape stă separat', () => {
    const f = find('munte noiembrie', lib, { now });
    expect(f.maybe.map(x => x.id)).toEqual(['stanca-nov']);
  });
  it('bonul pe care scrie „pisici” e la documente, nu printre pisici', () => expect(find('pisici', lib, { now }).docs.map(x => x.id)).toEqual(['bon']));
  it('dintr-o serie se vede întâi un singur cadru', () => {
    const s = [p('a1', now, { groupId: 'g', sceneTags: ['Cat'], aesthetic: 9 }), p('a2', now, { groupId: 'g', sceneTags: ['Cat'], aesthetic: 8 }), p('b', now, { sceneTags: ['Cat'], aesthetic: 5 })];
    expect(find('pisica', s, { now }).exact.map(x => x.id)).toEqual(['a1', 'b', 'a2']);
  });
});

describe('ce a înțeles', () => {
  const parts = (q: string) => understand(q, lib, { now, locale: 'ro' }).parts.map(x => `${x.kind}:${x.label}`);
  it('etichete citibile, cu cuvântul corectat', () => {
    expect(parts('mia zapda 2025')).toEqual(['person:Mia', 'thing:zăpadă', 'when:2025']);
    expect(parts('13.12.2025')).toEqual(['when:13 decembrie 2025']);
  });
  it('scoaterea unei etichete lasă o cerere curată', () => {
    const u = understand('mia la mare în 2025', lib, { now });
    expect(without(u, u.parts[2])).toBe('mia la mare');
    expect(without(u, u.parts[1])).toBe('mia la în 2025');
    const v = understand('mia fără luca', lib, { now });
    expect(without(v, v.parts[1])).toBe('mia');
  });
  it('în timp ce scrie: „mu”, „mun”, „noiem”', () => {
    expect(all('mun')).toContain('munte-aug');
    expect(all('noiem').sort()).toEqual(['munte-nov', 'stanca-nov']);
    expect(all('mi')).toContain('zapada');
  });
  it('„mai” e lună doar când e lună', () => {
    expect(all('mai').sort()).toEqual(['caine', 'pisica']);
    expect(parts('cele mai frumoase cu mia')).toEqual(['person:Mia']);
  });
  it('ziua cuiva: ziua lui de naștere, dacă o știm', () => {
    expect(all('ziua lui Mia', { Mia: { day: 13, month: 12 } }).sort()).toEqual(['tort25', 'tort25b', 'tort26']);
  });
});

describe('cinstit când nu știe', () => {
  it('un an fără poze cu tort nu se ignoră: spune ce ar găsi altfel', () => {
    const f = find('mia tort 2024', lib, { now });
    expect(f.exact).toEqual([]);
    expect(hints(f, lib, { now }).map(h => [h.query, h.count])).toEqual([['mia tort', 3]]);
  });
  it('o rudă fără nume: cere să i se arate cine e', () => {
    const f = find('bunicul vara', lib, { now });
    expect(f.exact).toEqual([]);
    expect(f.u.parts[0]).toMatchObject({ kin: true, missing: true, label: 'bunicul' });
  });
  it('un lucru știut, dar fără poze, rămâne „nimic”; un cuvânt fără sens nu blochează', () => {
    expect(all('elefant')).toEqual([]);
    expect(all('mia zzgrt 2025').length).toBeGreaterThan(0);
    expect(find('mia zzgrt', lib, { now }).u.parts[1]).toMatchObject({ unknown: true, missing: true });
  });
  it('culoarea cerută nu se aruncă', () => expect(all('geacă verde')).toEqual([]));
});

describe('serie: eticheta stă doar pe cadrul mișcat', () => {
  const g = [
    p('miscat', at(2026, 5, 1), { ...who('Ana'), groupId: 'g1', status: 'review', sharpness: 12, sceneTags: ['Cake'] }),
    p('clar', at(2026, 5, 1), { ...who('Ana'), groupId: 'g1' }),
    p('alta-zi', at(2026, 5, 2), { groupId: 'g2' })
  ];
  it('cadrul păstrat vine primul', () => {
    expect(find('tort', g, { now }).exact.map(x => x.id)).toEqual(['clar', 'miscat']);
    expect(find('tort ana', g, { now }).exact[0].id).toBe('clar');
  });
  it('nu aduce un cadru care nu e al omului cerut', () => {
    const fara = [g[0], { ...g[1], personNames: [], faceCount: 0 }] as PhotoView[];
    expect(find('tort ana', fara, { now }).exact.map(x => x.id)).toEqual(['miscat']);
  });
  it('cine cere pozele neclare le primește doar pe ele', () => {
    expect(find('poze neclare tort', g, { now }).exact.map(x => x.id)).not.toContain('clar');
  });
});

describe('căutarea vizuală completează, nu încalcă cererea', () => {
  it('ce vede CLIP trece prin cine și când', () => {
    const f = find('mia tort 2025', lib, { now });
    expect(f.u.subject).toBe('tort');
    const g = addVisual(f, ['zapada', 'mare', 'tort26'], lib);
    expect(g.maybe.map(x => x.id)).toEqual(['mare']);
  });
  it('nu se cere când etichetele au răspuns limpede', () => {
    expect(wantsVisual(find('tort', lib, { now }))).toBe(false);
    expect(wantsVisual(find('elefant', lib, { now }))).toBe(true);
    expect(wantsVisual(find('mia 2025', lib, { now }))).toBe(false);
  });
});

it('30.000 de poze: o literă nouă rămâne sub un sfert de secundă', () => {
  const many = Array.from({ length: 30_000 }, (_, i) => p(`n${i}`, now - i * 3_600_000, { sceneTags: ['Cat', 'Sofa', 'Child'].slice(0, 1 + (i % 3)), personNames: i % 5 ? [] : ['Mia'], aiDescription: 'a child sitting on a sofa next to a cat' }));
  find('mia', many, { now });
  const t0 = performance.now();
  for (const q of ['mia p', 'mia pis', 'mia pisica', 'mia pisica 2025']) find(q, many, { now });
  const each = (performance.now() - t0) / 4;
  console.log('ms pe literă la 30.000', Math.round(each));
  expect(each).toBeLessThan(250);
});
