import { describe, expect, it } from 'vitest';
import { mergeCaptionTags, tagsFromCaption } from './captionTags';
import { isMoment } from './momentKind';

describe('ce citește Florence-2, întors în etichete', () => {
  it('copiii în costume populare cu Moș Crăciun', () => {
    const t = tagsFromCaption('A group of children in traditional costumes sitting with Santa Claus next to a nativity scene.');
    expect(t).toEqual(expect.arrayContaining(['child', 'santa', 'christmas', 'folk costume']));
  });
  it('nimic ghicit: o stradă goală nu primește oameni', () => {
    expect(tagsFromCaption('An empty street with parked cars.')).toEqual([]);
    expect(tagsFromCaption('')).toEqual([]);
  });
  it('fără dubluri peste etichetele existente', () => {
    expect(mergeCaptionTags(['child', 'room'], 'two kids at a birthday party')).toEqual(['child', 'room', 'birthday', 'party']);
  });
  it('copiii cu Moș Crăciun devin un moment', () => {
    const sceneTags = mergeCaptionTags([], 'children with santa claus');
    expect(isMoment({ faceCount: 3, bestSmile: 0.2, sceneTags })).toBe(true);
  });
});
