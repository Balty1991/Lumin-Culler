import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PremiumPanel } from './PremiumPanel';
import { useStore } from '../state/store';
import * as billing from '../core/billing';
import * as entitlement from '../core/entitlement';

/**
 * ui/PremiumPanel.test.tsx
 * Ecranul pe care se incaseaza. Ce se poate strica aici nu da eroare si nu pica
 * niciun alt test — doar incaseaza gresit, sau nu incaseaza deloc:
 *
 *  - butonul deschide alt plan decat cel bifat;
 *  - randul de pret ramane pe lunar cand e bifat anualul (scrie 19,99 lei
 *    deasupra unui buton care ia 199,99);
 *  - se afiseaza un selector de planuri cand exista un singur plan;
 *  - nu apare niciun buton desi Play chiar are ce vinde.
 *
 * Tot ce vine din Play e mimat aici: pe web nu exista plugin, deci fara
 * `vi.spyOn` panoul ar vedea mereu "niciun plan" si n-ar avea ce testa.
 */
const LUNAR: billing.PremiumPlan = {
  id: 'lumin_premium_monthly', price: '19,99 lei', priceMicros: 19_990_000,
  currency: 'RON', periodDays: 30
};
const ANUAL: billing.PremiumPlan = {
  id: 'lumin_premium_yearly', price: '199,99 lei', priceMicros: 199_990_000,
  currency: 'RON', periodDays: 365
};

function mockPlay(plans: billing.PremiumPlan[], price: string | null = '19,99 lei') {
  vi.spyOn(billing, 'isBillingAvailable').mockReturnValue(true);
  vi.spyOn(billing, 'queryPremiumPriceAnswer').mockResolvedValue({ answered: true, price: price });
  vi.spyOn(billing, 'queryPlansAnswer').mockResolvedValue({ answered: true, plans });
  return vi.spyOn(billing, 'startSubscription').mockResolvedValue('cancelled');
}

describe('PremiumPanel — Google Play nu răspunde (raport Muse val 1, R10-2)', () => {
  beforeEach(() => { vi.restoreAllMocks(); useStore.setState({ locale: 'ro', premiumOpen: true, premium: false } as never); });
  it('spune că n-a putut ajunge la Play (nu „nu există plată”) și reîncearcă la cerere', async () => {
    vi.spyOn(billing, 'isBillingAvailable').mockReturnValue(true);
    const price = vi.spyOn(billing, 'queryPremiumPriceAnswer').mockResolvedValue({ answered: false, price: null });
    vi.spyOn(billing, 'queryPlansAnswer').mockResolvedValue({ answered: false, plans: [] });
    render(<PremiumPanel />);
    expect(await screen.findByText(/Nu am putut ajunge la Google Play/)).toBeInTheDocument();
    expect(screen.queryByText(/nu există \(încă\) o cale de plată/)).toBeNull();
    const before = price.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    await waitFor(() => expect(price.mock.calls.length).toBeGreaterThan(before));
  });
});

describe('PremiumPanel — alegerea planului', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    useStore.setState({ locale: 'ro', premiumOpen: true, premium: false, premiumReason: null, persons: [] });
  });

  it('arata ambele planuri cu preturile primite de la Play, si eticheta de economie pe anual', async () => {
    mockPlay([LUNAR, ANUAL]);
    render(<PremiumPanel />);

    expect(await screen.findByText('199,99 lei')).toBeInTheDocument();
    expect(screen.getByText('19,99 lei')).toBeInTheDocument();
    // 19,99/30 = 0,666/zi fata de 199,99/365 = 0,548/zi -> 17%.
    expect(screen.getByText('−17%')).toBeInTheDocument();
    // Pretul pe luna al anualului, derivat si formatat in moneda contului.
    expect(screen.getByText(/≈.*16[.,]6/)).toBeInTheDocument();
  });

  it('niciun plan bifat din oficiu (val 15, B-6): butonul cere alegerea, apoi scrie pretul planului ales', async () => {
    mockPlay([LUNAR, ANUAL]);
    render(<PremiumPanel />);

    const anual = await screen.findByRole('radio', { name: /Anual/ });
    expect(anual).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /Lunar/ })).not.toBeChecked();
    // Fără buton stins: părea stricat (filmarea din 24 dec.). Butonul de plată apare după alegere.
    expect(screen.queryByRole('button', { name: /Abonează-te/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nu acum, continui gratuit' })).toBeEnabled();
    fireEvent.click(anual);
    expect(screen.getByRole('button', { name: 'Abonează-te — 199,99 lei' })).toBeEnabled();
    expect(screen.getByText('199,99 lei pe an · anulezi oricând din Google Play')).toBeInTheDocument();
  });

  it('comutarea pe lunar schimba si randul de pret, si suma de pe buton', async () => {
    mockPlay([LUNAR, ANUAL]);
    render(<PremiumPanel />);

    fireEvent.click(await screen.findByRole('radio', { name: /Lunar/ }));
    expect(screen.getByText('19,99 lei pe lună · anulezi oricând din Google Play')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abonează-te — 19,99 lei' })).toBeInTheDocument();
  });

  it('cumpara EXACT planul bifat, nu pe cel implicit', async () => {
    const subscribe = mockPlay([LUNAR, ANUAL]);
    render(<PremiumPanel />);

    fireEvent.click(await screen.findByRole('radio', { name: /Anual/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Abonează-te — 199,99 lei' }));
    await waitFor(() => expect(subscribe).toHaveBeenCalledWith('lumin_premium_yearly'));

    fireEvent.click(screen.getByRole('radio', { name: /Lunar/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Abonează-te — 19,99 lei' }));
    await waitFor(() => expect(subscribe).toHaveBeenLastCalledWith('lumin_premium_monthly'));
  });

  it('plata in curs (PENDING) nu e aratata ca esec, ci ca plata care se incheie', async () => {
    mockPlay([LUNAR]).mockResolvedValue('pending');
    render(<PremiumPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abonează-te — 19,99 lei' }));
    expect(await screen.findByText(/Plata e în curs la Google Play/)).toBeInTheDocument();
    expect(screen.queryByText(/Nu am putut deschide plata/)).toBeNull();
  });

  it('cu un singur plan configurat in Play Console nu arata niciun selector', async () => {
    mockPlay([LUNAR]);
    render(<PremiumPanel />);

    expect(await screen.findByRole('button', { name: 'Abonează-te — 19,99 lei' })).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('perioada de proba se spune pe card SI pe buton, cand oferta o are', async () => {
    mockPlay([LUNAR, { ...ANUAL, trialDays: 7 }]);
    render(<PremiumPanel />);

    expect(await screen.findByText('primele 7 zile gratuite')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Anual/ }));
    expect(screen.getByRole('button', { name: '7 zile gratuit, apoi 199,99 lei pe an' })).toBeInTheDocument();
  });

  it('spune conditiile de reinnoire sub buton, cu cifra planului bifat', async () => {
    // Cerinta Play pentru orice aplicatie cu abonamente, si unul dintre motivele
    // obisnuite de respingere la review: pretul, perioada si faptul ca se
    // REINNOIESTE SINGUR trebuie sa fie vizibile INAINTE de plata.
    mockPlay([LUNAR, ANUAL]);
    render(<PremiumPanel />);

    fireEvent.click(await screen.findByRole('radio', { name: /Anual/ }));
    expect(await screen.findByText(/se reînnoiește automat cu 199,99 lei în fiecare an/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Lunar/ }));
    expect(screen.getByText(/se reînnoiește automat cu 19,99 lei în fiecare lună/)).toBeInTheDocument();
  });

  it('cu perioada de proba, conditiile spun ca proba devine plata si cu cat', async () => {
    mockPlay([LUNAR, { ...ANUAL, trialDays: 7 }]);
    render(<PremiumPanel />);

    // Perioada și data primei plăți (Muse val 3, T3-2/T3-3).
    const { firstPaymentDate } = await import('./PremiumPanel');
    fireEvent.click(await screen.findByRole('radio', { name: /Anual/ }));
    const terms = await screen.findByText(/Cele 7 zile gratuite se transformă automat în abonament plătit de 199,99 lei pe an/);
    expect(terms).toBeInTheDocument();
    expect(terms.textContent).toContain(`Prima plată: ${firstPaymentDate(7, 'ro')}`);
  });

  it('fara niciun plan si fara pret, nu apare niciun buton de plata', async () => {
    // Produse neconfigurate in Play Console, sau build nesemnat. Un buton care
    // deschide un flux inexistent e mai rau decat un anunt.
    mockPlay([], null);
    render(<PremiumPanel />);

    await waitFor(() => expect(billing.queryPlansAnswer).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /Abonează-te/ })).not.toBeInTheDocument();
  });

  it('cand plans() esueaza dar pretul exista, butonul ramane si cumpara planul implicit', async () => {
    // Regresie de compatibilitate: `plans()` e o metoda noua a plugin-ului. Pe
    // un build mai vechi al partii native ea lipseste, deci raspunsul e
    // `answered: false` — fara aceasta cale, ecranul Premium ar fi ramas fara
    // buton exact la utilizatorii care au deja aplicatia instalata.
    vi.spyOn(billing, 'isBillingAvailable').mockReturnValue(true);
    vi.spyOn(billing, 'queryPremiumPriceAnswer').mockResolvedValue({ answered: true, price: '19,99 lei' });
    vi.spyOn(billing, 'queryPlansAnswer').mockResolvedValue({ answered: false, plans: [] });
    const subscribe = vi.spyOn(billing, 'startSubscription').mockResolvedValue('cancelled');
    render(<PremiumPanel />);

    fireEvent.click(await screen.findByRole('button', { name: 'Abonează-te — 19,99 lei' }));
    // R15-1: condițiile de reînnoire rămân lipite de buton și în starea de rezervă.
    expect(screen.getByText(/se reînnoiește automat cu 19,99 lei în fiecare lună/)).toBeTruthy();
    // `undefined` = "planul implicit", pe care partea nativa il rezolva la lunar.
    await waitFor(() => expect(subscribe).toHaveBeenCalledWith(undefined));
  });
});

/**
 * Ce se intampla DUPA plata — bugul gasit auditand drumul complet: omul lovea o
 * poarta, platea, primea confirmarea, si functia pentru care platise nu pornea.
 */
describe('PremiumPanel — calea inapoi dupa plata', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    useStore.setState({ locale: 'ro', premiumOpen: true, premium: false, premiumReason: null, persons: [] });
  });

  it('dupa plata, duce inapoi exact la functia ceruta', () => {
    useStore.setState({ premium: true, premiumReason: 'contactSheet' });
    render(<PremiumPanel />);
    fireEvent.click(screen.getByRole('button', { name: /Deschide planșa de contact/ }));
    expect(useStore.getState().contactSheetOpen).toBe(true);
    // Si inchide ecranul de plata: functia ceruta e acum deasupra, iar un panou
    // de vanzare ramas dedesubt n-are ce cauta acolo.
    expect(useStore.getState().premiumOpen).toBe(false);
  });

  it('la plafonul de export redeschide foaia de export, cu selectia intacta', () => {
    // Singurul caz in care nu se poate relua chiar actiunea: destinatia aleasa
    // nu s-a retinut. Un pas inapoi, nu zero — pozele sunt tot selectate.
    useStore.setState({ premium: true, premiumReason: 'cap' });
    render(<PremiumPanel />);
    fireEvent.click(screen.getByRole('button', { name: /Reia exportul/ }));
    expect(useStore.getState().exportDestinationsOpen).toBe(true);
  });

  it('deschis din meniu, fara nicio poarta lovita, nu propune nicio reluare', () => {
    // N-a cerut nimic anume; un buton care duce undeva la intamplare ar fi mai
    // rau decat lipsa lui.
    useStore.setState({ premium: true, premiumReason: null });
    render(<PremiumPanel />);
    expect(screen.queryByRole('button', { name: /→/ })).not.toBeInTheDocument();
  });

  it('cat timp NU e abonat, nu apare nicio cale inapoi — poarta e inca inchisa', () => {
    // Bugul in oglinda: un buton "Deschide planșa de contact" langa unul de
    // cumparare ar promite functia inainte de plata.
    mockPlay([LUNAR]);
    useStore.setState({ premium: false, premiumReason: 'contactSheet' });
    render(<PremiumPanel />);
    expect(screen.queryByRole('button', { name: /Deschide planșa de contact/ })).not.toBeInTheDocument();
  });
});

/**
 * Restaurarea: drumul omului care a platit deja si si-a schimbat telefonul.
 * Pentru el ecranul asta nu e vanzare, e dovada ca banii lui sunt recunoscuti.
 */
describe('PremiumPanel — restaurarea pe alt telefon', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    useStore.setState({ locale: 'ro', premiumOpen: true, premium: false, premiumReason: null, persons: [] });
    // Verificarea de la deschidere ramane tacuta in testele astea; o controleaza fiecare test pe a lui.
    vi.spyOn(entitlement, 'refreshEntitlement').mockResolvedValue(false);
  });

  it('ramane disponibila si cand planurile si pretul nu vin de la Play', async () => {
    // Telefon nou + o interogare de produse esuata trecator: butonul de
    // cumparare n-are ce arata, dar omul a platit deja — fara restaurare,
    // ecranul ii spunea doar „in curand", adica o minciuna pentru el.
    mockPlay([], null);
    render(<PremiumPanel />);

    expect(await screen.findByRole('button', { name: 'Am deja abonament — restaurează' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Abonează-te/ })).not.toBeInTheDocument();
  });

  it('cand Play nu raspunde, spune ca nu s-a aflat nimic — nu ca nu exista abonament', async () => {
    mockPlay([LUNAR]);
    vi.spyOn(entitlement, 'refreshEntitlementAnswer').mockResolvedValue({ answered: false, active: false });
    render(<PremiumPanel />);

    fireEvent.click(await screen.findByRole('button', { name: 'Am deja abonament — restaurează' }));
    expect(await screen.findByText(/Nu am putut întreba Google Play acum/)).toBeInTheDocument();
    expect(screen.queryByText(/nu găsește niciun abonament/)).not.toBeInTheDocument();
  });

  it('cand Play raspunde ca nu e nimic, o spune pe fata, inclusiv pentru Pro pe viata', async () => {
    mockPlay([LUNAR]);
    vi.spyOn(entitlement, 'refreshEntitlementAnswer').mockResolvedValue({ answered: true, active: false });
    render(<PremiumPanel />);

    fireEvent.click(await screen.findByRole('button', { name: 'Am deja abonament — restaurează' }));
    expect(await screen.findByText(/nu găsește niciun abonament activ și nici Pro pe viață/)).toBeInTheDocument();
  });

  it('cand restaurarea gaseste abonamentul, nu ramane niciun mesaj de lipsa', async () => {
    mockPlay([LUNAR]);
    vi.spyOn(entitlement, 'refreshEntitlementAnswer').mockResolvedValue({ answered: true, active: true });
    render(<PremiumPanel />);

    fireEvent.click(await screen.findByRole('button', { name: 'Am deja abonament — restaurează' }));
    await waitFor(() => expect(entitlement.refreshEntitlementAnswer).toHaveBeenCalled());
    expect(screen.queryByText(/nu găsește niciun abonament/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Nu am putut întreba Google Play/)).not.toBeInTheDocument();
  });
});

/**
 * Trecerea de pe lunar pe anual, din starea de abonat.
 *
 * ATENTIE la numele butonului: textele randului sunt chei noi
 * (premium.switch.*), inca neadaugate in dictionare — pana ajung acolo, `t()`
 * afiseaza cheia insasi (contractul de rezerva din i18n/index.ts), deci
 * potrivirea accepta ambele forme. Dupa adaugarea cheilor ramane doar forma
 * romaneasca.
 */
describe('PremiumPanel — trecerea de pe lunar pe anual', () => {
  const SWITCH_NAME = /Treci pe anual|premium\.switch\.cta/;

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    useStore.setState({ locale: 'ro', premiumOpen: true, premium: true, premiumReason: null, persons: [] });
    vi.spyOn(entitlement, 'refreshEntitlement').mockResolvedValue(true);
  });

  it('abonatul lunar vede trecerea, si butonul cere anualul prin fluxul obisnuit de abonare', async () => {
    const subscribe = mockPlay([LUNAR, ANUAL]);
    vi.spyOn(billing, 'queryActiveProductAnswer')
      .mockResolvedValue({ answered: true, productId: 'lumin_premium_monthly' });
    render(<PremiumPanel />);

    fireEvent.click(await screen.findByRole('button', { name: SWITCH_NAME }));
    // Acelasi startSubscription ca la o cumparare noua: inlocuirea cu
    // proratare o face partea nativa cand vede celalalt abonament activ.
    await waitFor(() => expect(subscribe).toHaveBeenCalledWith('lumin_premium_yearly'));
  });

  it('dupa o trecere reusita, randul dispare — planul activ e anual acum', async () => {
    mockPlay([LUNAR, ANUAL]).mockResolvedValue('purchased');
    vi.spyOn(billing, 'queryActiveProductAnswer')
      .mockResolvedValueOnce({ answered: true, productId: 'lumin_premium_monthly' })
      .mockResolvedValue({ answered: true, productId: 'lumin_premium_yearly' });
    render(<PremiumPanel />);

    fireEvent.click(await screen.findByRole('button', { name: SWITCH_NAME }));
    await waitFor(() => expect(screen.queryByRole('button', { name: SWITCH_NAME })).not.toBeInTheDocument());
  });

  it('abonatul anual nu vede nicio trecere', async () => {
    mockPlay([LUNAR, ANUAL]);
    vi.spyOn(billing, 'queryActiveProductAnswer')
      .mockResolvedValue({ answered: true, productId: 'lumin_premium_yearly' });
    render(<PremiumPanel />);

    await waitFor(() => expect(billing.queryActiveProductAnswer).toHaveBeenCalled());
    await new Promise(r => setTimeout(r, 50)); // efectele de deschidere sa apuce sa se aseze
    expect(screen.queryByRole('button', { name: SWITCH_NAME })).not.toBeInTheDocument();
  });

  it('cand planul activ nu e raportat (partea nativa nu trimite inca produsul), randul nu apare', async () => {
    mockPlay([LUNAR, ANUAL]);
    vi.spyOn(billing, 'queryActiveProductAnswer')
      .mockResolvedValue({ answered: true, productId: null });
    render(<PremiumPanel />);

    await waitFor(() => expect(billing.queryActiveProductAnswer).toHaveBeenCalled());
    await new Promise(r => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: SWITCH_NAME })).not.toBeInTheDocument();
  });

  it('neabonatul nu vede trecerea, chiar cu un plan activ raportat lunar', async () => {
    // Poarta e dubla: randul traieste in starea de abonat a panoului SI cere
    // planul lunar. Una singura din ele nu ajunge.
    mockPlay([LUNAR, ANUAL]);
    vi.spyOn(billing, 'queryActiveProductAnswer')
      .mockResolvedValue({ answered: true, productId: 'lumin_premium_monthly' });
    useStore.setState({ premium: false });
    render(<PremiumPanel />);

    expect(await screen.findByRole('radio', { name: /Anual/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: SWITCH_NAME })).not.toBeInTheDocument();
  });
});

describe('PremiumPanel — bun-venitul de după plată', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    useStore.setState({ locale: 'ro', premiumOpen: true, premium: false, premiumReason: null, persons: [], photos: [] } as never);
  });

  it('o probă pornită se notează ca probă, nu și ca vânzare', async () => {
    mockPlay([LUNAR, { ...ANUAL, trialDays: 7 }]).mockResolvedValue('purchased');
    vi.spyOn(entitlement, 'refreshEntitlement').mockResolvedValue(true);
    render(<PremiumPanel />);
    fireEvent.click(await screen.findByRole('radio', { name: /Anual/ }));
    fireEvent.click(screen.getByRole('button', { name: /7 zile gratuit/ }));
    const { readPaywallLog } = await import('../lumin/paywallMoment');
    await waitFor(() => expect(readPaywallLog().map(e => e.event)).toContain('trial_started'));
    expect(readPaywallLog().map(e => e.event)).not.toContain('purchase_yearly');
  });

  it('plata confirmată abia la reverificare notează și ea proba', async () => {
    mockPlay([LUNAR, { ...ANUAL, trialDays: 7 }]).mockResolvedValue('unavailable');
    vi.spyOn(entitlement, 'refreshEntitlement').mockResolvedValue(true);
    vi.spyOn(billing, 'queryActiveProductAnswer').mockResolvedValue({ answered: true, productId: ANUAL.id });
    render(<PremiumPanel />);
    fireEvent.click(await screen.findByRole('radio', { name: /Anual/ }));
    fireEvent.click(screen.getByRole('button', { name: /7 zile gratuit/ }));
    const { trialEndAt } = await import('../lumin/paywallMoment');
    await waitFor(() => expect(trialEndAt()).not.toBeNull());
  });

  it('Pilotul pornește doar apăsat și spune ce face acum și ce lipsește; bun-venitul apare o singură dată', async () => {
    localStorage.setItem('v38.pro.welcome', '1');
    useStore.setState({ premium: true });
    const { unmount } = render(<PremiumPanel />);
    expect(screen.getByText('Bun venit în Pro.')).toBeInTheDocument();
    const auto = screen.getByRole('switch');
    expect(auto).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(auto);
    expect(auto).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem('lumin-autonomy')).toBe('all');
    // Fără poze nesigure de verificat nu cere 15 verificări, iar primul buton duce la album.
    expect(screen.getByText(/Nu ai destule poze nesigure/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deschide albumul lunii' })).toBeInTheDocument();
    unmount();
    render(<PremiumPanel />);
    expect(screen.queryByText('Bun venit în Pro.')).not.toBeInTheDocument();
  });

  it('după plată, cu poze nesigure: primul buton duce la verificare', async () => {
    const { usePilotUi } = await import('../lumin/pilotUi');
    const unsure = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, status: 'review', aiDecided: true, aiScore: 36 + i, faceCount: 0, sceneTags: [], personNames: [], importedAt: i, fileName: `${i}.jpg` }));
    useStore.setState({ premium: true, premiumReason: 'acceptAll', photos: unsure } as never);
    render(<PremiumPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Verifică 15 și pornește Pilotul' }));
    expect(usePilotUi.getState().open).toBe('check');
    usePilotUi.getState().close();
    useStore.setState({ photos: [], premiumReason: null } as never);
  });

  it('Pilotul poate deja păstra oameni, dar nu hotărăște restul: panoul spune asta lângă „Hotărăște acum”', async () => {
    const { recordPilotVerdicts } = await import('../core/pilot');
    localStorage.setItem('lumin-autonomy', 'all');
    recordPilotVerdicts(Array.from({ length: 10 }, (_, i) => ({ id: `v${i}`, score: 64 - i, keep: true, via: 'check' as const, life: true })));
    const loved = ['l1', 'l2'].map(id => ({ id, status: 'review', aiDecided: true, aiScore: 62, faceCount: 1, sceneTags: [], personNames: [], importedAt: 1, fileName: id }));
    useStore.setState({ premium: true, photos: loved } as never);
    render(<PremiumPanel />);
    expect(screen.getByText('Hotărăște acum 2 poze nesigure')).toBeInTheDocument();
    expect(screen.getByText(/Pe cei dragi îi păstrez singur/)).toBeInTheDocument();
    localStorage.removeItem('lumin-autonomy'); localStorage.removeItem('cp.pilot.log.v1');
    useStore.setState({ photos: [] } as never);
  });

  it('oferta numără la curățenie doar ce cere poarta: seriile și „Nu păstrez” nu intră', async () => {
    mockPlay([LUNAR]);
    const shot = (id: string, o = {}) => ({ id, status: 'review', aiScore: 40, faceCount: 0, sceneTags: [], personNames: [], capturedAt: 1, importedAt: 1, mediaUri: `content://${id}`, sizeBytes: 1_000_000, sharpness: 80, fileName: id, ...o });
    useStore.setState({ premium: false, premiumReason: 'cleanup', photos: [
      shot('K', { groupId: 'g', status: 'selected' }), shot('s1', { groupId: 'g' }), shot('s2', { groupId: 'g', status: 'rejected' }), shot('r', { status: 'rejected' }),
      ...[1, 2, 3].map(i => shot(`c${i}`, { aside: 'screenshot' }))
    ] } as never);
    render(<PremiumPanel />);
    expect(await screen.findByText(/^3 poze de curățat/)).toBeInTheDocument();
    useStore.setState({ photos: [], premiumReason: null } as never);
  });
});
