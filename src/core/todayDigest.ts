/**
 * core/todayDigest.ts
 * „Ziua de azi”: pozele făcute azi, câte a păstrat AI-ul și câte mai ai de
 * văzut. Plus puntea spre notificarea de seară (plugins/DailyDigestReceiver.kt).
 *
 * Scopul aplicației, spus de utilizator: „fac multe poze, dar uit să le
 * sortez; din 20–30 pe zi aș opri 3–5”. Ziua e unitatea firească: puține
 * poze, o decizie de 30 de secunde, în fiecare seară.
 */
import { registerPlugin, Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { t, type Locale } from '../i18n';
import { isReviewQueue } from './singletonVerdict';

export interface DayPhoto {
  id: string;
  capturedAt?: number;
  status: string;
  aside?: string;
}

export interface DayStats {
  total: number;
  kept: number;
  rejected: number;
  /** Pozele de azi care încă așteaptă un „da” sau „nu” de la om. */
  reviewIds: string[];
  keptIds: string[];
}

// Ultima zi calculată [început, ziua următoare): apelată pentru fiecare poză (Azi, povești, zile),
// de obicei în ordinea timpului — o comparație în loc de un Date nou la 30.000 de poze.
let dayLo = NaN;
let dayHi = NaN;
export function startOfDay(at: number = Date.now()): number {
  if (at >= dayLo && at < dayHi) return dayLo;
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  const lo = d.getTime();
  d.setDate(d.getDate() + 1); // ziua următoare, corect și la schimbarea orei
  dayLo = lo;
  dayHi = d.getTime();
  return lo;
}

/**
 * Cheia zilei unei poze: miezul nopții (în fusul curent) al DATEI CALENDARISTICE
 * a pozei. Când poza își cunoaște fusul capturii (capturedOffsetMin), data ei
 * calendaristică e cea din fusul capturii — o poză făcută la 23:30 la Tokyo
 * rămâne pe ziua ei de Tokyo și când o privești din București, nu sare pe
 * ziua următoare/anterioară după fusul telefonului. Cheia rămâne miezul
 * nopții local al aceleiași date, ca etichetele de zi să se randeze corect.
 * Fără decalaj cunoscut: comportamentul istoric (ziua în fusul curent).
 */
export function dayKeyFor(at: number, offsetMin?: number): number {
  if (offsetMin === undefined || !Number.isFinite(offsetMin)) return startOfDay(at);
  const shifted = new Date(at + offsetMin * 60_000);
  return new Date(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()).getTime();
}

export function dayStats(photos: readonly DayPhoto[], now: number = Date.now()): DayStats {
  const from = startOfDay(now);
  const today = photos.filter(p => p.capturedAt !== undefined && p.capturedAt >= from && p.capturedAt <= now && !p.aside);
  return {
    total: today.length,
    kept: today.filter(p => p.status === 'selected').length,
    rejected: today.filter(p => p.status === 'rejected').length,
    reviewIds: today.filter(p => p.status === 'review' && isReviewQueue(p)).map(p => p.id),
    keptIds: today.filter(p => p.status === 'selected').map(p => p.id)
  };
}

interface DigestPluginApi {
  scheduleDailyDigest(options: { hour: number; minute: number; title: string; body: string; channelName: string; shareLabel?: string; dayLabel?: string }): Promise<void>;
  cancelDailyDigest(): Promise<void>;
  setDailyAssistant(options: { day: string; title: string; body: string; action: string; known: number }): Promise<void>;
  setWeekNote(options: { day: string; title: string; body: string }): Promise<void>;
  scheduleMorningMemory(options: { hour: number; minute: number; texts: Record<string, string>; picks: Record<string, { uri: string; years: number }> }): Promise<void>;
  consumeLaunchAction(): Promise<{ action?: string }>;
  updateWidget(options: { title: string; subtitle: string; uri?: string; shareLabel?: string }): Promise<void>;
  addListener(event: 'launchAction', cb: (data: { action: string }) => void): Promise<PluginListenerHandle>;
}

const Native = registerPlugin<DigestPluginApi>('Notifications');

function available(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Notifications');
}

/** Ora notificării de seară: după ce s-a făcut ziua, înainte de somn. */
export const DIGEST_HOUR = 20;
export const DIGEST_MINUTE = 30;

export const eveningTexts = (locale: Locale) => ({
  title: t(locale, 'lx.twin.notify.title'), body: t(locale, 'lx.twin.notify.body'), channelName: t(locale, 'today.notify.channel'),
  shareLabel: t(locale, 'lx.notify.share'), dayLabel: t(locale, 'lx.notify.day')
});

const EVENING_OFF_KEY = 'cp.evening.off';
/** Anunțul de seară, oprit de om din Setări. */
export function eveningOff(): boolean { try { return localStorage.getItem(EVENING_OFF_KEY) === '1'; } catch { return false; } }
export async function setEveningOff(off: boolean): Promise<void> {
  try { if (off) localStorage.setItem(EVENING_OFF_KEY, '1'); else localStorage.removeItem(EVENING_OFF_KEY); } catch { /* fără stocare */ }
  if (off && available()) await Native.cancelDailyDigest().catch(() => undefined);
}

export async function scheduleDailyDigest(texts: { title: string; body: string; channelName: string; shareLabel?: string; dayLabel?: string }): Promise<void> {
  if (!available() || eveningOff()) return;
  try {
    await Native.scheduleDailyDigest({ hour: DIGEST_HOUR, minute: DIGEST_MINUTE, ...texts });
  } catch {
    // fără notificare de seară, aplicația merge la fel
  }
}

/**
 * Mesajul de seară al copiei (lumin/dailyAssistant.ts), pentru ziua `day`
 * („2026-11-27”). Titlu gol = azi nu e nimic nou de spus: notificarea tace.
 * `known` = pozele de azi deja cunoscute, ca nativul să vorbească doar despre ce e nou.
 */
export async function setDailyAssistant(options: { day: string; title: string; body: string; action: string; known: number }): Promise<void> {
  if (!available()) return;
  try {
    await Native.setDailyAssistant(options);
  } catch {
    // o versiune nativă mai veche: rămâne notificarea de seară obișnuită
  }
}

/** Mesajul de duminică seara pentru cine n-a deschis aplicația (lumin/weekOrder.ts: weekNote). Unul singur, mereu cel mai nou. */
export async function setWeekNote(options: { day: string; title: string; body: string }): Promise<void> {
  if (!available()) return;
  try { await Native.setWeekNote(options); } catch { /* o versiune nativă mai veche: duminica tace, ca până acum */ }
}

/** „Acum un an”, dimineața (MorningMemoryReceiver.kt): după ce te-ai trezit, înainte de muncă. */
export const MEMORY_HOUR = 9;
export const MEMORY_MINUTE = 15;

export async function scheduleMorningMemory(texts: Record<string, string>, picks: Record<string, { uri: string; years: number }>): Promise<void> {
  if (!available()) return;
  try {
    await Native.scheduleMorningMemory({ hour: MEMORY_HOUR, minute: MEMORY_MINUTE, texts, picks });
  } catch {
    // o versiune nativă mai veche: fără amintirea de dimineață
  }
}

/**
 * Cu ce a fost deschisă aplicația din notificarea de seară sau din widget:
 * „today” (sortează ziua), „review_today” (pozele de ales ale zilei), „review_week” (cele ale săptămânii), „share_pod” (trimite poza zilei), „see_day” (vezi ziua).
 */
export type LaunchAction = 'today' | 'review_today' | 'review_week' | 'share_pod' | 'see_day' | 'share_memory' | 'see_memory' | 'search' | 'map' | 'month_album';
/** „search” și „map” vin din scurtăturile de pe iconiță (res/xml/shortcuts.xml). */
const LAUNCH_ACTIONS: readonly string[] = ['today', 'review_today', 'review_week', 'share_pod', 'see_day', 'share_memory', 'see_memory', 'search', 'map', 'month_album'];

/** „month_album:2026-12” → acțiunea și albumul ei; o acțiune necunoscută → null. */
export function parseLaunchAction(raw: string | undefined): { action: LaunchAction; arg?: string } | null {
  const [action, arg] = (raw ?? '').split(':');
  return LAUNCH_ACTIONS.includes(action) ? { action: action as LaunchAction, ...(arg ? { arg } : {}) } : null;
}

/** Cheamă `cb` când aplicația e deschisă din notificarea „Ziua de azi” sau din widget (la pornire sau din fundal). */
export async function onTodayLaunch(cb: (action: LaunchAction, arg?: string) => void): Promise<() => void> {
  if (!available()) return () => {};
  const run = (raw?: string) => { const l = parseLaunchAction(raw); if (l) cb(l.action, l.arg); };
  let handle: PluginListenerHandle | null = null;
  try {
    handle = await Native.addListener('launchAction', data => run(data.action));
    const first = await Native.consumeLaunchAction();
    run(first.action);
  } catch {
    // plugin vechi: doar fără deschiderea directă
  }
  return () => { void handle?.remove(); };
}

/** Widgetul de pe ecranul telefonului: textul și poza zilei (LuminWidgetProvider.kt). */
export async function updateHomeWidget(options: { title: string; subtitle: string; uri?: string; shareLabel?: string }): Promise<void> {
  if (!available()) return;
  try {
    await Native.updateWidget(options);
  } catch {
    // o versiune nativă mai veche, fără widget: nimic de făcut
  }
}
