import { describe, expect, it } from 'vitest';
import { seriesPhotoIds, type SeriesPhotoRef } from './journalSeries';

/** O serie de 4 cadre: 'b' e păstratul, restul retrogradate. Momentele sunt
 *  date amestecat intenționat — ordinea trebuie să iasă din capturedAt,
 *  nu din ordinea listei primite. */
const photos: SeriesPhotoRef[] = [
  { id: 'c', groupId: 'g1', capturedAt: 3_000 },
  { id: 'a', groupId: 'g1', capturedAt: 1_000 },
  { id: 'b', groupId: 'g1', capturedAt: 2_000 },
  { id: 'd', groupId: 'g1', capturedAt: 4_000 },
  { id: 'x', groupId: 'g2', capturedAt: 1_500 },
  { id: 'y', capturedAt: 500 }
];

describe('seriesPhotoIds', () => {
  it('serie cu un păstrat și N retrogradate: păstratul primul, restul în ordinea captării', () => {
    expect(seriesPhotoIds({ kind: 'series', photoId: 'b' }, photos)).toEqual(['b', 'a', 'c', 'd']);
  });

  it('nu amestecă alte grupuri și nici pozele fără grup', () => {
    const ids = seriesPhotoIds({ kind: 'series', photoId: 'b' }, photos);
    expect(ids).not.toContain('x');
    expect(ids).not.toContain('y');
  });

  it('intrare non-series: rezultat gol, fără efect', () => {
    expect(seriesPhotoIds({ kind: 'redecide', photoId: 'b' }, photos)).toEqual([]);
  });

  it('serie cu un singur cadru: doar păstratul', () => {
    const single: SeriesPhotoRef[] = [{ id: 's', groupId: 'g9', capturedAt: 1_000 }];
    expect(seriesPhotoIds({ kind: 'series', photoId: 's' }, single)).toEqual(['s']);
  });

  it('păstrat fără groupId (poză de dinaintea grupării): doar păstratul, ca azi', () => {
    expect(seriesPhotoIds({ kind: 'series', photoId: 'y' }, photos)).toEqual(['y']);
  });

  it('păstratul lipsește din sursă: rezultat gol', () => {
    expect(seriesPhotoIds({ kind: 'series', photoId: 'nu-exista' }, photos)).toEqual([]);
  });

  it('faptă series fără poză păstrată: rezultat gol', () => {
    expect(seriesPhotoIds({ kind: 'series' }, photos)).toEqual([]);
  });

  it('membrii fără capturedAt merg la urmă, stabil după id', () => {
    const partial: SeriesPhotoRef[] = [
      { id: 'k', groupId: 'g', capturedAt: 1_000 },
      { id: 'z', groupId: 'g' },
      { id: 'm', groupId: 'g' }
    ];
    expect(seriesPhotoIds({ kind: 'series', photoId: 'k' }, partial)).toEqual(['k', 'm', 'z']);
  });
});
