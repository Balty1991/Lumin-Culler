import { Capacitor, registerPlugin } from '@capacitor/core';
import { queryActiveProductAnswer } from '../core/billing';
import { logPaywall, readPaywallLog, trialEndAt, trialLength, FALLBACK_TRIAL_DAYS, type PaywallLogEntry } from './paywallMoment';
import { intlTag } from '../i18n';

/**
 * Textul de sfârșit de probă cu data primei plăți (Muse val 10, AB-P1): data se calculează
 * din jurnal; fără probă în jurnal rămâne textul fără dată — nicio dată inventată.
 */
export function trialEndSub(tr: (key: string, params?: Record<string, string | number>) => string, locale: string, log: readonly PaywallLogEntry[] = readPaywallLog()): string {
  const end = trialEndAt(log);
  if (end === null) return tr('lx.trialEnd.sub');
  const date = new Intl.DateTimeFormat(intlTag(locale), { day: 'numeric', month: 'long' }).format(end);
  return tr('lx.trialEnd.subDated', { date });
}

/**
 * lumin/trialReminder.ts
 * O notificare cu două zile înainte să se termine proba gratuită: când începe plata
 * și de unde se anulează. Fără ea, omul afla doar dacă deschidea aplicația în
 * ultimele două zile (cardul de pe Azi), iar o încasare-surpriză aduce rambursări
 * și recenzii de o stea. Atingerea deschide Azi, unde cardul spune restul.
 *
 * Folosește alarma capsulelor (aceeași notificare, alt id): capsulele au id-uri
 * 0–899, deci 950 nu se ciocnește cu niciuna.
 */
export const TRIAL_REMINDER_ID = 950;
const DAYS_BEFORE_END = 2;

interface AlarmApi {
  scheduleCapsule(o: { id: number; at: number; title: string; body: string }): Promise<void>;
  cancelCapsule(o: { id: number }): Promise<void>;
}
const Native = registerPlugin<AlarmApi>('Notifications');
const nativeOk = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Notifications');

/** Când sună memento-ul pentru proba pornită la `startAt`: cu 2 zile înainte de final, la 10 dimineața. */
export function trialReminderTime(startAt: number, trialDays = FALLBACK_TRIAL_DAYS): number {
  // O probă de 3 zile: memento-ul a doua zi, nu înainte de începutul ei.
  const d = new Date(startAt + Math.max(1, trialDays - DAYS_BEFORE_END) * 86_400_000);
  d.setHours(10, 0, 0, 0);
  return d.getTime();
}

/**
 * Programează memento-ul pentru proba din jurnal, dacă mai e în viitor. Se cheamă după
 * pornirea probei și la fiecare pornire a aplicației (Android pierde alarmele la repornire).
 */
export function scheduleTrialReminder(
  text: { title: string; body: string },
  now = Date.now(),
  log: readonly PaywallLogEntry[] = readPaywallLog()
): number | null {
  const start = log.find(e => e.event === 'trial_started');
  if (!start) return null;
  // Proba anulată de om (nu se mai reînnoiește): fără memento „începe plata” (V2-2).
  if (trialCancelled()) return null;
  const at = trialReminderTime(start.at, trialLength(start));
  if (at <= now) return null;
  if (nativeOk()) void Native.scheduleCapsule({ id: TRIAL_REMINDER_ID, at, ...text }).catch(() => {});
  return at;
}

const CANCELLED_KEY = 'cp.trial.cancelled';
function trialCancelled(): boolean {
  try { return localStorage.getItem(CANCELLED_KEY) === '1'; } catch { return false; }
}

/**
 * Play spune că abonamentul nu se mai reînnoiește (proba anulată) sau că nu mai e activ:
 * mementoul „După aceea începe abonamentul ales” ar minți, deci se anulează (Muse val 5, V2-2).
 */
export function cancelTrialReminder(): void {
  try { localStorage.setItem(CANCELLED_KEY, '1'); } catch { /* fără stocare */ }
  if (nativeOk()) void Native.cancelCapsule({ id: TRIAL_REMINDER_ID }).catch(() => {});
}
/** S-a reînnoit din nou (omul a reactivat): mementoul poate fi programat iar. */
export function clearTrialCancelled(): void {
  try { localStorage.removeItem(CANCELLED_KEY); } catch { /* fără stocare */ }
}

/**
 * Proba cerută, dar neconfirmată încă (plata PENDING sau ecranul Play închis de sistem). Fără ea,
 * o probă confirmată abia la reverificare nu lăsa nicio urmă: nici memento, nici data primei plăți.
 */
const EXPECTED_KEY = 'v38.pro.trialExpected';
const HOUR_MS = 3_600_000;
interface ExpectedTrial { planId: string; days: number; at: number }

export function expectTrial(planId: string, days: number, now = Date.now()): void {
  try { localStorage.setItem(EXPECTED_KEY, JSON.stringify({ planId, days, at: now })); } catch { /* fără stocare */ }
}
export function dropExpectedTrial(): void {
  try { localStorage.removeItem(EXPECTED_KEY); } catch { /* fără stocare */ }
}
function expectedTrial(): ExpectedTrial | null {
  try {
    const v = JSON.parse(localStorage.getItem(EXPECTED_KEY) ?? 'null') as ExpectedTrial | null;
    return v && typeof v.planId === 'string' && v.days > 0 && v.at > 0 ? v : null;
  } catch { return null; }
}

/**
 * Play spune acum ce plan e activ: dacă e cel cerut cu probă, o notează. Începutul e cel dat de Play;
 * fără el, momentul apăsării — cel mai devreme posibil, deci mementoul nu poate veni după prima plată.
 */
export function settleExpectedTrial(active: { productId: string | null; purchaseTime?: number }, now = Date.now()): boolean {
  const want = expectedTrial();
  if (!want || !active.productId) return false;
  dropExpectedTrial();
  if (active.productId !== want.planId) return false;
  const told = active.purchaseTime ?? 0;
  const start = told >= want.at - HOUR_MS && told <= now ? told : want.at;
  if (start + want.days * 24 * HOUR_MS <= now) return false;
  logPaywall('trial_started', want.planId, start, want.days);
  return true;
}

export async function settleTrialFromPlay(): Promise<boolean> {
  if (!expectedTrial()) return false;
  const answer = await queryActiveProductAnswer();
  return answer.answered ? settleExpectedTrial(answer) : false;
}

/** Când va suna mementoul probei în curs, sau `null` (fără probă, anulată, ori a trecut deja). */
export function trialReminderAt(now = Date.now(), log: readonly PaywallLogEntry[] = readPaywallLog()): number | null {
  const start = log.find(e => e.event === 'trial_started');
  if (!start || trialCancelled()) return null;
  const at = trialReminderTime(start.at, trialLength(start));
  return at > now ? at : null;
}
