import { beforeEach, describe, expect, it } from 'vitest';
import {
  addPilotToday, forgetPilotVerdict, noteProven, PILOT_CHECKS, pilotRulesFrom, pilotSample, pilotToday, planLife, planProven, planUnsure, provenPaused,
  readPilotLog, recordPilotVerdicts, resetProven, samePeople, type PilotPhoto, type PilotRow, type PilotVerdict
} from './pilot';

const p = (id: string, o: Partial<PilotPhoto> = {}): PilotPhoto => ({ id, status: 'review', aiScore: 50, importedAt: 1, faceCount: 0, sceneTags: [], personNames: [], groupId: 'g', aiDecided: true, ...o });
const H = '00ff00ff00ff00ff', NEAR = '00ff00ff00ff00fe', FAR = 'ff00ff00ff00ff00';
const rows = (r: Record<string, PilotRow>) => new Map(Object.entries(r));
const none = new Set<string>();
const ids = (l: { id: string }[]) => l.map(x => x.id);

describe('etapa A: dovada e pe poză', () => {
  const kept = p('K', { status: 'selected', faceCount: 1, personNames: ['Mia'] });
  const plan = (loser: PilotPhoto, k = kept, hash = NEAR, skip = none) => planProven([k, loser], rows({ K: { dHash: H }, [loser.id]: { dHash: hash } }), skip);

  it('scoate dublura unei poze păstrate, cu aceiași oameni, și spune lângă care', () => {
    expect(plan(p('d', { faceCount: 1, personNames: ['Mia'] }))).toEqual([{ id: 'd', to: 'rejected', why: 'dup', keptId: 'K' }]);
    expect(ids(plan(p('fără-oameni')))).toEqual(['fără-oameni']);
  });
  it('un om în plus sau alt om: nu se atinge', () => {
    expect(plan(p('d', { faceCount: 2, personNames: ['Mia'] }))).toEqual([]);
    expect(plan(p('d', { faceCount: 1, personNames: ['Luca'] }))).toEqual([]);
  });
  it('copilul văzut din spate, omul de departe și animalul nu se pot dovedi: rămân', () => {
    expect(plan(p('spate', { sceneTags: ['Child', 'snow'] }))).toEqual([]);
    expect(plan(p('departe', { contentNotes: ['peopleFar'] }))).toEqual([]);
    expect(plan(p('pisica', { faceCount: 1, sceneTags: ['cat'] }))).toEqual([]);
    expect(plan(p('Rex', { petNames: ['Rex'] }))).toEqual([]);
    expect(samePeople(p('spate', { sceneTags: ['child'] }), p('K', { sceneTags: ['child'] }))).toBe(false);
  });
  it('fețe necăutate, la dublură sau la cea păstrată: nu se atinge', () => {
    expect(plan(p('d', { facesPending: true }))).toEqual([]);
    expect(plan(p('d'), { ...kept, facesPending: true })).toEqual([]);
  });
  it('fără poză păstrată lângă ea, fără amprentă apropiată sau hotărâtă de om: nu se atinge', () => {
    expect(plan(p('d'), { ...kept, status: 'review' })).toEqual([]);
    expect(plan(p('d'), kept, FAR)).toEqual([]);
    expect(plan(p('d', { aiDecided: false }))).toEqual([]);
    expect(plan(p('d', { rating: 4 }))).toEqual([]);
    expect(plan(p('d'), kept, NEAR, new Set(['d']))).toEqual([]);
    expect(planProven([kept, p('d')], rows({ K: {}, d: {} }), none)).toEqual([]);
  });
  it('copii identice: pleacă doar cu fișierul dovedit identic, indiferent cine e în ea; una rămâne', () => {
    const a = p('a', { groupId: undefined, sizeBytes: 9, capturedAt: 1, sceneTags: ['child'] }), b = p('b', { groupId: undefined, sizeBytes: 9, capturedAt: 2, sceneTags: ['child'] });
    const same = { dHash: H, sha256: 'x' };
    expect(planProven([a, b], rows({ a: same, b: same }), none)).toEqual([{ id: 'b', to: 'rejected', why: 'copy', keptId: 'a' }]);
    expect(planProven([a, b], rows({ a: { dHash: H }, b: { dHash: H } }), none)).toEqual([]);
    // Lângă o poză păstrată, copia poate fi chiar albumul făcut de aplicație.
    expect(planProven([{ ...a, status: 'selected', groupId: 'g' }, { ...b, groupId: 'g', sceneTags: [] }], rows({ a: same, b: same }), none)).toEqual([]);
  });
});

/** n păreri pe o parte, de la capăt spre mijloc; `wrong` = pozițiile unde omul a ales altfel. */
const side = (up: boolean, n: number, wrong: number[] = []): PilotVerdict[] => Array.from({ length: n }, (_, i) => ({
  id: `${up ? 'u' : 'd'}${i}`, at: 1, via: 'check', score: up ? 64 - i : 36 + i, keep: wrong.includes(i) ? !up : up
}));

describe('etapa B: pragurile din verificări', () => {
  it('sub 15 verificări nu se deschide nicio parte', () => {
    const r = pilotRulesFrom([...side(true, 7), ...side(false, 7)]);
    expect(r).toMatchObject({ missing: 1, ready: false });
    expect([r.keep.at, r.drop.at]).toEqual([null, null]);
  });
  it('cu acord pe ambele părți, fiecare prag e la ultima notă verificată', () => {
    const r = pilotRulesFrom([...side(true, 8), ...side(false, 7)]);
    expect(r).toMatchObject({ missing: 0, ready: true, keep: { at: 57, proof: { hits: 8, of: 8 } }, drop: { at: 42 } });
  });
  it('partea fără destulă dovadă rămâne la om, cealaltă merge', () => {
    const r = pilotRulesFrom([...side(true, 11), ...side(false, 5)]);
    expect(r.keep.at).toBe(54);
    expect(r.drop.at).toBeNull();
    const s = pilotRulesFrom([...side(true, 8, [1, 3, 5]), ...side(false, 8)]);
    expect(s.keep.at).toBeNull();
    expect(s.drop.at).toBe(43);
  });
  it('pragul se oprește înainte de locul unde acordul se strică', () => {
    // Primele 8 la fel, următoarele trei pe dos: 8 din 11 ar fi sub 85%.
    expect(pilotRulesFrom([...side(true, 11, [8, 9, 10]), ...side(false, 7)]).keep.at).toBe(57);
    // 20 din 23 trece de 85%, dar chiar lângă prag alege altfel: nu coboară acolo.
    expect(pilotRulesFrom([...side(true, 23, [20, 21, 22]).map((e, i) => ({ ...e, score: 90 - i }))]).keep.at).toBe(71);
  });
  it('anularea unui lot e dezacord: închide partea lui, dar nu ține loc de verificare', () => {
    const ok = [...side(true, 8), ...side(false, 8)];
    const undone = Array.from({ length: 3 }, (_, i) => ({ id: `x${i}`, at: 2, via: 'undo' as const, score: 36.5 + i, keep: true }));
    expect(pilotRulesFrom(ok).drop.at).toBe(43);
    expect(pilotRulesFrom([...ok, ...undone]).drop.at).toBeNull();
    expect(pilotRulesFrom([...ok, ...undone]).keep.at).toBe(57);
    expect(pilotRulesFrom([...side(true, 7), ...side(false, 7), ...undone]).missing).toBe(1);
  });
  it('hotărăște în ambele sensuri, mijlocul rămâne; oameni și animale niciodată', () => {
    const rules = pilotRulesFrom([...side(true, 8), ...side(false, 8)]);
    const plan = planUnsure([
      p('sus', { aiScore: 60 }), p('mijloc', { aiScore: 50 }), p('jos', { aiScore: 38 }),
      p('copil', { aiScore: 36, sceneTags: ['child'] }), p('caine', { aiScore: 36, sceneTags: ['dog'] }), p('fata', { aiScore: 64, faceCount: 1 }),
      p('necitita', { aiScore: 36, facesPending: true }), p('a-omului', { aiScore: 36, aiDecided: false })
    ], rules, none);
    expect(plan.map(k => [k.id, k.to])).toEqual([['sus', 'selected'], ['jos', 'rejected']]);
    expect(plan[0]).toMatchObject({ why: 'keep', hits: 8, of: 8 });
  });
  it('o notă coborâtă doar de o bifă lipsă la „Ce păstrezi de obicei?” nu scoate poza; una slabă și fără ea, da', () => {
    const rules = pilotRulesFrom([...side(true, 8), ...side(false, 8)]);
    const said = [{ feature: 'said', contribution: -2.5 }];
    expect(ids(planUnsure([p('bifa', { aiScore: 30, aiFactors: said }), p('slaba', { aiScore: 3, aiFactors: said }), p('jos', { aiScore: 30 })], rules, none))).toEqual(['slaba', 'jos']);
  });
});

describe('cei dragi: doar păstrați, cu dovada lor', () => {
  const life = (n: number, wrong: number[] = []) => side(true, n, wrong).map(e => ({ ...e, id: `l${e.id}`, life: true }));
  it('cer 10 alegeri și acord de 90%, separat de celelalte', () => {
    expect(pilotRulesFrom(life(9)).life.at).toBeNull();
    expect(pilotRulesFrom(life(10))).toMatchObject({ missing: 15, ready: false, life: { at: 55, proof: { hits: 10, of: 10 } } });
    expect(pilotRulesFrom(life(12, [0, 1])).life.at).toBeNull();
    // Alegerile la poze cu oameni nu grăbesc celelalte praguri.
    expect(pilotRulesFrom([...life(12), ...side(true, 7)])).toMatchObject({ checks: 7, missing: 8 });
  });
  it('păstrează peste prag, nu scoate niciodată, și ia cel mult una dintr-o serie', () => {
    const rules = pilotRulesFrom(life(10));
    const pool = [
      p('sus', { aiScore: 60, faceCount: 1, groupId: undefined }), p('jos', { aiScore: 30, faceCount: 1, groupId: undefined }),
      p('obiect', { aiScore: 63, groupId: undefined }), p('s1', { aiScore: 58, faceCount: 1, groupId: 'a' }), p('s2', { aiScore: 61, faceCount: 1, groupId: 'a' }),
      p('are-deja', { aiScore: 62, faceCount: 1, groupId: 'b' }), p('necitita', { aiScore: 62, faceCount: 1, groupId: undefined, facesPending: true })
    ];
    const got = planLife(pool, [...pool, p('K', { status: 'selected', groupId: 'b' })], rules, none);
    expect(got.map(k => k.id).sort()).toEqual(['s2', 'sus']);
    expect(got.every(k => k.to === 'selected' && k.life)).toBe(true);
    expect(planLife(pool, pool, pilotRulesFrom(side(true, 15)), none)).toEqual([]);
  });
});

describe('pozele de verificat', () => {
  const pool = Array.from({ length: 80 }, (_, i) => p(`n${i}`, { groupId: undefined, aiScore: 35 + (i * 30) / 80 }));
  it('sunt 15, pe tot intervalul, împărțite între cele două păreri', () => {
    const got = pilotSample(pool, [], none).map(id => pool.find(x => x.id === id)!.aiScore);
    expect(got).toHaveLength(PILOT_CHECKS);
    expect(got.filter(s => s >= 50)).toHaveLength(8);
    expect(Math.min(...got)).toBeLessThan(38);
    expect(Math.max(...got)).toBeGreaterThan(62);
  });
  it('sar peste cele verificate, peste oameni și iau un cadru din fiecare serie', () => {
    const list = [p('a'), p('b'), p('c', { groupId: undefined }), p('om', { groupId: undefined, faceCount: 1 })];
    expect(pilotSample(list, [{ id: 'c', at: 1, score: 50, keep: true, via: 'check' }], none)).toEqual(['a']);
  });
  it('o parte săracă e completată din cealaltă', () => {
    expect(pilotSample(pool.filter(x => x.aiScore >= 48), [], none)).toHaveLength(15);
  });
});

describe('ce ține minte', () => {
  beforeEach(() => localStorage.clear());
  it('a doua părere despre aceeași poză o înlocuiește pe prima, iar „Înapoi” o șterge', () => {
    recordPilotVerdicts([{ id: 'a', score: 40, keep: true, via: 'check' }]);
    recordPilotVerdicts([{ id: 'a', score: 40, keep: false, via: 'check' }]);
    expect(readPilotLog()).toMatchObject([{ id: 'a', keep: false }]);
    forgetPilotVerdict('a');
    expect(readPilotLog()).toEqual([]);
  });
  it('cifra zilei nu trece în ziua următoare', () => {
    const day = new Date(2026, 11, 24, 12).getTime();
    addPilotToday(12, day); addPilotToday(-2, day);
    expect(pilotToday(day)).toBe(10);
    expect(pilotToday(day + 86_400_000)).toBe(0);
  });
  it('dacă omul pune înapoi prea multe dubluri, etapa A se oprește până la repornire', () => {
    noteProven(20, 3);
    expect(provenPaused()).toBe(false);
    noteProven(0, 1);
    expect(provenPaused()).toBe(true);
    resetProven();
    expect(provenPaused()).toBe(false);
  });
});
