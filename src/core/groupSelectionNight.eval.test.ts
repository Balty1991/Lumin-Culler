import { describe, expect, it } from 'vitest';
import fixture from './groupSelectionNight.eval.fixture.json';
import { pickBestInGroup, type GroupCandidate } from './groupSelection';

/**
 * Evaluarea ramurii de noapte a alegerii cadrului din serie (pickBestInGroup),
 * pe setul sintetic din groupSelectionNight.eval.fixture.json — construit în
 * valul 10, partea C, ca pereche a setului din valul 7.
 *
 * De ce există: setul din valul 7 nu are niciun candidat cu motionRatio, deci
 * pe el forma actuală a plafonului de comparație ×1,25 (se aplică doar când
 * motionRatio lipsește — ajustarea W2-2 din valul 8) și forma necondiționată
 * sunt aceeași funcție. Setul ăsta are motionRatio pe TOȚI candidații și
 * expunere < 40 peste tot, cu cadrul întunecat la câștig de întuneric > 1,25
 * (expunere < 32) — exact ramura pe care ajustarea o deschide.
 *
 * Câștigătorul „uman" al fiecărei serii e declarat prin regulile HN1–HN5 din
 * antetul fixture-ului, scrise înainte de rulare (mișcatul pierde; între
 * nemișcate, în noapte cu lumini, corecția de întuneric decide; zona gri de
 * mișcare 0,20–0,26 pierde la margini mici; fără lumini, subexpunerea rămâne
 * defect ca în H5), plus regulile H1/H1b/H7 din setul vechi, prin HN4.
 *
 * STAREA DE AZI (codul curent, plafon doar fără motionRatio), măsurată în
 * valul 10 pe setul ăsta + setul vechi:
 *   - setul nou: 13/16 în bandă, 0/1 în afara benzii;
 *   - setul vechi: 73/74 în bandă (neschimbat — verificat în aceeași rulare);
 *   - plafonul necondiționat ar da 11/16 aici (întoarce A1–A4 și B1);
 *   - fără plafon: identic cu azi aici, dar 69/74 pe setul vechi.
 * Cazurile pe care codul curent le pierde sunt numite în KNOWN_MISSES: două
 * sunt perechile F7 cu motionRatio adăugat (FN-D1, FN-D2 — cadrul nemișcat
 * fără lumini, unde prezența măsurătorii de mișcare nu schimbă nimic în
 * judecată), unul e zona gri de mișcare (FN-C1; în afara benzii, FN-C3).
 * Dacă o corecție viitoare schimbă condiția plafonului, testul de mai jos
 * pică intenționat: actualizează lista și podeaua în același commit.
 */

/** Podeaua de azi, pe total și pe sub-familii (în bandă, corecte din totalul în bandă). */
// Val 13: condiția plafonului e acum „nemișcat măsurat ȘI (noapte cu lumini SAU rival mișcat măsurat)”
// (forma f din raportul val 10 C) — podeaua urcă la tot setul.
const FLOOR = 16;
const SUBFAMILY_FLOOR: Record<string, number> = { A: 4, B: 3, C: 2, D: 3, E: 3, ECHI: 1 };
/** Cazurile pe care codul curent le pierde, pe nume (în bandă + în afara benzii). */
const KNOWN_MISSES: string[] = [];

interface Serie {
  id: string;
  family: string;
  rule: string;
  inBand: boolean;
  expectedWinner: string | null; // null = orice câștigător e acceptabil (echivalență)
  candidates: GroupCandidate[];
}
const series = (fixture as { series: Serie[] }).series;

function subfamily(id: string): string {
  return id.replace('FN-', '').replace(/[0-9]+$/, '');
}

function evaluate(list: Serie[]) {
  const perSub = new Map<string, { inOk: number; inTot: number; outOk: number; outTot: number }>();
  const misses: string[] = [];
  let inOk = 0, inTot = 0, outOk = 0, outTot = 0;
  for (const s of list) {
    const winner = pickBestInGroup(s.candidates, 0);
    const ok = s.expectedWinner === null || winner === s.expectedWinner;
    if (!ok) misses.push(s.id);
    const key = subfamily(s.id);
    const f = perSub.get(key) ?? { inOk: 0, inTot: 0, outOk: 0, outTot: 0 };
    if (s.inBand) { inTot++; f.inTot++; if (ok) { inOk++; f.inOk++; } }
    else { outTot++; f.outTot++; if (ok) { outOk++; f.outOk++; } }
    perSub.set(key, f);
  }
  return { perSub, inOk, inTot, outOk, outTot, misses };
}

describe('alegerea cadrului din serie, ramura de noapte (motionRatio prezent)', () => {
  it('setul e complet: 17 serii, 16 în bandă, toți candidații cu motionRatio și expunere < 40', () => {
    expect(series).toHaveLength(17);
    expect(series.filter(s => s.inBand)).toHaveLength(16);
    const counts: Record<string, number> = {};
    for (const s of series) counts[subfamily(s.id)] = (counts[subfamily(s.id)] ?? 0) + 1;
    expect(counts).toEqual({ A: 4, B: 3, C: 3, D: 3, E: 3, ECHI: 1 });
    for (const s of series) {
      for (const c of s.candidates) {
        expect(c.motionRatio, `${s.id}/${c.id}: motionRatio lipsește — cazul iese din ramura măsurată`).toBeTypeOf('number');
        expect(c.exposure, `${s.id}/${c.id}: expunerea trebuie să fie < 40`).toBeLessThan(40);
      }
    }
  });

  it('tabelul pe sub-familii, ca să se vadă în log', () => {
    const { perSub, inOk, inTot, outOk, outTot } = evaluate(series);
    const table = [...perSub.entries()].sort().map(([sub, f]) => ({
      subfamilia: sub,
      inBanda: `${f.inOk}/${f.inTot}`,
      podeaAzi: SUBFAMILY_FLOOR[sub],
      inAfaraBenzii: `${f.outOk}/${f.outTot}`,
    }));
    console.table(table);
    console.log(`Total în bandă: ${inOk}/${inTot} (podea azi ${FLOOR}); în afara benzii, direcția umană: ${outOk}/${outTot}.`);
    expect(table.length).toBe(6);
  });

  it(`în bandă, cel puțin pragul de azi (${FLOOR}/16), pe total și pe fiecare sub-familie`, () => {
    const { perSub, inOk } = evaluate(series);
    expect(inOk).toBeGreaterThanOrEqual(FLOOR);
    for (const [sub, f] of perSub) {
      expect(f.inOk, `sub-familia ${sub} a căzut sub podeaua de azi`).toBeGreaterThanOrEqual(SUBFAMILY_FLOOR[sub]);
    }
  });

  it('cazurile pierdute de codul curent sunt exact cele cunoscute', () => {
    const { misses } = evaluate(series);
    expect(misses.sort()).toEqual([...KNOWN_MISSES].sort());
  });
});
