import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useStore } from '../state/store';

/**
 * Autonomia în modul umbră (F2.3, UI): comutatorul „decide singur" apare DOAR
 * pe categoriile dovedite (shadowProgress = ready), pornește de la starea din
 * core/autonomy, scrie înapoi prin setAutonomy, iar deciziile autonome se
 * aplică o dată per montare prin applyAutonomousDecisions. Modulul de autonomie
 * e înlocuit cu o dublură: testul măsoară UI-ul, nu motorul.
 */
const autoState: Record<string, boolean> = { exactDuplicates: false, oldScreenshots: false };
const setAutonomySpy = vi.fn((cat: string, on: boolean) => { autoState[cat] = on; });
const applySpy = vi.fn(async () => ({ applied: 0 }));
vi.mock('../core/autonomy', () => ({
  isAutonomyOn: (cat: string) => !!autoState[cat],
  setAutonomy: (cat: string, on: boolean) => setAutonomySpy(cat, on),
  applyAutonomousDecisions: () => applySpy()
}));

import { ShadowMode } from './ShadowMode';

const DAY = 86_400_000;

function seedShadow(opts: { dupReady: boolean; shotsReady: boolean }) {
  const now = Date.now();
  const readyStats = { agreed: 55, disagreed: 0, recent: Array(55).fill(true), firstVerdictAt: now - 20 * DAY };
  const youngStats = { agreed: 3, disagreed: 0, recent: [true, true, true], firstVerdictAt: now - DAY };
  localStorage.setItem('cp.shadow.v1', JSON.stringify({
    proposals: [],
    stats: {
      exactDuplicates: opts.dupReady ? readyStats : youngStats,
      oldScreenshots: opts.shotsReady ? readyStats : youngStats
    },
    seenKeys: [],
    lastRunAt: now // proaspăt: fără recalculare (și fără acces la baza de date)
  }));
}

describe('ShadowMode — comutatorul de autonomie', () => {
  beforeEach(() => {
    localStorage.clear();
    autoState.exactDuplicates = false;
    autoState.oldScreenshots = false;
    setAutonomySpy.mockClear();
    applySpy.mockClear();
    useStore.setState({ locale: 'ro', photos: [] } as never);
  });

  it('arată comutatorul doar pe categoria ready și textul explicativ sub el', () => {
    seedShadow({ dupReady: true, shotsReady: false });
    render(<ShadowMode />);
    const switches = screen.getAllByRole('switch');
    expect(switches).toHaveLength(1);
    expect(switches[0]).toHaveAttribute('aria-checked', 'false');
    // Textul care spune exact ce face și ce nu face autonomia (textul real din
    // dicționar — cheile au intrat la integrarea valului 4).
    expect(screen.getByText(/nu șterge nicio poză/)).toBeTruthy();
  });

  it('fără nicio categorie ready: niciun comutator, niciun text de autonomie', () => {
    seedShadow({ dupReady: false, shotsReady: false });
    render(<ShadowMode />);
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.queryByText(/nu șterge nicio poză/)).toBeNull();
  });

  it('pornește de la isAutonomyOn și scrie prin setAutonomy la apăsare', () => {
    autoState.exactDuplicates = true;
    seedShadow({ dupReady: true, shotsReady: false });
    render(<ShadowMode />);
    const sw = screen.getByRole('switch');
    expect(sw).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(sw);
    expect(setAutonomySpy).toHaveBeenCalledWith('exactDuplicates', false);
    expect(sw).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw);
    expect(setAutonomySpy).toHaveBeenCalledWith('exactDuplicates', true);
    expect(sw).toHaveAttribute('aria-checked', 'true');
  });

  it('aplică deciziile autonome o dată la montare', () => {
    seedShadow({ dupReady: true, shotsReady: false });
    render(<ShadowMode />);
    expect(applySpy).toHaveBeenCalledTimes(1);
  });
});
