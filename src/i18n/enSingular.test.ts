import { expect, it } from 'vitest';
import { t } from './index';

it('engleza la 1: „1 photo”, nu „1 photos”', () => {
  expect(t('en', 'lx.brain.photos', { count: 1 })).toBe('1 photo');
  expect(t('en', 'lx.brain.photos', { count: 2 })).toBe('2 photos');
});
