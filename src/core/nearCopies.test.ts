import { describe, expect, it } from 'vitest';
import { findNearCopies, isChatCopyName, nearCopyCertainty } from './nearCopies';
import type { DuplicateCandidate } from './exactDuplicates';

const base = '0110100111010010101101001011010010110100101101001011010010110100';
const flip = (h: string, ...bits: number[]) => h.split('').map((c, i) => (bits.includes(i) ? (c === '1' ? '0' : '1') : c)).join('');
const p = (id: string, fileName: string, dHash: string, sizeBytes: number, status: DuplicateCandidate['status'] = 'pending'): DuplicateCandidate =>
  ({ id, fileName, dHash, sizeBytes, importedAt: 0, status });

describe('copiile de pe WhatsApp', () => {
  it('recunoaște numele aplicațiilor de mesaje', () => {
    expect(isChatCopyName('IMG-20240512-WA0007.jpg')).toBe(true);
    expect(isChatCopyName('IMG_20240512_101500.jpg')).toBe(false);
  });

  it('păstrează originalul mare și scoate copia comprimată', () => {
    const sets = findNearCopies([p('orig', 'IMG_1.jpg', base, 4_000_000), p('wa', 'IMG-20240512-WA0007.jpg', flip(base, 3, 40), 180_000)]);
    expect(sets).toEqual([{ keepId: 'orig', copyIds: ['wa'], wastedBytes: 180_000 }]);
  });

  it('nu atinge o rafală: două cadre ale camerei, fără copie din mesaje', () => {
    expect(findNearCopies([p('a', 'IMG_1.jpg', base, 4_000_000), p('b', 'IMG_2.jpg', flip(base, 7), 3_900_000)])).toEqual([]);
  });

  it('nu leagă poze prea diferite', () => {
    expect(findNearCopies([p('a', 'IMG_1.jpg', base, 4_000_000), p('b', 'IMG-1-WA0001.jpg', flip(base, 1, 20, 33, 50, 60), 100_000)])).toEqual([]);
  });

  it('nu leagă prin lanț un cadru real de rafală: copia e măsurată față de poza care rămâne', () => {
    // A = originalul, C = copia lui de pe WhatsApp (1 bit), B = alt cadru real,
    // la 3 biți de C dar la 4 biți de A. Prin uniune, toate trei ajungeau un
    // grup, iar A sau B — originale amândouă — erau propuse drept „copii".
    const sets = findNearCopies([
      p('A', 'IMG_100.jpg', base, 4_000_000),
      p('C', 'IMG-20240512-WA0007.jpg', flip(base, 0), 200_000),
      p('B', 'IMG_101.jpg', flip(base, 0, 10, 20, 30), 5_000_000)
    ]);
    // B e cel mai mare și rămâne; singura copie propusă e C (la 3 biți de B,
    // nume de mesaje, mică). A, la 4 biți de B, nu mai e propus.
    expect(sets).toEqual([{ keepId: 'B', copyIds: ['C'], wastedBytes: 200_000 }]);
  });

  it('o copie păstrată de om rămâne', () => {
    const sets = findNearCopies([p('orig', 'IMG_1.jpg', base, 4_000_000), p('wa', 'IMG-1-WA0001.jpg', base, 100_000, 'selected')]);
    expect(sets).toEqual([{ keepId: 'wa', copyIds: ['orig'], wastedBytes: 4_000_000 }]);
  });
});

describe('nivelul de certitudine al copiilor apropiate', () => {
  it('copie cu dHash identic, alta dimensiune = „sameImage" (aceeasi imagine, alt fisier)', () => {
    const input = [p('orig', 'IMG_1.jpg', base, 4_000_000), p('wa', 'IMG-20240512-WA0007.jpg', base, 180_000)];
    const sets = findNearCopies(input);
    expect(sets).toHaveLength(1);
    expect(nearCopyCertainty(sets[0], input)).toBe('sameImage');
  });

  it('copie la 2 biti distanta = „near", nu identitate', () => {
    const input = [p('orig', 'IMG_1.jpg', base, 4_000_000), p('wa', 'IMG-20240512-WA0007.jpg', flip(base, 3, 40), 180_000)];
    const sets = findNearCopies(input);
    expect(sets).toHaveLength(1);
    expect(nearCopyCertainty(sets[0], input)).toBe('near');
    expect(nearCopyCertainty(sets[0], input)).not.toBe('identical');
  });

  it('o singura copie indepartata trage tot grupul la „near"', () => {
    const input = [
      p('orig', 'IMG_1.jpg', base, 4_000_000),
      p('wa1', 'IMG-20240512-WA0001.jpg', base, 180_000),
      p('wa2', 'IMG-20240512-WA0002.jpg', flip(base, 5), 150_000)
    ];
    const sets = findNearCopies(input);
    expect(sets).toHaveLength(1);
    expect(sets[0].copyIds.sort()).toEqual(['wa1', 'wa2']);
    expect(nearCopyCertainty(sets[0], input)).toBe('near');
  });

  it('un membru lipsa din candidati = „near"', () => {
    const input = [p('orig', 'IMG_1.jpg', base, 4_000_000), p('wa', 'IMG-20240512-WA0007.jpg', base, 180_000)];
    const sets = findNearCopies(input);
    expect(nearCopyCertainty(sets[0], [input[0]])).toBe('near');
  });
});
