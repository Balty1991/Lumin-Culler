import { describe, it, expect } from 'vitest';
import { trustReport, trustReportHasData } from './trustReport';

describe('raportul de încredere', () => {
  it('numără familia ținută departe de coș și pozele lăsate omului, doar cele puse de AI', () => {
    const r = trustReport([
      { status: 'rejected', personNames: ['Mia'] },             // scoasă de AI, cu Mia: ocolită la ștergerea în bloc
      { status: 'rejected', personNames: ['Mia'], aiDecided: false }, // scoasă de om: alegerea lui
      { status: 'rejected' },                                   // scoasă de AI, fără oameni
      { status: 'review' },                                     // AI-ul n-a fost sigur
      { status: 'review', aiDecided: false },                   // pusă de om
      { status: 'selected', personNames: ['Mia'] }
    ], [], 0);
    expect(r.shielded).toBe(1);
    expect(r.asked).toBe(1);
  });

  it('respingerile verificate și cele anulate de om', () => {
    const r = trustReport([], [
      { aiDecision: false, userDecision: false },
      { aiDecision: false, userDecision: true },
      { aiDecision: false, userDecision: false },
      { aiDecision: true, userDecision: false } // AI-ul voia s-o păstreze: nu e o respingere
    ], 4);
    expect(r).toMatchObject({ checked: 3, rescued: 1, recoverable: 4 });
  });

  it('fără nimic de spus, cardul nu apare', () => {
    expect(trustReportHasData(trustReport([], [], 0))).toBe(false);
    expect(trustReportHasData(trustReport([], [], 2))).toBe(true);
  });
});
