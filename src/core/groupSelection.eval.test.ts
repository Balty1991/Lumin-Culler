import { describe, expect, it } from 'vitest';
import fixture from './groupSelection.eval.fixture.json';
import { pickBestInGroup, type GroupCandidate } from './groupSelection';

/**
 * Evaluarea alegerii cadrului din serie (pickBestInGroup), pe setul sintetic
 * de 93 de serii + 3 sonde din groupSelection.eval.fixture.json — construit în
 * valul 6 (raportul W2) și reconstruit ca fișier în valul 7, partea A1.
 *
 * Setul e la nivel de SEMNALE (obiecte GroupCandidate exacte), fără poze reale:
 * măsoară DOAR regula de alegere, nu acuratețea detectorilor. Candidații n-au
 * aiScore și n-au protectedPerson — calea de import a unui utilizator nou,
 * learnedWeight = 0.
 *
 * Câștigătorul „uman" al fiecărei serii e declarat prin regulile H1–H8 + H-ECHI
 * din antetul fixture-ului, scrise înainte de rulare. „În bandă" = diferențele
 * sunt în banda în care regula umană e fermă; seriile din afara benzii se
 * raportează separat (acolo și oamenii se împart) și NU intră în prag.
 *
 * STAREA DE AZI (codul nemodificat): 56/74 în bandă (75,7%).
 * ȚINTA, după corecțiile W2 din valul 6 — raportul de ochi al principalilor peste
 * tot, penalizare de clipit proporțională 0.24 × (1 − raport), claritatea de
 * comparație plafonată la ×1.25 sub expunerea 40, bonus de prezență +0.06/față
 * (plafon +0.12), scontarea subiectului neclar ×0.55 + despărțirea egalităților,
 * awkward cu coeficient 1.5 — e 72/74 (97,3%), măsurată pe același set.
 * Cele două reziduuri rămase și după corecții sunt F12-s2 (apus contra-lumină)
 * și F12-s3 (copil care râde): diferențe de ~0.01 puncte între claritate și
 * zâmbet/expunere deliberată, lăsate deschise în raportul W2 (W2-7).
 *
 * CUM SE FOLOSEȘTE: testul afirmă acum pragul de AZI (podeaua 56 și podelele pe
 * familii), ca să intre verde și să prindă orice regresie sub nivelul actual.
 * După implementarea corecțiilor W2, ridică FLOOR la 72 și podelele pe familii
 * la coloana „țintă" din FAMILY_TARGET — din acel moment testul păzește corecția.
 */

/** Podeaua, pe familii (în bandă, corecte din totalul în bandă al familiei) — după W2 = ținta. */
const FAMILY_FLOOR: Record<string, number> = {
  F1: 20, F2: 6, F3: 4, F4: 5, F5: 3, F6: 3, F7: 9, F8: 4, F9: 3, F10: 3, F11: 6, F12: 8,
};
/** Ținta după corecțiile W2 (aceeași măsurare, regula corectată). */
const FAMILY_TARGET: Record<string, number> = {
  F1: 20, F2: 6, F3: 4, F4: 5, F5: 3, F6: 3, F7: 9, F8: 4, F9: 3, F10: 3, F11: 6, F12: 6,
};
const FLOOR = 74; // val 19: zâmbetul cântărit dublu închide F12-s3 (copilul care râde) — 74/74
const TARGET = 72;

interface Serie {
  id: string;
  family: string;
  rule: string;
  inBand: boolean;
  expectedWinner: string | null; // null = orice câștigător e acceptabil (echivalență)
  candidates: GroupCandidate[];
}
const series = (fixture as { series: Serie[] }).series;
const probes = (fixture as { probes: Serie[] }).probes;

function evaluate(list: Serie[]) {
  const perFamily = new Map<string, { inOk: number; inTot: number; outOk: number; outTot: number }>();
  let inOk = 0, inTot = 0, outOk = 0, outTot = 0;
  for (const s of list) {
    const winner = pickBestInGroup(s.candidates, 0);
    const ok = s.expectedWinner === null || winner === s.expectedWinner;
    const f = perFamily.get(s.family) ?? { inOk: 0, inTot: 0, outOk: 0, outTot: 0 };
    if (s.inBand) { inTot++; f.inTot++; if (ok) { inOk++; f.inOk++; } }
    else { outTot++; f.outTot++; if (ok) { outOk++; f.outOk++; } }
    perFamily.set(s.family, f);
  }
  return { perFamily, inOk, inTot, outOk, outTot };
}

describe('alegerea cadrului din serie, pe setul W2', () => {
  it('setul e complet: 93 de serii, 74 în bandă, 3 sonde', () => {
    expect(series).toHaveLength(93);
    expect(series.filter(s => s.inBand)).toHaveLength(74);
    expect(probes).toHaveLength(3);
    const counts: Record<string, number> = {};
    for (const s of series) counts[s.family] = (counts[s.family] ?? 0) + 1;
    expect(counts).toEqual({
      F1: 25, F2: 10, F3: 4, F4: 8, F5: 6, F6: 5, F7: 9, F8: 4, F9: 5, F10: 3, F11: 6, F12: 8,
    });
  });

  it('tabelul pe familii (azi → țintă), ca să se vadă în log', () => {
    const { perFamily, inOk, inTot, outOk, outTot } = evaluate(series);
    const table = [...perFamily.entries()].sort().map(([family, f]) => ({
      familia: family,
      inBanda: `${f.inOk}/${f.inTot}`,
      podeaAzi: FAMILY_FLOOR[family],
      tinta: FAMILY_TARGET[family],
      inAfaraBenzii: `${f.outOk}/${f.outTot}`,
    }));
    console.table(table);
    console.log(`Total în bandă: ${inOk}/${inTot} (podea azi ${FLOOR}, țintă după corecțiile W2: ${TARGET}); în afara benzii, direcția umană: ${outOk}/${outTot}.`);
    expect(table.length).toBe(12);
  });

  it(`în bandă, cel puțin pragul de azi (${FLOOR}/74), pe total și pe fiecare familie`, () => {
    const { perFamily, inOk } = evaluate(series);
    expect(inOk).toBeGreaterThanOrEqual(FLOOR);
    for (const [family, f] of perFamily) {
      expect(f.inOk, `familia ${family} a căzut sub podeaua de azi`).toBeGreaterThanOrEqual(FAMILY_FLOOR[family]);
    }
  });

  it('sondele (informativ, în afara ratei): cadrul verificat vs cel cu fața ratată', () => {
    // Azi, cadrul necunoscut (fața ratată, judecat pe curba de peisaj) câștigă toate
    // cele 3 sonde. Corecțiile W2 îl întorc parțial (bonusul de prezență), dar sonda
    // rămâne în afara pragului: familia numărată pentru mecanismul ăsta e F6.
    for (const p of probes) {
      const winner = pickBestInGroup(p.candidates, 0);
      console.log(`${p.id}: câștigă „${winner}" („a" = cadrul verificat, „b" = fața ratată)`);
    }
    expect(probes).toHaveLength(3);
  });
});
