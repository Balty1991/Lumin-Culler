import { beforeEach, describe, expect, it } from 'vitest';
import { forgetKept, markKept, readKept } from './persistentKeep';

describe('cruțările din foile de curățenie supraviețuiesc unei aplicații omorâte (val 15, C-23)', () => {
  beforeEach(() => localStorage.clear());
  it('o atingere se scrie imediat și se regăsește la redeschiderea aceleiași liste', () => {
    markKept('a', true); markKept('b', true); markKept('b', false);
    expect([...readKept(['a', 'b', 'c'])]).toEqual(['a']);
  });
  it('confirmarea sau anularea uită doar pozele acelei liste', () => {
    markKept('a', true); markKept('z', true);
    forgetKept(['a', 'b']);
    expect([...readKept(['a', 'z'])]).toEqual(['z']);
  });
});
