import { describe, expect, it } from 'vitest';
import { hasLife } from './life';
describe('viață în poză', () => {
  it('copilul din spate și omul de departe contează, chiar fără față găsită', () => {
    expect(hasLife({ faceCount: 0, sceneTags: ['Child', 'snow'] })).toBe(true);
    expect(hasLife({ faceCount: 0, contentNotes: ['peopleFar'] })).toBe(true);
    expect(hasLife({ faceCount: 0, sceneTags: ['big dog'] })).toBe(true);
    expect(hasLife({ faceCount: 0, sceneTags: ['mountain', 'food'] })).toBe(false);
  });
});
