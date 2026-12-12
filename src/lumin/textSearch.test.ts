import { describe, it, expect } from 'vitest';
import { isLabelQuery, isTextOnlyMatch, searchPhotos } from './textSearch';

const base = { fileName: 'IMG.jpg', importedAt: 0, personNames: [], faceCount: 0 };

describe('searchPhotos', () => {
  it('finds by Romanian word through scene tags and synonyms, without diacritics', () => {
    const photos = [
      { ...base, id: 'a', sceneTags: ['Cat', 'Bed'] },
      { ...base, id: 'b', sceneTags: ['Dog'] }
    ];
    expect(searchPhotos(photos, 'pisică').map(p => p.id)).toEqual(['a']);
    expect(searchPhotos(photos, 'pisica pat').map(p => p.id)).toEqual(['a']);
  });

  it('finds people by name, receipts by word and photos by month', () => {
    const photos = [
      { ...base, id: 'ana', personNames: ['Ana'], faceCount: 1, capturedAt: new Date(2026, 9, 3).getTime() },
      { ...base, id: 'bon', aside: 'document', ocrText: 'TOTAL 23 LEI' }
    ];
    expect(searchPhotos(photos, 'ana').map(p => p.id)).toEqual(['ana']);
    expect(searchPhotos(photos, 'bon').map(p => p.id)).toEqual(['bon']);
    expect(searchPhotos(photos, 'octombrie').map(p => p.id)).toEqual(['ana']);
  });

  it('understands a whole phrase and seasons', () => {
    const photos = [
      { ...base, id: 'beach', sceneTags: ['Beach', 'Sunset', 'Child'], faceCount: 1, capturedAt: new Date(2026, 6, 20).getTime() },
      { ...base, id: 'park', sceneTags: ['Child', 'Grass'], faceCount: 1, capturedAt: new Date(2026, 0, 5).getTime() }
    ];
    expect(searchPhotos(photos, 'copil pe plajă la apus').map(p => p.id)).toEqual(['beach']);
    expect(searchPhotos(photos, 'vara').map(p => p.id)).toEqual(['beach']);
    expect(searchPhotos(photos, 'iarna').map(p => p.id)).toEqual(['park']);
    expect(searchPhotos(photos, 'mai')).toEqual([]);
  });
});

describe('potriviri doar din textul citit', () => {
  const base = { id: 'x', fileName: 'a.jpg', importedAt: 0, personNames: [] as string[], faceCount: 0 };
  it('un buletin de analize cu numele în text e „document”', () => {
    expect(isTextOnlyMatch({ ...base, ocrText: 'Buletin analize Pacient: Ami Maria' }, 'Ami')).toBe(true);
  });
  it('poza cu persoana numită nu e „document”', () => {
    expect(isTextOnlyMatch({ ...base, personNames: ['Ami'], faceCount: 1 }, 'Ami')).toBe(false);
  });
  it('documentele puse deoparte sunt mereu „document”', () => {
    expect(isTextOnlyMatch({ ...base, aside: 'document' }, 'bon')).toBe(true);
  });
});

describe('căutări raportate', () => {
  const p = (id: string, tags: string[]) => ({ id, importedAt: 0, personNames: [], faceCount: 1, sceneTags: tags }) as never;
  const photos = [p('a', ['Hat', 'Child']), p('b', ['Cap']), p('c', ['Food'])];
  const ids = (q: string) => searchPhotos(photos, q).map((x: { id: string }) => x.id);
  it('„poze cu căciula” găsește căciulile, nu mâncarea din aceeași lună', () => {
    expect(ids('Poze cu căciula')).toEqual(expect.arrayContaining(['a', 'b']));
    expect(ids('Poze cu căciula')).not.toContain('c');
  });
  it('un cuvânt greșit nu blochează restul', () => {
    expect(ids('Sau cu Fes pe fap')).toEqual(expect.arrayContaining(['a', 'b']));
  });
});

describe('culori', () => {
  const p = (id: string, tags: string[], colors: string[]) => ({ id, importedAt: 0, personNames: [], faceCount: 1, sceneTags: tags, dominantColors: colors }) as never;
  const photos = [p('rosie', ['Jacket'], ['#e0245e', '#d8d8d8']), p('albastra', ['Jacket'], ['#7f9fe8']), p('neagra', ['Jacket'], ['#111111'])];
  const ids = (q: string) => searchPhotos(photos, q).map((x: { id: string }) => x.id);
  it('„geacă roșie” aduce doar geaca roșie', () => {
    expect(ids('geaca rosie')).toEqual(['rosie']);
  });
  it('o culoare care nu apare nu se aruncă', () => {
    expect(ids('geaca verde')).toEqual([]);
  });
});

describe('căutătorul: acte, nume de fișier, greșeli de tastare', () => {
  const doc = { fileName: 'IMG.jpg', importedAt: 0, personNames: [] as string[], faceCount: 0 };
  it('„buletin” găsește actul, deși în poză scrie „carte de identitate”', () => {
    const photos = [
      { ...doc, id: 'ci', aside: 'document' as const, ocrText: 'CARTE DE IDENTITATE Seria RX Nume Popescu' },
      { ...doc, id: 'hartie', sceneTags: ['Paper', 'Document'] },
      { ...doc, id: 'plaja', sceneTags: ['Beach'] }
    ];
    expect(searchPhotos(photos, 'buletin').map(p => p.id)).toEqual(expect.arrayContaining(['ci', 'hartie']));
    expect(searchPhotos(photos, 'buletin').map(p => p.id)).not.toContain('plaja');
    expect(searchPhotos(photos, 'pașaport').map(p => p.id)).toEqual(expect.arrayContaining(['ci', 'hartie']));
  });

  it('caută și în numele fișierului, ca motorul vechi', () => {
    const photos = [
      { ...doc, id: 'wa', fileName: 'WhatsApp Image 2023-07-01.jpg', sceneTags: [] as string[] },
      { ...doc, id: 'alt', fileName: 'IMG_4021.jpg', sceneTags: [] as string[] }
    ];
    expect(searchPhotos(photos, 'whatsapp').map(p => p.id)).toEqual(['wa']);
  });

  it('o greșeală de tastare nu mai dă zero rezultate', () => {
    const photos = [
      { ...doc, id: 'nunta', sceneTags: ['Wedding', 'Bride'] },
      { ...doc, id: 'plaja', sceneTags: ['Beach'] }
    ];
    expect(searchPhotos(photos, 'nunat').map(p => p.id)).toEqual(['nunta']);
    expect(searchPhotos(photos, 'timisoara').map(p => p.id)).toEqual([]);
  });

  it('cuvânt + an: doar pozele din anul acela', () => {
    const photos = [
      { ...doc, id: 'a23', sceneTags: ['Beach', 'Sea'], capturedAt: new Date(2023, 6, 15).getTime() },
      { ...doc, id: 'a24', sceneTags: ['Beach'], capturedAt: new Date(2024, 6, 15).getTime() }
    ];
    expect(searchPhotos(photos, 'plajă 2023').map(p => p.id)).toEqual(['a23']);
  });
});

describe('isLabelQuery', () => {
  it('recunoaște căutările de obiecte cunoscute', () => {
    expect(isLabelQuery('tort')).toBe(true);
    expect(isLabelQuery('mașină')).toBe(true);
    // Animalele trec și prin CLIP (specia din amprentă), nu doar prin etichete.
    expect(isLabelQuery('câine')).toBe(false);
    expect(isLabelQuery('pisici')).toBe(false);
  });
  it('lasă căutările libere pentru CLIP', () => {
    expect(isLabelQuery('copii la apus')).toBe(false);
    expect(isLabelQuery('')).toBe(false);
  });
});
