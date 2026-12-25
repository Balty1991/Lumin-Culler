import { expect, it } from 'vitest';
import { seenChips } from './seenChips';

it('fără dubluri și fără cuvinte abstracte pe ecranul de citire', () => {
  // Raportat: „2 fețe · zâmbet · zâmbet · interacțiune” la târgul de Crăciun.
  expect(seenChips({ sceneTags: ['Smile', 'Interaction', 'Fun', 'Event'] }, 'ro', ['zâmbet'])).toEqual([]);
  expect(seenChips({ sceneTags: ['Smile', 'Interaction', 'Snow', 'child'] }, 'ro', ['zâmbet'])).toEqual(['zăpadă', 'copil']);
  // Două etichete cu aceeași traducere, sau cu altă literă mare, se spun o dată.
  expect(seenChips({ sceneTags: ['Snow', 'snow', 'Pizza'] }, 'ro', [])).toEqual(['zăpadă', 'pizza']);
  expect(seenChips({ sceneTags: ['smile', 'Pizza'] }, 'en', ['smile'])).toEqual(['Pizza']);
});
