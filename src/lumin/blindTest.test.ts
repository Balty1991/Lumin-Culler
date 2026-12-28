import { beforeEach, describe, expect, it } from 'vitest';
import { markAsked, openMistakes, readMistakes } from '../core/learning/mistakes';
import { tasteWeight } from '../core/learning/reasons';
import type { PhotoView } from '../state/store';
import { BLIND_SIZE, blindPool, blindResult, blindSample, lastBlind, readBlind, saveBlind } from './blindTest';
import { recordTwinDecision } from './twin';

const p = (id: string, status: string, o: Partial<PhotoView> = {}) => ({ id, status, aiDecided: true, aiScore: 50, importedAt: 1, rating: 0, ...o }) as unknown as PhotoView;
const many = (n: number, status: string, o: Partial<PhotoView> = {}) => Array.from({ length: n }, (_, i) => p(`${status}${o.aiScore ?? ''}-${i}`, status, o));

beforeEach(() => localStorage.clear());

describe('proba oarbă', () => {
  it('ia doar poze nehotărâte de om, cu părerea AI-ului de dinainte', () => {
    const pool = blindPool([p('k', 'selected'), p('d', 'rejected'), p('sus', 'review', { aiScore: 60 }), p('jos', 'review', { aiScore: 40 }),
      p('a-omului', 'selected', { aiDecided: false }), p('necitita', 'pending'), p('captura', 'review', { aside: 'screenshot' } as never),
      p('fețe', 'review', { facesPending: true }), p('stele', 'review', { rating: 4 }), p('dublura', 'rejected', { groupId: 'g' }), p('aleasa', 'selected', { groupId: 'g' })]);
    expect(pool).toEqual([
      { id: 'k', aiKeep: true, firm: true }, { id: 'd', aiKeep: false, firm: true }, { id: 'sus', aiKeep: true, firm: false },
      { id: 'jos', aiKeep: false, firm: false }, { id: 'aleasa', aiKeep: true, firm: true }]);
  });
  it('o alegere veche a omului, de dinainte să notăm cine a ales, nu trece drept părerea AI-ului', () => {
    expect(blindPool([p('vechi-păstrată', 'selected', { aiDecided: undefined }), p('vechi-scoasă', 'rejected', { aiDecided: undefined }),
      p('nehotărâtă', 'review', { aiDecided: undefined })]).map(x => x.id)).toEqual(['nehotărâtă']);
  });
  it('la nesigure, părerea AI-ului e nota împreună cu gustul, unde există', () => {
    const pool = blindPool([p('a', 'review', { aiScore: 60, tasteP: 0.4 }), p('b', 'review', { aiScore: 40, tasteP: 0.6 }), p('c', 'review', { aiScore: 60 })]);
    expect(pool.map(x => x.aiKeep)).toEqual([false, true, true]);
  });
  it('20 de poze diferite, cu cel puțin 6 din fiecare părere; sub 10, nicio probă', () => {
    const got = blindSample([...many(200, 'selected'), ...many(8, 'rejected')]);
    expect(new Set(got.map(x => x.id)).size).toBe(BLIND_SIZE);
    expect(got.filter(x => !x.aiKeep).length).toBeGreaterThanOrEqual(6);
    expect(blindSample(many(9, 'selected'))).toEqual([]);
    expect(blindSample(many(12, 'selected'))).toHaveLength(12);
  });
  it('numără la fel, separat unde era sigur; „Înapoi” înlocuiește rezultatul', () => {
    const items = [{ id: 'a', aiKeep: true, firm: true }, { id: 'b', aiKeep: false, firm: true }, { id: 'c', aiKeep: true, firm: false }];
    const r = blindResult(items, [true, true, true], 5);
    expect(r).toEqual({ at: 5, total: 3, hits: 2, firm: 2, firmHits: 1 });
    saveBlind(r); saveBlind({ ...r, hits: 3 });
    expect(readBlind()).toHaveLength(1);
    expect(lastBlind()?.hits).toBe(3);
  });
});

describe('greșelile', () => {
  it('se notează doar dezacordurile, cele mai mari întâi; „Înapoi” și întrebarea pusă le scot', () => {
    recordTwinDecision(true, false, { id: 'mică', score: 55 });
    recordTwinDecision(false, true, { id: 'mare', score: 12 });
    recordTwinDecision(true, true, { id: 'bine', score: 90 });
    recordTwinDecision(true, false, { id: 'întoarsă', score: 95 });
    expect(readMistakes().map(m => m.id)).toEqual(['mică', 'mare', 'întoarsă']);
    const photos = [p('mică', 'rejected', { aiDecided: false }), p('mare', 'selected', { aiDecided: false }), p('întoarsă', 'selected', { aiDecided: false })];
    expect(openMistakes(photos).map(m => m.id)).toEqual(['mare', 'mică']);
    markAsked(['mare']);
    expect(openMistakes(photos).map(m => m.id)).toEqual(['mică']);
    expect(openMistakes(photos, Date.now() + 1)).toEqual([]);
  });
  it('un motiv despre calitate nu strică gustul, unul despre subiect cântărește dublu', () => {
    expect([undefined, 'blurry', 'better', 'notMemory', 'person'].map(r => tasteWeight(r as never))).toEqual([1, 0, 0, 2, 2]);
  });
});
