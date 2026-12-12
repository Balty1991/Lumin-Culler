import { describe, expect, it } from 'vitest';
import { computeFaceEval, type FaceEvalFace } from './faceEval';

/**
 * Setul de evaluare a fețelor: numirile automate se recunosc după mărci
 * (`autoNamed` sau `similarity` > 0), corecțiile omului după `notPersonIds`
 * (vezi comentariul din faceEval.ts pentru ce se poate și ce nu se poate
 * despărți din datele păstrate).
 */
const PERSONS = [
  { id: 'a1', name: 'Ami' },
  { id: 'b1', name: 'Dan' }
];

const FACES: FaceEvalFace[] = [
  // Ami: două numiri automate cu scor, încă în picioare (intervale diferite)
  { personId: 'a1', personName: 'Ami', similarity: 0.62 },
  { personId: 'a1', personName: 'Ami', similarity: 0.81 },
  // Ami: o numire automată fără scor (calea autoNameFaces)
  { personId: 'a1', personName: 'Ami', autoNamed: true },
  // Ami: o față numită de om
  { personId: 'a1', personName: 'Ami' },
  // Ami: o numire automată cu scor, corectată de om („Nu e Ami”)
  { personId: null, similarity: 0.58, notPersonIds: ['a1'] },
  // Ami: o numire automată fără scor, corectată de om
  { personId: null, autoNamed: true, notPersonIds: ['a1'] },
  // Ami: o sugestie refuzată (fața n-a fost numită niciodată)
  { personId: null, notPersonIds: ['a1'] },
  // Dan: o numire cu scor jos, în picioare + una corectată
  { personId: 'b1', personName: 'Dan', similarity: 0.47 },
  { personId: null, similarity: 0.44, notPersonIds: ['b1'] },
  // O față fără nume, cu similarity 0 („necunoscut” pe calea nativă): nu numără nicăieri
  { personId: null, similarity: 0 },
  // Ami numită din nou de om după o corecție veche: stă la numiri de om,
  // iar respingerea veche nu se mai numără (id === personId)
  { personId: 'a1', personName: 'Ami', similarity: 0, notPersonIds: ['a1'] }
];

describe('computeFaceEval', () => {
  it('calculează pe persoană numirile, corecturile și rata de eroare', () => {
    const r = computeFaceEval(FACES, PERSONS);
    const ami = r.persons.find(p => p.personId === 'a1')!;
    expect(ami.name).toBe('Ami');
    expect(ami.autoNamed).toBe(3);
    expect(ami.autoCorrected).toBe(2);
    expect(ami.rejected).toBe(1);
    expect(ami.humanNamed).toBe(2);
    expect(ami.errorRate).toBeCloseTo(0.4);

    const dan = r.persons.find(p => p.personId === 'b1')!;
    expect(dan.autoNamed).toBe(1);
    expect(dan.autoCorrected).toBe(1);
    expect(dan.rejected).toBe(0);
    expect(dan.humanNamed).toBe(0);
    expect(dan.errorRate).toBeCloseTo(0.5);
  });

  it('grupează numirile cu scor pe intervale de similaritate', () => {
    const r = computeFaceEval(FACES, PERSONS);
    expect(r.bands).toHaveLength(4);
    const [low, mid, high, top] = r.bands;
    expect([low.named, low.corrected, low.errorRate]).toEqual([0, 0, null]);
    expect([mid.min, mid.max]).toEqual([0.42, 0.56]);
    expect([mid.named, mid.corrected]).toEqual([1, 1]);
    expect(mid.errorRate).toBeCloseTo(0.5);
    expect([high.min, high.max]).toEqual([0.56, 0.7]);
    expect([high.named, high.corrected]).toEqual([1, 1]);
    expect(high.errorRate).toBeCloseTo(0.5);
    expect([top.min, top.max]).toEqual([0.7, null]);
    expect([top.named, top.corrected]).toEqual([1, 0]);
    expect(top.errorRate).toBe(0);
    // Numirile fără scor stau separat, nu în intervale
    expect([r.unscored.named, r.unscored.corrected]).toEqual([1, 1]);
    expect(r.unscored.errorRate).toBeCloseTo(0.5);
  });

  it('totalurile adună persoanele, iar pragul de date e cinstit', () => {
    const r = computeFaceEval(FACES, PERSONS);
    expect(r.totals.autoNamed).toBe(4);
    expect(r.totals.autoCorrected).toBe(3);
    expect(r.totals.rejected).toBe(1);
    expect(r.totals.humanNamed).toBe(2);
    expect(r.totals.errorRate).toBeCloseTo(3 / 7);
    // 7 numiri cu dovadă < pragul de 10: rata există, dar nu e „destul”
    expect(r.enoughData).toBe(false);

    const many: FaceEvalFace[] = Array.from({ length: 10 }, () => ({ personId: 'a1', personName: 'Ami', similarity: 0.6 }));
    const r2 = computeFaceEval(many, PERSONS);
    expect(r2.enoughData).toBe(true);
    expect(r2.totals.errorRate).toBe(0);
  });

  it('ia numele din personName pentru o persoană dispărută din lista de persoane', () => {
    const r = computeFaceEval([{ personId: 'x9', personName: 'Vecina', similarity: 0.9 }], []);
    expect(r.persons).toHaveLength(1);
    expect(r.persons[0].name).toBe('Vecina');
    expect(r.persons[0].autoNamed).toBe(1);
  });

  it('set gol: zero peste tot, fără eroare', () => {
    const r = computeFaceEval([], []);
    expect(r.persons).toEqual([]);
    expect(r.totals).toEqual({ autoNamed: 0, autoCorrected: 0, rejected: 0, humanNamed: 0, errorRate: null });
    expect(r.enoughData).toBe(false);
    expect(r.bands.every(b => b.named === 0 && b.corrected === 0 && b.errorRate === null)).toBe(true);

    const r2 = computeFaceEval([], PERSONS);
    expect(r2.persons).toHaveLength(2);
    expect(r2.persons.every(p => p.errorRate === null)).toBe(true);
  });
});
