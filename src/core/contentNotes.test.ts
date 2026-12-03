import { describe, expect, it } from 'vitest';
import { contentNotesOf } from './contentNotes';

const face = (o: Partial<{ box: [number, number, number, number]; faceScore: number; eyeContact: number; smile: number }> = {}) =>
  ({ box: [0.4, 0.2, 0.2, 0.25] as [number, number, number, number], faceScore: 0.9, ...o });

describe('motive din conținut', () => {
  it('privirea în altă parte și omul departe', () => {
    const n = contentNotesOf({ faces: [face({ box: [0.4, 0.3, 0.05, 0.06], eyeContact: 0.1 })], faceCount: 1, bestSmile: 0.05 });
    expect(n).toContain('lookingAway');
    expect(n).toContain('smallSubject');
  });
  it('fața slab detectată (fular, glugă) = „fața nu se vede”', () => {
    expect(contentNotesOf({ faces: [face({ faceScore: 0.3 })], faceCount: 1 })).toContain('faceHidden');
  });
  it('portret bun: privește spre aparat, de aproape, zâmbește', () => {
    const n = contentNotesOf({ faces: [face({ box: [0.3, 0.2, 0.3, 0.3], eyeContact: 0.8 })], faceCount: 1, bestSmile: 0.8 });
    expect(n).toEqual(expect.arrayContaining(['lookingAtCamera', 'closeUp', 'smiling']));
    expect(n).not.toContain('lookingAway');
  });
});
