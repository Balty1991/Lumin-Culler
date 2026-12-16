/**
 * ui/PremiumPanel.flows.test.tsx (val 4, agent G3)
 * Plata „pending" la nivel de ecran: ce NU are voie să se întâmple.
 *
 * PremiumPanel.test.tsx verifică deja că mesajul de pending apare și cel de
 * eșec nu. Ce nu verifica nimeni: că o plată în curs NU declanșează
 * reîmprospătarea entitlement-ului (deci nu aprinde Pro din greșeală) și nu
 * atinge flag-ul de abonat. Testul de contrast (plată încheiată →
 * refreshEntitlement E chemat) ține afirmația cinstită: dacă butonul n-ar
 * fi conectat deloc, și testul de pending ar „trece" la fel de bine.
 */
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PremiumPanel } from './PremiumPanel';
import { useStore } from '../state/store';
import * as billing from '../core/billing';
import * as entitlement from '../core/entitlement';

const LUNAR: billing.PremiumPlan = {
  id: 'lumin_premium_monthly', price: '19,99 lei', priceMicros: 19_990_000,
  currency: 'RON', periodDays: 30
};

function mockPlay(outcome: billing.SubscribeOutcome) {
  vi.spyOn(billing, 'isBillingAvailable').mockReturnValue(true);
  vi.spyOn(billing, 'queryPremiumPriceAnswer').mockResolvedValue({ answered: true, price: '19,99 lei' });
  vi.spyOn(billing, 'queryPlansAnswer').mockResolvedValue({ answered: true, plans: [LUNAR] });
  return vi.spyOn(billing, 'startSubscription').mockResolvedValue(outcome);
}

describe('PremiumPanel — plata în curs (PENDING) nu acordă Pro', () => {
  let refreshSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    useStore.setState({ locale: 'ro', premiumOpen: true, premium: false, premiumReason: null, persons: [] });
    // Verificarea tăcută de la deschidere: prezentă, dar sub controlul testului.
    refreshSpy = vi.spyOn(entitlement, 'refreshEntitlement').mockResolvedValue(false);
  });

  it('după „pending": fără refresh de entitlement, fără Pro, fără flag scris', async () => {
    mockPlay('pending');
    render(<PremiumPanel />);
    const buy = await screen.findByRole('button', { name: 'Abonează-te — 19,99 lei' });
    refreshSpy.mockClear(); // de aici numărăm doar ce face CUMPĂRAREA

    fireEvent.click(buy);

    expect(await screen.findByText(/Plata e în curs la Google Play/)).toBeInTheDocument();
    expect(screen.queryByText(/Nu am putut deschide plata/)).toBeNull();
    expect(refreshSpy).not.toHaveBeenCalled();
    expect(useStore.getState().premium).toBe(false);
    expect(localStorage.getItem('lumin-premium')).toBeNull();
  });

  it('contrast: după „purchased", refresh-ul de entitlement chiar e chemat', async () => {
    mockPlay('purchased');
    render(<PremiumPanel />);
    const buy = await screen.findByRole('button', { name: 'Abonează-te — 19,99 lei' });
    refreshSpy.mockClear();

    fireEvent.click(buy);

    await waitFor(() => expect(refreshSpy).toHaveBeenCalled());
  });

  it('plata în curs rămâne spusă la redeschidere (T6-2)', async () => {
    mockPlay('pending');
    const { unmount } = render(<PremiumPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abonează-te — 19,99 lei' }));
    expect(await screen.findByText(/Plata e în curs la Google Play/)).toBeInTheDocument();
    unmount();
    render(<PremiumPanel />);
    expect(await screen.findByText(/Plata e în curs la Google Play/)).toBeInTheDocument();
  });

  it('eșec după deschiderea fluxului, dar Play spune că e activ: nu arată eșecul (T6-1)', async () => {
    mockPlay('unavailable');
    render(<PremiumPanel />);
    const buy = await screen.findByRole('button', { name: 'Abonează-te — 19,99 lei' });
    refreshSpy.mockResolvedValue(true);
    fireEvent.click(buy);
    await waitFor(() => expect(refreshSpy).toHaveBeenCalled());
    expect(screen.queryByText(/Plata nu s-a încheiat cum trebuie/)).toBeNull();
  });
});
