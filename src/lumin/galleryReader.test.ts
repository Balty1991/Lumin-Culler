import { describe, it, expect } from 'vitest';
import { chunkSizeAt, readerPace } from './galleryReader';

describe('pachetele cititorului de galerie', () => {
  it('primele două pachete dau cel mult 40 de poze, pentru pauza de antrenament', () => {
    for (const chunk of [24, 40, 64]) {
      const first = chunkSizeAt(0, chunk);
      const second = chunkSizeAt(first, chunk);
      expect(first).toBe(8);
      expect(first + second).toBeGreaterThanOrEqual(30);
      expect(first + second).toBeLessThanOrEqual(40);
    }
  });
  it('după pauză, pachetele au mărimea telefonului', () => {
    expect(chunkSizeAt(40, 64)).toBe(64);
    expect(chunkSizeAt(32, 24)).toBe(24);
  });
});

describe('ritmul citirii', () => {
  it('viteză maximă cu ecranul nefolosit, și fără încărcător', () => {
    expect(readerPace({ charging: true, visible: false, active: false })).toBe('full');
    expect(readerPace({ charging: true, visible: true, active: false })).toBe('full');
    expect(readerPace({ charging: true, visible: true, active: true })).toBe('gentle');
    expect(readerPace({ charging: false, visible: false, active: false })).toBe('full');
  });
});

import { oldPhoneMode } from './galleryReader';
describe('oldPhoneMode', () => {
  it('telefoanele cu 2 GB sau galeriile uriașe citesc restul doar la încărcat', () => {
    expect(oldPhoneMode(2, 500)).toBe(true);
    expect(oldPhoneMode(8, 12_000)).toBe(true);
    expect(oldPhoneMode(4, 3_000)).toBe(false);
  });
});

import { noteChunkOutcome, MAX_FAILED_ATTEMPTS } from './galleryReader';
describe('jurnalul încercărilor eșuate (Muse val 2, S8-3)', () => {
  it('o poză care n-a intrat de două ori e sărită; cele intrate sunt uitate', () => {
    localStorage.clear();
    expect(noteChunkOutcome(['a', 'b', 'c'], new Set(['a']))).toEqual([]);
    expect(MAX_FAILED_ATTEMPTS).toBe(2);
    expect(noteChunkOutcome(['b', 'c'], new Set(['c']))).toEqual(['b']);
    const skipped = JSON.parse(localStorage.getItem('lumin-gallery-read-skipped.v2') ?? '[]');
    expect(skipped).toEqual(['b']);
    const attempts = JSON.parse(localStorage.getItem('lumin-gallery-read-attempts.v1') ?? '{}');
    expect(attempts).toEqual({ b: 2 });
  });
});

import { worthPausing } from './galleryReader';
it('nu se oprește pentru antrenament când mai are câteva poze de citit', () => {
  expect(worthPausing(4)).toBe(false);
  expect(worthPausing(500)).toBe(true);
});
