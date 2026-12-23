/**
 * lumin/paywallMoment.ts
 * Când are voie să apară oferta Pro, și jurnalul local al momentelor.
 *
 * Nu e primul ecran după instalare. Ofertele automate (după o curățenie,
 * după o serie de decizii) sunt cel mult una pe sesiune și una pe zi.
 * Deschiderea din Setări nu trece pe aici: omul a cerut ecranul.
 *
 * Jurnalul stă pe telefon. Nu pleacă nicăieri. Se citește din Setări → Diagnostic.
 *
 * Pâlnia (audit 11 dec.): pe lângă jurnal, numărători pe săptămână (fără poze, fără nume, fără
 * identificatori), ca proprietarul să afle afișări → probe → cumpărări pe plan. Pornirile de probă
 * și cumpărările le dă exact și Play Console; afișările ofertei doar aplicația le știe. Omul le
 * poate trimite, dacă vrea, din Setări (funnelReport); altfel nu pleacă nimic.
 */
const DAY_KEY = 'cp.paywall.day';
const LOG_KEY = 'cp.paywall.log';
const CONTEXT_KEY = 'cp.paywall.context';
const MAX_LOG = 40;
const FUNNEL_KEY = 'cp.funnel.v1';
const MAX_WEEKS = 26;

export type PaywallEvent =
  | 'first_import'
  | 'first_sort'
  | 'first_cleanup'
  | 'paywall_shown'
  | 'paywall_dismissed'
  | 'trial_started'
  | 'purchase_monthly'
  | 'purchase_yearly'
  | 'purchase_lifetime'
  | 'purchase_cancelled'
  | 'restore_found';

export interface PaywallLogEntry {
  at: number;
  event: PaywallEvent;
  source: string;
  /** Doar la `trial_started`: câte zile are proba, din oferta Play (`trialDays`). */
  days?: number;
}

let sessionUsed = false;

function dayKey(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * Tăcerea după refuz (raportul Muse val 3, T2-3/T1-3, regula R4). `paywall_dismissed` se
 * scria pe toate căile, dar nicio regulă nu-l citea: un „Nu acum” manual nu oprea nimic,
 * iar panoul se putea deschide singur din nou în aceeași zi. Acum, după un refuz:
 * 48 de ore; al doilea în 7 zile: 7 zile; al treilea în 30 de zile: 30 de zile.
 * Privește doar ce deschide aplicația singură; ce cere omul se deschide oricând.
 */
export function paywallSilencedUntil(now = Date.now(), log = readPaywallLog()): number {
  const dismissals = log.filter(e => e.event === 'paywall_dismissed' && e.at <= now).map(e => e.at).sort((a, b) => b - a);
  if (!dismissals.length) return 0;
  const last = dismissals[0];
  const in30 = dismissals.filter(t => last - t < 30 * DAY).length;
  const in7 = dismissals.filter(t => last - t < 7 * DAY).length;
  const span = in30 >= 3 ? 30 * DAY : in7 >= 2 ? 7 * DAY : 48 * HOUR;
  return last + span;
}

export function paywallSilenced(now = Date.now()): boolean {
  return now < paywallSilencedUntil(now);
}

/**
 * Jurnalul comun al „cererilor mari” (raportul Muse val 4, U5-1/U5-6): oferta Pro afișată
 * și cererea de recenzie. Aceeași curățenie le pornea pe amândouă (1,2 s și 1,5 s), iar
 * cardul Play cădea peste panoul abia deschis. Acum una o amână pe cealaltă 48 de ore.
 */
const BIG_ASK_KEY = 'cp.bigAsk';
export const BIG_ASK_GAP_MS = 48 * HOUR;
export function markBigAsk(kind: 'paywall' | 'review', now = Date.now()): void {
  try { localStorage.setItem(BIG_ASK_KEY, JSON.stringify({ kind, at: now })); } catch { /* fără stocare */ }
}
export function lastBigAsk(): { kind: 'paywall' | 'review'; at: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(BIG_ASK_KEY) ?? 'null') as { kind: 'paywall' | 'review'; at: number } | null;
    return v && typeof v.at === 'number' ? v : null;
  } catch { return null; }
}
/** A fost o cerere de alt fel în ultimele 48 de ore? */
export function bigAskBlocks(kind: 'paywall' | 'review', now = Date.now()): boolean {
  const last = lastBigAsk();
  return !!last && last.kind !== kind && now - last.at < BIG_ASK_GAP_MS;
}

/** Poate apărea o ofertă automată acum? Dacă da, marchează ziua și sesiunea. */
export function claimPaywall(now = Date.now()): boolean {
  if (sessionUsed) return false;
  if (paywallSilenced(now)) return false;
  if (bigAskBlocks('paywall', now)) return false;
  try {
    if (localStorage.getItem(DAY_KEY) === dayKey(now)) return false;
    localStorage.setItem(DAY_KEY, dayKey(now));
  } catch {
    return false;
  }
  sessionUsed = true;
  return true;
}

/**
 * Sortarea a fost destul de bună ca să merite oferta? (R1b, în locul porții „începător”,
 * care îl excludea exact pe omul nou, la prima lui sortare reușită — T2-1.)
 */
export function sortEarnedOffer(decisions: number, percent: number | null): boolean {
  if (decisions < 7) return false;
  return percent === null ? decisions >= 15 : percent >= 70 || decisions >= 15;
}

/** Doar pentru teste: o sesiune nouă. */
export function resetPaywallSession(): void {
  sessionUsed = false;
}

export function setPaywallContext(text: string): void {
  try { localStorage.setItem(CONTEXT_KEY, text); } catch { /* fără stocare */ }
}

export function clearPaywallContext(): void {
  try { localStorage.removeItem(CONTEXT_KEY); } catch { /* fără stocare */ }
}

export function readPaywallContext(): string {
  try { return localStorage.getItem(CONTEXT_KEY) ?? ''; } catch { return ''; }
}

export function logPaywall(event: PaywallEvent, source: string, now = Date.now(), days?: number): void {
  if (event === 'paywall_shown') markBigAsk('paywall', now);
  const entry: PaywallLogEntry = { at: now, event, source, ...(days && days > 0 ? { days } : {}) };
  try {
    const prev = readPaywallLog();
    localStorage.setItem(LOG_KEY, JSON.stringify([entry, ...prev].slice(0, MAX_LOG)));
  } catch { /* fără stocare */ }
  countFunnel(event, now);
}

/** Săptămâna ISO („2026-W50”), aceeași pe care o folosește Play Console în rapoarte. */
export function isoWeek(now: number): string {
  const d = new Date(now);
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day + 3);
  const firstThursday = new Date(d.getFullYear(), 0, 4);
  const week = 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 86_400_000 - 3 + ((firstThursday.getDay() + 6) % 7)) / 7);
  return `${d.getFullYear()}-W${String(week).padStart(2, '0')}`;
}

export type FunnelWeek = { week: string } & Partial<Record<PaywallEvent, number>>;

export function readFunnel(): FunnelWeek[] {
  try {
    const raw = JSON.parse(localStorage.getItem(FUNNEL_KEY) ?? '{}') as Record<string, Partial<Record<PaywallEvent, number>>>;
    return Object.entries(raw).map(([week, c]) => ({ week, ...c })).sort((a, b) => a.week.localeCompare(b.week));
  } catch {
    return [];
  }
}

function countFunnel(event: PaywallEvent, now: number): boolean {
  try {
    const raw = JSON.parse(localStorage.getItem(FUNNEL_KEY) ?? '{}') as Record<string, Partial<Record<PaywallEvent, number>>>;
    const w = isoWeek(now);
    raw[w] = { ...raw[w], [event]: (raw[w]?.[event] ?? 0) + 1 };
    const keep = Object.keys(raw).sort().slice(-MAX_WEEKS);
    localStorage.setItem(FUNNEL_KEY, JSON.stringify(Object.fromEntries(keep.map(k => [k, raw[k]]))));
    return true;
  } catch { return false; }
}

export type ActivationEvent = 'first_import' | 'first_sort' | 'first_cleanup';

/**
 * Capul pâlniei (12 dec. 2026): primul import încheiat cu poze, prima decizie
 * de sortare, prima curățenie dusă la capăt — fiecare o singură dată pe
 * telefon, numărat în săptămâna în care s-a întâmplat. Fără ele, raportul
 * începea la afișarea ofertei și nu se vedea unde se pierd oamenii.
 */
export function markActivation(event: ActivationEvent, now = Date.now()): void {
  const flag = `cp.act.${event}`;
  try {
    if (localStorage.getItem(flag)) return;
  } catch {
    return;
  }
  // Întâi numărătoarea, apoi steagul (Muse val 2, S10-7): o numărătoare picată (cota
  // plină) lăsa steagul pus, iar evenimentul se pierdea definitiv.
  if (!countFunnel(event, now)) return;
  try { localStorage.setItem(flag, '1'); } catch { /* fără stocare */ }
}

/** Rezumatul de trimis (opțional): doar numărători pe săptămână, nimic despre poze sau om. */
export function funnelReport(version: string): string {
  const cols: PaywallEvent[] = ['first_import', 'first_sort', 'first_cleanup', 'paywall_shown', 'paywall_dismissed', 'trial_started', 'purchase_monthly', 'purchase_yearly', 'purchase_lifetime', 'purchase_cancelled', 'restore_found'];
  const lines = [`cherrypic-funnel v1 · ${version}`, ['week', ...cols].join(',')];
  for (const w of readFunnel()) lines.push([w.week, ...cols.map(c => w[c] ?? 0)].join(','));
  return lines.join('\n');
}

export function readPaywallLog(): PaywallLogEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((e): e is PaywallLogEntry => !!e && typeof e.event === 'string' && typeof e.at === 'number');
  } catch {
    return [];
  }
}

/** ID-ul Play → evenimentul de cumpărare. Necunoscut = null (nu inventăm un plan). */
export function purchaseEvent(planId: string | undefined): PaywallEvent | null {
  if (planId === 'lumin_premium_monthly') return 'purchase_monthly';
  if (planId === 'lumin_premium_yearly') return 'purchase_yearly';
  if (planId === 'cherrypic_pro_forever') return 'purchase_lifetime';
  return null;
}

/**
 * Câte zile mai are proba gratuită (pornită de pe telefonul acesta), sau `null`.
 * Din jurnalul local: începutul probei + durata ei. Nu știe de o anulare făcută în
 * Play, așa că apelantul o arată doar cât abonamentul e activ.
 */
/**
 * Durata probei vine din oferta Play (salvată la pornire, `days`). 7 e doar rezerva pentru
 * probele pornite înainte de această salvare (jurnale vechi, fără `days`), nu o sursă de adevăr.
 */
export const FALLBACK_TRIAL_DAYS = 7;
export function trialLength(entry: Pick<PaywallLogEntry, 'days'>): number {
  return entry.days && entry.days > 0 ? entry.days : FALLBACK_TRIAL_DAYS;
}
/** Când se termină proba din jurnal (= prima plată), sau null fără probă (AB-P1/P4). */
export function trialEndAt(log: readonly PaywallLogEntry[] = readPaywallLog()): number | null {
  const start = log.find(e => e.event === 'trial_started');
  return start ? start.at + trialLength(start) * 86_400_000 : null;
}
export function trialDaysLeft(now = Date.now(), log: readonly PaywallLogEntry[] = readPaywallLog()): number | null {
  const start = log.find(e => e.event === 'trial_started');
  if (!start) return null;
  const days = trialLength(start);
  const left = Math.ceil((start.at + days * 86_400_000 - now) / 86_400_000);
  return left > 0 && left <= days ? left : null;
}
