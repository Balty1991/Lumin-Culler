import { describe, expect, it } from 'vitest';
import type { PhotoView } from '../state/store';
import { answer } from './assistantBrain';
import { assistantIdeas } from './assistantIdeas';

const now = new Date(2026, 11, 24, 12).getTime();
const p = (id: string, m: number, d: number, sceneTags: string[], personNames: string[] = []) => ({
  id, fileName: id, importedAt: now, capturedAt: new Date(2026, m - 1, d, 12).getTime(), status: 'selected', aiScore: 70, faceCount: personNames.length, allEyesOpen: true, sharpness: 80, personNames, sceneTags
}) as unknown as PhotoView;
const lib = [
  p('z1', 12, 1, ['Snow'], ['Mia']), p('z2', 12, 1, ['Snow'], ['Mia', 'Luca']), p('z3', 12, 1, ['Mountain'], ['Mia', 'Luca']),
  p('m1', 7, 4, ['Beach'], ['Mia']), p('m2', 7, 5, ['Sea'], ['Luca']), p('t1', 12, 13, ['Cake'], ['Mia']), p('t2', 12, 13, ['Cake'], ['Mia'])
];

describe('întrebările de la deschidere', () => {
  it('vin din poze, cu oameni și zile adevărate, fiecare cu altă copertă', () => {
    const ideas = assistantIdeas(lib, 'ro', now);
    expect(ideas.length).toBeGreaterThanOrEqual(3);
    expect(ideas.map(i => i.q)).toContain('Ce am făcut pe 1 decembrie?');
    expect(new Set(ideas.map(i => i.cover.id)).size).toBe(ideas.length);
  });
  it.each(['ro', 'en'])('fiecare întrebare are răspuns (%s), în oricare zi', locale => {
    for (let d = 0; d < 6; d++) for (const i of assistantIdeas(lib, locale, now + d * 86_400_000)) {
      const r = answer(i.q, lib, now, { locale });
      expect(['results', 'when'], i.q).toContain(r.kind);
      expect('photos' in r && r.photos.length, i.q).toBe(i.count);
    }
  });
  it('un ren de pluș nu e câinele familiei', () => {
    const dog = (id: string, tags: string[]) => p(id, 12, 5, tags, ['Mia']);
    const asks = (l: PhotoView[]) => [0, 1, 2, 3].flatMap(d => assistantIdeas(l, 'ro', now + d * 86_400_000).map(i => i.q)).join('|');
    expect(asks([dog('a', ['Dog', 'Stuffed toy']), dog('b', ['Dog', 'Toy'])])).not.toContain('câinele');
    expect(asks([dog('a', ['Dog', 'Pet', 'Fur']), dog('b', ['Dog', 'Pet'])])).toContain('câinele');
  });
  it('fără poze, fără întrebări inventate', () => {
    expect(assistantIdeas([], 'ro', now)).toEqual([]);
    expect(assistantIdeas([p('x', 5, 1, [])], 'ro', now)).toEqual([]);
  });
});
