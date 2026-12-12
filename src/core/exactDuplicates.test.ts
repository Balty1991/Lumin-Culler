import { describe, it, expect } from 'vitest';
import {
  findExactDuplicates, summariseDuplicates, allDuplicateIds,
  duplicateCertainty, identicalDuplicateSets, type DuplicateCandidate
} from './exactDuplicates';

const p = (id: string, over: Partial<DuplicateCandidate> = {}): DuplicateCandidate => ({
  id, dHash: 'aaaa', sizeBytes: 1000, fileName: id + '.jpg', importedAt: 100, status: 'pending', ...over
});

describe('findExactDuplicates', () => {
  it('nu vede duplicate acolo unde nu sunt', () => {
    expect(findExactDuplicates([p('a'), p('b', { dHash: 'bbbb' })])).toEqual([]);
  });

  it('aceeasi amprenta si aceeasi dimensiune = aceeasi poza', () => {
    const sets = findExactDuplicates([p('a'), p('b')]);
    expect(sets).toHaveLength(1);
    expect(sets[0].duplicateIds).toEqual(['b']);
  });

  it('aceeasi amprenta dar alta dimensiune NU e copie — e alta versiune', () => {
    // acelasi cadru re-comprimat (WhatsApp) e o poza diferita ca fisier: o
    // propunem prin gruparea de serii, nu ca stergere sigura
    expect(findExactDuplicates([p('a'), p('b', { sizeBytes: 240 })])).toEqual([]);
  });

  it('pozele fara dimensiune cunoscuta nu intra niciodata in perechi', () => {
    expect(findExactDuplicates([p('a', { sizeBytes: undefined }), p('b', { sizeBytes: undefined })])).toEqual([]);
    expect(findExactDuplicates([p('a', { sizeBytes: 0 }), p('b')])).toEqual([]);
  });

  it('pastreaza copia pe care utilizatorul a pastrat-o deja', () => {
    const sets = findExactDuplicates([
      p('veche', { importedAt: 1 }),
      p('aleasa-de-mine', { importedAt: 900, status: 'selected' })
    ]);
    expect(sets[0].keepId).toBe('aleasa-de-mine');
  });

  it('fara nicio decizie, pastreaza cea mai veche — originalul, nu copia', () => {
    const sets = findExactDuplicates([
      p('copia', { capturedAt: 5000 }),
      p('originalul', { capturedAt: 1000 })
    ]);
    expect(sets[0].keepId).toBe('originalul');
    expect(sets[0].duplicateIds).toEqual(['copia']);
  });

  it('nu pastreaza copia respinsa in locul celei bune', () => {
    // O copie e deja la „Nu pastrez", alta e inca in galerie: ramane cea din
    // galerie. Inainte, cea mai veche castiga indiferent de verdict, deci se
    // propunea stergerea copiei bune, iar cea respinsa pleca oricum la
    // curatenie — omul ramanea fara poza.
    const sets = findExactDuplicates([
      p('respinsa', { status: 'rejected', capturedAt: 1000 }),
      p('buna', { status: 'pending', capturedAt: 2000 })
    ]);
    expect(sets[0].keepId).toBe('buna');
    expect(sets[0].duplicateIds).toEqual(['respinsa']);
  });

  it('cade pe data importului cand nu se stie ora capturii', () => {
    const sets = findExactDuplicates([p('a', { importedAt: 50 }), p('b', { importedAt: 10 })]);
    expect(sets[0].keepId).toBe('b');
  });

  it('socoteste locul eliberat, nu spatiul total', () => {
    // trei copii de 1000 => se elibereaza 2000, nu 3000
    const sets = findExactDuplicates([p('a'), p('b'), p('c')]);
    expect(sets[0].wastedBytes).toBe(2000);
    expect(sets[0].duplicateIds).toHaveLength(2);
  });

  it('grupurile care elibereaza cel mai mult loc vin primele', () => {
    const sets = findExactDuplicates([
      p('mic-1', { dHash: 'm', sizeBytes: 10 }), p('mic-2', { dHash: 'm', sizeBytes: 10 }),
      p('mare-1', { dHash: 'M', sizeBytes: 9000 }), p('mare-2', { dHash: 'M', sizeBytes: 9000 })
    ]);
    expect(sets[0].duplicateIds[0]).toBe('mare-2');
  });

  it('rezultatul nu depinde de ordinea in care primeste pozele', () => {
    const input = [p('a'), p('b'), p('c')];
    expect(findExactDuplicates([...input].reverse())).toEqual(findExactDuplicates(input));
  });

  it('rezuma peste toate grupurile', () => {
    const sets = findExactDuplicates([
      p('a'), p('b'), p('c'),
      p('x', { dHash: 'x', sizeBytes: 500 }), p('y', { dHash: 'x', sizeBytes: 500 })
    ]);
    expect(summariseDuplicates(sets)).toEqual({ sets: 2, duplicates: 3, wastedBytes: 2500 });
    expect(allDuplicateIds(sets).sort()).toEqual(['b', 'c', 'y']);
  });

  it('rezumatul unei biblioteci curate e zero peste tot', () => {
    expect(summariseDuplicates([])).toEqual({ sets: 0, duplicates: 0, wastedBytes: 0 });
  });

  describe('cu amprente SHA-256', () => {
    it('aceeasi amprenta = copie, cu cheia pe amprenta', () => {
      const sets = findExactDuplicates([p('a', { sha256: 'h1' }), p('b', { sha256: 'h1' })]);
      expect(sets).toHaveLength(1);
      expect(sets[0].key).toBe('sha256:h1');
      expect(sets[0].duplicateIds).toEqual(['b']);
    });

    it('amprente DIFERITE sub acelasi dHash + dimensiune = poze diferite, dovedit — nu se propun', () => {
      // exact cazul in care regula veche ar fi gresit: aceeasi amprenta
      // perceptuala si aceeasi dimensiune, dar fisiere diferite
      expect(findExactDuplicates([p('a', { sha256: 'h1' }), p('b', { sha256: 'h2' })])).toEqual([]);
    });

    it('o poza cu amprenta nu se amesteca cu una fara: necunoscutul nu se afirma', () => {
      expect(findExactDuplicates([p('a', { sha256: 'h1' }), p('b')])).toEqual([]);
    });

    it('grup mixt: perechea cu amprenta si perechea fara formeaza seturi separate', () => {
      const sets = findExactDuplicates([
        p('a', { sha256: 'h1' }), p('b', { sha256: 'h1' }),
        p('c'), p('d')
      ]);
      expect(sets).toHaveLength(2);
      expect(sets.map(s => s.key).sort()).toEqual(['aaaa:1000', 'sha256:h1']);
      expect(allDuplicateIds(sets).sort()).toEqual(['b', 'd']);
    });

    it('trei cu aceeasi amprenta si una cu alta: setul e doar din cele trei', () => {
      const sets = findExactDuplicates([
        p('a', { sha256: 'h1' }), p('b', { sha256: 'h1' }), p('c', { sha256: 'h1' }),
        p('z', { sha256: 'h9' })
      ]);
      expect(sets).toHaveLength(1);
      expect(sets[0].duplicateIds.sort()).toEqual(['b', 'c']);
    });
  });
});

describe('niveluri de certitudine', () => {
  it('amprenta SHA-256 egala pe tot grupul = „identical"', () => {
    const input = [p('a', { sha256: 'h1' }), p('b', { sha256: 'h1' }), p('c', { sha256: 'h1' })];
    const sets = findExactDuplicates(input);
    expect(sets).toHaveLength(1);
    expect(duplicateCertainty(sets[0], input)).toBe('identical');
  });

  it('gruparea veche (dHash + dimensiune, fara amprenta) = „sameImage", NU „identical"', () => {
    // Aici sta regula de produs: fara dovada SHA-256 nu afirmam identitate
    // de fisier, chiar daca amprenta perceptuala si dimensiunea coincid.
    const input = [p('a'), p('b')];
    const sets = findExactDuplicates(input);
    expect(duplicateCertainty(sets[0], input)).toBe('sameImage');
  });

  it('un membru cu alt dHash decat poza pastrata = „near" (grup construit de mana)', () => {
    const input = [p('a'), p('b', { dHash: 'bbbb' })];
    const set = { key: 'manual', keepId: 'a', duplicateIds: ['b'], wastedBytes: 1000 };
    expect(duplicateCertainty(set, input)).toBe('near');
  });

  it('un membru care lipseste din candidati trage nivelul la „near"', () => {
    const input = [p('a', { sha256: 'h1' }), p('b', { sha256: 'h1' })];
    const sets = findExactDuplicates(input);
    // „b" nu e in lista primita: nu putem dovedi nimic despre el.
    expect(duplicateCertainty(sets[0], [input[0]])).toBe('near');
  });

  it('filtrul „doar identice" lasa numai grupul cu amprenta', () => {
    const input = [
      p('a', { sha256: 'h1' }), p('b', { sha256: 'h1' }),
      p('c', { dHash: 'cccc' }), p('d', { dHash: 'cccc' })
    ];
    const sets = findExactDuplicates(input);
    expect(sets).toHaveLength(2);
    const only = identicalDuplicateSets(sets, input);
    expect(only).toHaveLength(1);
    expect(only[0].key).toBe('sha256:h1');
    expect(allDuplicateIds(only)).toEqual(['b']);
  });

  it('un grup „aproape identic" NU trece filtrul pentru curatenia dintr-o atingere', () => {
    const input = [p('a'), p('b', { dHash: 'bbbb' })];
    const nearSet = { key: 'manual', keepId: 'a', duplicateIds: ['b'], wastedBytes: 1000 };
    expect(identicalDuplicateSets([nearSet], input)).toEqual([]);
  });
});
