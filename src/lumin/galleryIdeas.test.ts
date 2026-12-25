import { describe, expect, it } from 'vitest';
import type { PhotoView } from '../state/store';
import { ideasInSlices, ideasOf } from './galleryIdeas';
import { keepGroups } from './GalleryWall';
import { aroundDays, onThisDay } from './momentAlbums';
import { assistantIdeas, assistantIdeasLater } from './assistantIdeas';

const DAY = 86_400_000, now = new Date(2026, 11, 24, 12).getTime();
const photo = (i: number): PhotoView => ({
  id: `p${i}`, fileName: `p${i}`, importedAt: now, capturedAt: now - (i + 2) * DAY * 0.4, status: 'selected', aiScore: 60, faceCount: i % 2, sharpness: 80,
  personNames: i % 2 ? (i % 3 ? ['Mia'] : ['Mia', 'Luca']) : [], sceneTags: i % 2 ? ['Snow'] : ['Food']
}) as unknown as PhotoView;
const many = Array.from({ length: 2600 }, (_, i) => photo(i));

describe('propunerile Galeriei', () => {
  it('pe felii ies la fel ca dintr-o bucată și cedează ecranul', async () => {
    const copy = [...many];
    let ticks = 0;
    const t = setInterval(() => { ticks++; }, 0);
    const sliced = await ideasInSlices(copy, () => true);
    clearInterval(t);
    expect(sliced).toEqual(ideasOf(many));
    expect(sliced!.pairs[0]).toEqual(['Luca', 'Mia']);
    expect(sliced!.folders.get('food')).toBe(1300);
    expect(ticks).toBeGreaterThan(0);
  });
  it('lista schimbată între timp oprește socoteala', async () => {
    expect(await ideasInSlices([...many], () => false)).toBeNull();
  });
});

describe('lunile din perete', () => {
  it('doar luna atinsă primește obiect nou', () => {
    const [a, b, c] = [photo(1), photo(2), photo(3)];
    const prev = [{ start: 2, from: 0, items: [{ p: a, i: 0 }, { p: b, i: 1 }] }, { start: 1, from: 2, items: [{ p: c, i: 2 }] }];
    const next = [{ start: 2, from: 0, items: [{ p: a, i: 0 }, { p: { ...b }, i: 1 }] }, { start: 1, from: 2, items: [{ p: c, i: 2 }] }];
    const out = keepGroups(prev, next);
    expect(out[0]).toBe(next[0]);
    expect(out[1]).toBe(prev[1]);
    // O poză în plus mai sus mută indicii: luna de dedesubt nu are voie să-i păstreze pe cei vechi.
    expect(keepGroups(prev, [{ ...next[1], from: 3 }])[0].from).toBe(3);
  });
});

describe('sita pentru amintirile următoarelor zile', () => {
  it('dă aceleași amintiri ca toată galeria, în fiecare dintre cele 14 zile', () => {
    for (const from of [now, new Date(2027, 1, 20).getTime(), new Date(2026, 11, 31, 23).getTime()]) {
      const near = aroundDays(many, from, 14);
      expect(near.length).toBeLessThan(many.length / 3);
      for (let i = 0; i < 14; i++) expect(onThisDay(near, from + i * DAY)).toEqual(onThisDay(many, from + i * DAY));
    }
  });
});

describe('întrebările Asistentului, pe felii', () => {
  it('sunt aceleași', async () => {
    const sync = assistantIdeas(many, 'ro', now);
    expect(sync.length).toBeGreaterThan(1);
    expect(await assistantIdeasLater(many, 'ro', now, 4, {}, () => true)).toEqual(sync);
  });
});
