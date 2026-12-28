import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useStore } from '../state/store';
import { TrialStatusLine } from './PremiumPanel';
import { ProThisMonthView, proMonthData } from './ProThisMonth';
import { autonomyAllSub } from '../lumin/TwinParts';
import { trialEndSub } from '../lumin/trialReminder';
import { t } from '../i18n';

/** Muse val 10, AB-P1…P5: starea probei, luna cu Pro, ce lipsește Pilotului. */
const DAY = 86_400_000;
const NOW = new Date(2026, 11, 17, 12).getTime();
const seedTrial = (startedDaysAgo: number, days = 7) =>
  localStorage.setItem('cp.paywall.log', JSON.stringify([{ at: NOW - startedDaysAgo * DAY, event: 'trial_started', source: 'lumin_premium_yearly', days }]));
const yearly = { id: 'lumin_premium_yearly', price: '99,99 lei', priceMicros: 99_990_000, currency: 'RON', periodDays: 365, trialDays: 7 };
const tr = (k: string, p?: Record<string, string | number>) => t('ro', k, p);

describe('AB-P1 / AB-P4 — rândul de probă din panou', () => {
  beforeEach(() => { localStorage.clear(); useStore.setState({ locale: 'ro' } as never); });

  it('în probă: zilele rămase, data primei plăți și prețul', () => {
    seedTrial(2);
    render(<TrialStatusLine plan={yearly} now={NOW} />);
    expect(screen.getByText(/Probă gratuită: mai ai 5 zile\. Prima plată: 22 decembrie 2026\. Preț: 99,99 lei pe an\./)).toBeTruthy();
  });

  it('fără planuri încărcate: fără preț inventat', () => {
    seedTrial(2);
    const { container } = render(<TrialStatusLine plan={null} now={NOW} />);
    expect(container.textContent).toBe('Probă gratuită: mai ai 5 zile. Prima plată: 22 decembrie 2026.');
  });

  it('la 2 zile după probă: confirmarea; la 20 de zile sau fără probă: nimic', () => {
    seedTrial(9);
    const a = render(<TrialStatusLine plan={yearly} now={NOW} />);
    expect(a.container.textContent).toContain('Proba s-a terminat pe 15 decembrie 2026. Abonamentul Pro e activ.');
    a.unmount();
    seedTrial(27);
    expect(render(<TrialStatusLine plan={yearly} now={NOW} />).container.textContent).toBe('');
    localStorage.clear();
    expect(render(<TrialStatusLine plan={yearly} now={NOW} />).container.textContent).toBe('');
  });

  it('memento-ul și cardul de sfârșit de probă au data primei plăți', () => {
    seedTrial(5);
    expect(trialEndSub(tr, 'ro')).toContain('cu prima plată pe 19 decembrie');
    localStorage.clear();
    expect(trialEndSub(tr, 'ro')).toBe(tr('lx.trialEnd.sub'));
  });
});

describe('„Pro luna asta”: doar fapte din abonament', () => {
  beforeEach(() => { localStorage.clear(); useStore.setState({ locale: 'ro', photos: [] } as never); });
  const use = { cleanups: 0, cleanedPhotos: 0, decided: 40, creations: 0, albums: 0 };
  const jan4 = new Date(2027, 0, 4).getTime();
  const save = (m: Record<string, object>) => localStorage.setItem('v38.pro.use', JSON.stringify(m));

  it('în zilele 1–7 arată luna trecută întreagă, chiar dacă luna nouă are deja ceva', () => {
    save({ '2026-12': use, '2027-01': { ...use, decided: 2 } });
    expect(proMonthData(jan4)).toMatchObject({ lastMonth: true, use: { decided: 40 } });
    expect(proMonthData(new Date(2027, 0, 8).getTime())).toMatchObject({ lastMonth: false, use: { decided: 2 } });
    render(<ProThisMonthView variant="today" data={proMonthData(jan4)} now={jan4} />);
    expect(screen.getByText(/Pro luna trecută · decembrie 2026/)).toBeTruthy();
    expect(screen.getByText('poze hotărâte de Pilotul Pro')).toBeTruthy();
  });

  it('fără fapte: nimic pe Azi, iar în panou albumul lunii, nu cifre gratuite', () => {
    const data = proMonthData(NOW);
    expect(render(<ProThisMonthView variant="today" data={data} now={NOW} />).container.textContent).toBe('');
    const kept = Array.from({ length: 6 }, (_, i) => ({ id: `k${i}`, status: 'selected', capturedAt: new Date(2026, 10, 3 + i).getTime(), importedAt: 1, personNames: [] }));
    useStore.setState({ photos: kept } as never);
    const panel = render(<ProThisMonthView variant="panel" data={data} now={NOW} />);
    expect(panel.container.textContent).toContain('Albumul din noiembrie te așteaptă');
    expect(panel.container.textContent).not.toMatch(/Revino|spațiu|acord/);
  });
});

describe('Pilotul Pro spune ce face acum și ce lipsește', () => {
  const s = (at: number | null) => ({ n: 8, hits: 8, at });
  const rules = (missing: number, keep: number | null = null, drop: number | null = null, life: number | null = null) => ({ life: s(life), checks: 15 - missing, missing, keep: s(keep), drop: s(drop), ready: keep !== null || drop !== null });
  it('oprit: regula; pornit fără verificări: dublurile și câte lipsesc', () => {
    expect(autonomyAllSub('sure', false, rules(15), tr)).toBe(tr('v39.pro.set.sub'));
    expect(autonomyAllSub('all', false, rules(15), tr)).toBe('Acum scoate singur dublurile și copiile identice. Pentru pozele nesigure mai lipsesc 15 alegeri de-ale tale.');
  });
  it('dovadă pe o parte, pe ambele sau pe niciuna', () => {
    expect(autonomyAllSub('all', false, rules(0, 57), tr)).toBe(tr('v39.pro.pilot.onKeep'));
    expect(autonomyAllSub('all', false, rules(0, null, 40), tr)).toBe(tr('v39.pro.pilot.onDrop'));
    expect(autonomyAllSub('all', false, rules(0, 57, 40), tr)).toBe(tr('v39.pro.pilot.onBoth'));
    expect(autonomyAllSub('all', false, rules(0), tr)).toBe(tr('v39.pro.pilot.onANot'));
  });
  it('cei dragi: spus separat, și înainte ca restul să aibă dovada', () => {
    expect(autonomyAllSub('all', false, rules(5, null, null, 55), tr)).toContain(tr('v41.pro.pilot.life'));
    expect(autonomyAllSub('all', false, rules(5), tr)).not.toContain(tr('v41.pro.pilot.life'));
  });
  it('fără Pro: în pauză', () => {
    expect(autonomyAllSub('all', true, rules(0, 57, 40), tr)).toBe(tr('lx.twin.auto.all.paused'));
  });
});
