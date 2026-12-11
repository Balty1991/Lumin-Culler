import { describe, expect, it } from 'vitest';
import { scheduleTrialReminder, trialReminderTime } from './trialReminder';
import type { PaywallLogEntry } from './paywallMoment';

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
