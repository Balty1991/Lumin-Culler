import { describe, it, expect } from 'vitest';
import { buildWeeklyReport, cleanReports, weekKey } from './weeklyReport';
import type { PhotoView } from '../state/store';

const now = new Date(2026, 10, 11, 12).getTime();
const day = 86_400_000;
const base = { importedAt: 0, personNames: [], faceCount: 0, aiScore: 50, status: 'review', mediaUri: 'u', sizeBytes: 1_000_000 } as unknown as PhotoView;
// Seriile reale au amprenta pozei (dHash): fără ea nu se scoate nimic ca dublură.
const p = (id: string, extra: Partial<PhotoView>): PhotoView => ({ ...base, id, dHash: '00000000000000ff', capturedAt: now - day, ...extra } as PhotoView);

describe('curățenia săptămânii', () => {
  it('adună cadrele în plus din serii și cele de la „Nu azi”, din ultimele șapte zile', () => {
    const r = buildWeeklyReport([
      p('best', { groupId: 'g', status: 'selected' }),
      p('extra', { groupId: 'g' }),
      p('no', { status: 'rejected' }),
      p('single', {}),
      p('old', { status: 'rejected', capturedAt: now - 20 * day }),
      p('web', { status: 'rejected', mediaUri: undefined }),
      p('doc', { status: 'rejected', aside: 'document' })
    ], now);
    expect(r.photos.map(x => x.id).sort()).toEqual(['extra', 'no']);
    expect(r).toMatchObject({ extras: 1, rejected: 1, bytes: 2_000_000 });
  });
  it('nu scoate niciodată poza păstrată sau cea mai bună din serie', () => {
    const r = buildWeeklyReport([p('a', { groupId: 'g', aiScore: 90 }), p('b', { groupId: 'g', aiScore: 40 })], now);
    expect(r.photos.map(x => x.id)).toEqual(['b']);
  });
  it('săptămâna e aceeași de luni până duminică', () => {
    expect(weekKey(new Date(2026, 10, 9).getTime())).toBe(weekKey(new Date(2026, 10, 15).getTime()));
    expect(weekKey(new Date(2026, 10, 16).getTime())).not.toBe(weekKey(new Date(2026, 10, 15).getTime()));
  });
});

describe('curățenia zilei și a săptămânii', () => {
  const photos = [
    p('azi', { status: 'rejected', capturedAt: now - 3_600_000 }),
    p('ieri', { status: 'rejected', capturedAt: now - day }),
    p('alaltaieri', { status: 'rejected', capturedAt: now - 2 * day })
  ];
  it('nicio poză nu apare în ambele carduri cât e de făcut ziua', () => {
    const r = cleanReports(photos, now, false);
    expect(r.split).toBe(true);
    expect(r.daily.photos.map(x => x.id)).toEqual(['azi']);
    expect(r.weekly.photos.map(x => x.id).sort()).toEqual(['alaltaieri', 'ieri']);
  });
  it('după ce ziua e făcută, săptămâna le cuprinde pe toate', () => {
    const r = cleanReports(photos, now, true);
    expect(r.split).toBe(false);
    expect(r.weekly.photos).toHaveLength(3);
  });
});

import { trialDaysLeft } from './paywallMoment';
describe('sfârșitul probei gratuite', () => {
  const day = 86_400_000;
  const t0 = 1_800_000_000_000;
  const log = [{ at: t0, event: 'trial_started' as const, source: 'yearly' }];
  it('numără zilele rămase și tace după ce proba s-a terminat sau n-a existat', () => {
    expect(trialDaysLeft(t0 + 5.5 * day, log)).toBe(2);
    expect(trialDaysLeft(t0 + 6.5 * day, log)).toBe(1);
    expect(trialDaysLeft(t0 + 8 * day, log)).toBeNull();
    expect(trialDaysLeft(t0, [])).toBeNull();
  });
});

import { unlikeReference } from './faceIdentity';
describe('curățarea albumului unui om după o poză aleasă', () => {
  const ref = [1, 0, 0];
  const faces = new Map<string, number[][]>([
    ['aleasa', [[1, 0, 0]]],
    ['aceeasi', [[0.9, 0.3, 0]]],
    ['alta', [[0.1, 1, 0]]],
    ['amandoua', [[0, 1, 0], [0.95, 0.1, 0]]]
  ]);
  it('scoate doar pozele în care nicio față nu seamănă cu reperul', () => {
    expect(unlikeReference(ref, faces, 'aleasa')).toEqual(['alta']);
  });
});
