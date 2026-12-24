import { beforeEach, describe, expect, it } from 'vitest';
import { expectTrial, scheduleTrialReminder, settleExpectedTrial, trialReminderAt, trialReminderTime } from './trialReminder';
import { trialEndAt, type PaywallLogEntry } from './paywallMoment';

const DAY = 86_400_000;
const start = new Date(2026, 10, 18, 21, 30).getTime();
const log: PaywallLogEntry[] = [{ at: start, event: 'trial_started', source: 'lumin_premium_yearly' }];
const text = { title: 't', body: 'b' };

describe('memento-ul de sfârșit de probă', () => {
  it('sună cu două zile înainte de final, la 10 dimineața', () => {
    const at = new Date(trialReminderTime(start));
    expect(at.getDate()).toBe(23);
    expect(at.getHours()).toBe(10);
    expect(at.getMinutes()).toBe(0);
  });

  it('se programează cât proba încă nu a ajuns la memento', () => {
    expect(scheduleTrialReminder(text, start + DAY, log)).toBe(trialReminderTime(start));
  });

  it('nu se mai programează după ora memento-ului', () => {
    expect(scheduleTrialReminder(text, start + 6 * DAY, log)).toBeNull();
  });

  it('fără probă pornită, nimic', () => {
    expect(scheduleTrialReminder(text, start, [])).toBeNull();
  });
});

describe('proba citită din ofertă (audit 11 dec.)', () => {
  it('memento-ul urmează durata ofertei, nu 7 zile fixe', async () => {
    const { trialReminderTime } = await import('./trialReminder');
    const start = new Date(2026, 0, 1, 12).getTime();
    expect(new Date(trialReminderTime(start, 14)).getDate()).toBe(13);
    expect(new Date(trialReminderTime(start, 3)).getDate()).toBe(2);
  });
  it('zilele rămase din proba de 3 zile', async () => {
    const { trialDaysLeft } = await import('./paywallMoment');
    const start = new Date(2026, 0, 1, 12).getTime();
    const log = [{ at: start, event: 'trial_started' as const, source: 'x', days: 3 }];
    expect(trialDaysLeft(start + 86_400_000, log)).toBe(2);
    expect(trialDaysLeft(start + 4 * 86_400_000, log)).toBeNull();
  });
});

describe('proba confirmată abia la reverificare', () => {
  const YEARLY = 'lumin_premium_yearly';
  beforeEach(() => localStorage.clear());

  it('se notează cu începutul dat de Play', () => {
    expectTrial(YEARLY, 7, start);
    expect(settleExpectedTrial({ productId: YEARLY, purchaseTime: start + DAY }, start + 2 * DAY)).toBe(true);
    expect(trialEndAt()).toBe(start + 8 * DAY);
    // O singură dată.
    expect(settleExpectedTrial({ productId: YEARLY }, start + 2 * DAY)).toBe(false);
  });

  it('fără ora din Play, începutul e apăsarea butonului: mementoul nu vine niciodată prea târziu', () => {
    expectTrial(YEARLY, 7, start);
    settleExpectedTrial({ productId: YEARLY }, start + 2 * DAY);
    expect(trialEndAt()).toBe(start + 7 * DAY);
    expect(trialReminderAt(start + 2 * DAY)).toBe(trialReminderTime(start, 7));
  });

  it('alt plan activ, plată încă neconfirmată sau probă deja trecută: nimic notat', () => {
    expectTrial(YEARLY, 7, start);
    expect(settleExpectedTrial({ productId: null }, start + DAY)).toBe(false);
    expect(settleExpectedTrial({ productId: 'lumin_premium_monthly' }, start + DAY)).toBe(false);
    expect(trialEndAt()).toBeNull();
    expectTrial(YEARLY, 7, start);
    expect(settleExpectedTrial({ productId: YEARLY }, start + 9 * DAY)).toBe(false);
    expect(trialEndAt()).toBeNull();
  });
});
