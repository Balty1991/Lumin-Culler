import { beforeEach, describe, expect, it } from 'vitest';
import { useStore, type PhotoView } from '../state/store';
import { firstLookOf, guessOutcome, pickGuessIds, rememberGuess, seriesEdge } from './lookData';
import { facePosition } from './FacePhoto';
import { shortReason } from './FirstLook';

const photo = (id: string, over: Partial<PhotoView> = {}): PhotoView => ({
  id, status: 'review', aiScore: 60, aiDecided: true, faceCount: 1, personNames: [], sceneTags: [], aiFactors: [],
  allEyesOpen: true, bestSmile: 0, sharpness: 80, sizeBytes: 2_000_000, dHash: 'aaaaaaaaaaaaaaaa', importedAt: 1, ...over
} as unknown as PhotoView);

describe('Prima privire: ce se arată', () => {
  it('cadrele în plus și spațiul numără doar dublurile adevărate, nu tot ce seamănă', () => {
    const look = firstLookOf([
      photo('best', { groupId: 'g', status: 'selected', aiScore: 90 }),
      photo('dup', { groupId: 'g' }),
      // Alt om în cadru: se vede în serie, dar nu e „în plus”.
      photo('alt', { groupId: 'g', faceCount: 3 })
    ]);
    expect(look.series).toHaveLength(1);
    expect(look.series[0].best.id).toBe('best');
    expect(look.series[0].others.map(p => p.id).sort()).toEqual(['alt', 'dup']);
    expect(look.extras.map(p => p.id)).toEqual(['dup']);
    expect(look.bytes).toBe(2_000_000);
  });

  it('fără oameni în galerie: seria cu câinele înaintea pizzei, iar câinele intră la cele mai bune', () => {
    const pizza = ['p1', 'p2', 'p3'].map((id, i) => photo(id, { groupId: 'pizza', faceCount: 0, sceneTags: ['Pizza'], status: i ? 'review' : 'selected' }));
    const rex = ['r1', 'r2'].map((id, i) => photo(id, { groupId: 'rex', faceCount: 0, sceneTags: ['Dog'], status: i ? 'review' : 'selected' }));
    const look = firstLookOf([...pizza, ...rex, photo('r3', { faceCount: 0, sceneTags: ['Dog'], status: 'selected' })]);
    expect(look.series[0].best.id).toBe('r1');
    expect(look.best.map(p => p.id).sort()).toEqual(['r1', 'r3']);
  });

  it('spune ce o deosebește de celelalte cadre, nu ce e adevărat la toată seria', () => {
    const best = photo('b', { faceCount: 4 });
    expect(seriesEdge(best, [photo('x', { faceCount: 4 })])).toBeNull();
    expect(seriesEdge(best, [photo('x', { faceCount: 4, allEyesOpen: false }), photo('y', { faceCount: 4 })])).toEqual({ kind: 'eyes', count: 1, all: false });
    expect(seriesEdge(best, [photo('x', { faceCount: 4, sharpness: 20 })])).toEqual({ kind: 'sharp', count: 1, all: true });
  });

  it('capturile și documentele nu intră în serii', () => {
    expect(firstLookOf([photo('a', { groupId: 'g', aside: 'screenshot' as never }), photo('b', { groupId: 'g', aside: 'screenshot' as never })]).series).toEqual([]);
  });

  it('motivul lung pierde ultimele părți întregi, nu se taie la mijloc', () => {
    const long = 'Are ochii deschiși, e clară, lumina e echilibrată, fără zone arse și privește drept spre aparat';
    expect(shortReason(long)).toBe('Are ochii deschiși, e clară, lumina e echilibrată.');
    expect(shortReason('E clară.')).toBe('E clară.');
  });
});

describe('Cele 6 alegeri', () => {
  beforeEach(() => localStorage.clear());
  const pool = [
    ...['k1', 'k2', 'k3', 'k4', 'k5'].map(id => photo(id, { status: 'selected', aiScore: 90 })),
    ...['d1', 'd2', 'd3', 'd4'].map(id => photo(id, { aiScore: 10 }))
  ];

  it('pe jumătate păstrate, pe jumătate scoase, și când refuzurile sunt ținute la „de văzut”', () => {
    const ids = pickGuessIds(pool);
    expect(ids).toHaveLength(6);
    expect(ids.filter(id => id.startsWith('k'))).toHaveLength(3);
  });

  it('o jumătate mică e completată de cealaltă; pozele hotărâte de om nu se mai întreabă', () => {
    expect(pickGuessIds([...pool.slice(0, 5), photo('d1', { aiScore: 10 })])).toHaveLength(6);
    expect(pickGuessIds(pool.map(p => ({ ...p, aiDecided: false })))).toEqual([]);
  });

  it('rezultatul se compară cu părerea de dinainte și numără doar ce a hotărât omul', () => {
    rememberGuess(pool, ['k1', 'd1', 'd2']);
    expect(guessOutcome(pool)).toBeNull();
    const after = pool.map(p => p.id === 'k1' ? { ...p, aiDecided: false }
      : p.id === 'd1' ? { ...p, aiDecided: false, status: 'selected' as const } : p);
    expect(guessOutcome(after)).toEqual({ hits: 1, total: 2 });
  });

  it('șase confirmate din șase rămân șase și după ce trei pleacă la coș; o anulare se scade', () => {
    const ids = pickGuessIds(pool);
    useStore.setState({ photos: pool });
    rememberGuess(pool, ids);
    const told = pool.map(p => (ids.includes(p.id) ? { ...p, aiDecided: false, status: p.id.startsWith('k') ? 'selected' as const : 'rejected' as const } : p));
    // Hotărâte în sortare, apoi mutate în coș înainte să se redeschidă ecranul cu rezultatul.
    useStore.setState({ photos: told });
    useStore.setState({ photos: told.filter(p => p.status !== 'rejected') });
    expect(guessOutcome(useStore.getState().photos)).toEqual({ hits: 6, total: 6 });
    useStore.setState({ photos: told.filter(p => p.status !== 'rejected').map(p => (p.id === ids[0] ? pool.find(x => x.id === p.id)! : p)) });
    expect(guessOutcome(useStore.getState().photos)).toEqual({ hits: 5, total: 5 });
  });
});

describe('poza așezată după fețe', () => {
  const img = { w: 900, h: 1200 }, frame = { w: 360, h: 300 };
  const top = (y: number) => (480 - 300) * (y / 100);
  it('fețele de sus rămân întregi, deasupra textului', () => {
    const p = facePosition([[.2, .1, .2, .15], [.6, .12, .2, .15]], img, frame, .6)!;
    expect(top(p.y)).toBeLessThanOrEqual(.1 * 480);
    expect(.27 * 480 - top(p.y)).toBeLessThanOrEqual(300 * .6);
  });
  it('fețele de jos coboară cadrul', () => {
    const p = facePosition([[.4, .7, .2, .15]], img, frame, .6)!;
    expect(p.y).toBe(100);
  });
  it('fără fețe, poziția obișnuită', () => {
    expect(facePosition([], img, frame, .6)).toBeNull();
  });
});
