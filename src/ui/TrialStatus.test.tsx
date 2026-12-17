import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useStore } from '../state/store';
import { TrialStatusLine } from './PremiumPanel';
import { ProThisMonthView } from './ProThisMonth';
import { autonomyAllSub } from '../lumin/TwinParts';
import { trialEndSub } from '../lumin/trialReminder';
import { t } from '../i18n';

/** Muse val 10, AB-P1…P5: starea probei, pilotul care învață, luna trecută, ce lipsește lui „Decid tot”. */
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

describe('AB-P2 / AB-P3 — „Pro luna asta”', () => {
  beforeEach(() => useStore.setState({ locale: 'ro' } as never));
  const base = { count: 0, days: 0, freed: 0, percent: null, seconds: null };

  it('pilotul încă învață: cifrele umbrei, doar în panou', () => {
    const data = { ...base, learning: { category: 'exactDuplicates' as const, decisions: 12, days: 3 } };
    const a = render(<ProThisMonthView variant="panel" data={data} now={NOW} />);
    expect(a.container.textContent).toContain('12 din 50 de decizii și ziua 3 din 14 la „Duplicate exacte”');
    a.unmount();
    expect(render(<ProThisMonthView variant="today" data={data} now={NOW} />).container.textContent).toBe('');
  });

  it('luna trecută e etichetată ca atare', () => {
    const data = { ...base, count: 40, days: 6, lastMonth: true };
    render(<ProThisMonthView variant="today" data={data} now={new Date(2027, 0, 4).getTime()} />);
    expect(screen.getByText(/Pro luna trecută · decembrie 2026/)).toBeTruthy();
  });
});

describe('AB-P5 — „Decid tot” spune ce lipsește', () => {
  const safety = (rejects: number, safe = false) => ({ rejects, rejectPrecision: rejects >= 15 ? 0.7 : null, peopleRejects: 0, peopleRescued: 0, safe });
  it('sub 15 respingeri judecate: câte mai trebuie', () => {
    expect(autonomyAllSub('sure', false, safety(9), tr)).toBe('Se pornește după ce mai judeci 6 poze pe care le-am scos eu.');
  });
  it('destule respingeri, precizie mică: fără număr', () => {
    expect(autonomyAllSub('sure', false, safety(20), tr)).toBe(tr('lx.twin.auto.all.needsPrecision'));
  });
  it('sigur sau fără Pro: textele de până acum', () => {
    expect(autonomyAllSub('sure', false, safety(20, true), tr)).toBe(tr('lx.twin.auto.all.sub'));
    expect(autonomyAllSub('sure', true, safety(3), tr)).toBe(tr('lx.twin.auto.all.sub'));
    expect(autonomyAllSub('all', true, safety(3), tr)).toBe(tr('lx.twin.auto.all.paused'));
  });
});
