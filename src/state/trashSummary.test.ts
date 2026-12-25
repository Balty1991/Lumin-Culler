import { expect, it } from 'vitest';
import { trashSummary } from './trashSummary';

it('după coș se spune doar ce s-a întâmplat, fără zerouri', () => {
  expect(trashSummary('ro', { trashed: 1, protected: 0, aside: 0 })).toBe('Am mutat o poză în coș.');
  expect(trashSummary('ro', { trashed: 23, protected: 2, aside: 0 })).toBe('Am mutat 23 de poze în coș. Am lăsat 2 poze cu familia.');
  expect(trashSummary('en', { trashed: 0, protected: 1, aside: 0 })).not.toMatch(/\b0\b/);
});
