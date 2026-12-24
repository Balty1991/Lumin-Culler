import '../lumin/v38-pro.css';
import { useEffect, useState } from 'react';
import { AI_WEEK_FETCH, recentAiActivity } from '../core/aiJournal';
import { db } from '../core/db';
import { estimateSecondsSaved, medianDecisionSeconds } from '../core/decisionPace';
import { formatBytes, freedSummary } from '../core/freedSpace';
import { formatSpan } from '../core/formatTime';
import { monthBounds, summarizeProMonth } from '../core/proMonth';
import { readShadowState, shadowProgress, SHADOW_MIN_DAYS, SHADOW_MIN_DECISIONS, type ShadowCategory } from '../core/shadowMode';
import { hasProUse, readProUse, type ProUse } from '../core/proUse';
import { intlTag, plural, t } from '../i18n';
import { readTwin } from '../lumin/twin';
import { useStore } from '../state/store';

const MB = 1_048_576;
const NO_USE: ProUse = { cleanups: 0, cleanedPhotos: 0, decided: 0, creations: 0, albums: 0, monthAlbums: 0 };

export interface ProMonthData {
  count: number;
  days: number;
  freed: number;
  percent: number | null;
  seconds: number | null;
  /** Doar ce vine din abonament (core/proUse.ts), separat de ce lucrează și gratuit. */
  use?: ProUse;
  /** AB-P3: în primele 7 zile ale lunii, fără nimic nou, cardul arată luna trecută — etichetat. */
  lastMonth?: boolean;
  /** AB-P2: progresul umbrei celei mai avansate categorii (doar când pilotul n-a lucrat încă). */
  learning?: { category: ShadowCategory; decisions: number; days: number } | null;
}

const LAST_MONTH_DAYS = 7;

/** Categoria de umbră cu cele mai multe verdicte — de ce pilotul n-a lucrat încă, în cifrele omului. */
export function shadowLearning(now: number): ProMonthData['learning'] {
  const state = readShadowState();
  let best: ProMonthData['learning'] = null;
  for (const category of Object.keys(state.stats) as ShadowCategory[]) {
    const pr = shadowProgress(state.stats[category], now);
    if (pr.ready || pr.decisions <= 0) continue;
    if (!best || pr.decisions > best.decisions) best = { category, decisions: pr.decisions, days: pr.days };
  }
  return best;
}

/** Citirea, separată de randare (testată prin `ProThisMonthView`). */
async function loadProMonth(now: number): Promise<ProMonthData> {
  const entries = await recentAiActivity(AI_WEEK_FETCH);
  let at = now;
  let { count, days } = summarizeProMonth(entries, at);
  let freed = freedSummary(at).month;
  let lastMonth = false;
  if (count === 0 && freed < MB && !hasProUse(readProUse(at)) && new Date(now).getDate() <= LAST_MONTH_DAYS) {
    const prev = monthBounds(now).start - 1;
    const p = summarizeProMonth(entries, prev);
    const pf = freedSummary(prev).month;
    if (p.count > 0 || pf >= MB || hasProUse(readProUse(prev))) { at = prev; ({ count, days } = p); freed = pf; lastMonth = true; }
  }
  let pace: number | null = null;
  try { pace = medianDecisionSeconds((await db.corrections.orderBy('ts').toArray()).map(r => r.ts)); } catch { /* fără ritm, fără rândul de timp */ }
  return {
    count, days, freed, percent: readTwin().percent, seconds: estimateSecondsSaved(count, pace),
    lastMonth, use: readProUse(at), learning: count === 0 ? shadowLearning(now) : null
  };
}

/**
 * „Pro luna asta” (val 9, Y2-4): raportul lunii pentru ABONAȚI, în cifrele lor reale.
 * Neabonaților nu li se arată nimic, nici în panou: pentru ei rândurile ar fi goale sau
 * contrafactuale („atât ar fi hotărât pilotul”) — o cifră despre ceva ce nu s-a întâmplat.
 * Pe Azi și pe „AI-ul tău” nu apare fără cel puțin un rând; în panou, starea goală e o linie.
 */
export function ProThisMonth({ variant }: { variant: 'today' | 'panel' | 'brain' }) {
  const premiumLocked = useStore(s => s.premiumLocked);
  const [data, setData] = useState<ProMonthData | null>(null);
  useEffect(() => {
    if (premiumLocked) return;
    let alive = true;
    void loadProMonth(Date.now()).then(d => { if (alive) setData(d); }).catch(() => undefined);
    return () => { alive = false; };
  }, [premiumLocked]);
  if (premiumLocked || !data) return null;
  return <ProThisMonthView variant={variant} data={data} now={Date.now()} />;
}

export function ProThisMonthView({ variant, data, now }: { variant: 'today' | 'panel' | 'brain'; data: ProMonthData; now: number }) {
  const locale = useStore(s => s.locale);
  const tr = (key: string, params?: Record<string, string | number>) => t(locale, key, params);
  const rows: { num: string; label: string; sub?: string }[] = [];
  const use = data.use ?? NO_USE;
  const n = (v: number) => v.toLocaleString(intlTag(locale));
  // Întâi ce a plătit omul: fiecare rând e o faptă numărată când s-a întâmplat. Fără fapte, fără rând.
  const pro: { num: string; label: string }[] = [];
  if (use.cleanups) pro.push({ num: n(use.cleanedPhotos), label: tr(plural(use.cleanups, 'v38.pro.month.clean.one', 'v38.pro.month.clean.other'), { count: use.cleanups }) });
  if (use.decided) pro.push({ num: n(use.decided), label: tr(plural(use.decided, 'v38.pro.month.decided.one', 'v38.pro.month.decided.other'), { count: use.decided }) });
  if (use.creations) pro.push({ num: n(use.creations), label: tr(plural(use.creations, 'v38.pro.month.creations.one', 'v38.pro.month.creations.other'), { count: use.creations }) });
  if (use.albums) pro.push({ num: n(use.albums), label: tr(plural(use.albums, 'v38.pro.month.albums.one', 'v38.pro.month.albums.other'), { count: use.albums }) });
  if (use.monthAlbums) pro.push({ num: n(use.monthAlbums), label: tr(plural(use.monthAlbums, 'v39.album.pro.one', 'v39.album.pro.other'), { count: use.monthAlbums }) });
  if (data.count >= 1) {
    rows.push({
      num: data.count.toLocaleString(intlTag(locale)),
      label: tr(data.count === 1 ? 'premium.month.autoLabelOne' : 'premium.month.autoLabel'),
      sub: tr(data.days === 1 ? 'premium.month.autoDaysOne' : 'premium.month.autoDays', { days: data.days })
    });
  }
  if (data.freed >= MB) rows.push({ num: formatBytes(data.freed, locale), label: tr(data.lastMonth ? 'premium.month.freedLabelLast' : 'premium.month.freedLabel') });
  if (data.percent !== null) rows.push({ num: `${data.percent}%`, label: tr('premium.month.agreeLabel') });
  if (data.count >= 1 && data.seconds !== null) rows.push({ num: `≈ ${formatSpan(data.seconds)}`, label: tr('premium.month.timeLabel') });
  // AB-P2: în panou, cât pilotul n-a hotărât nimic, de ce — cu cifrele umbrei lui.
  const learning = variant === 'panel' && data.count === 0 && data.learning
    ? <p className="lx-hint pro-month-learning">{tr('premium.month.learning', {
        decisions: Math.min(data.learning.decisions, SHADOW_MIN_DECISIONS), need: SHADOW_MIN_DECISIONS,
        days: Math.min(data.learning.days, SHADOW_MIN_DAYS), needDays: SHADOW_MIN_DAYS,
        cat: tr(`lx.shadow.cat.${data.learning.category}`)
      })}</p>
    : null;
  if (!rows.length && !pro.length) {
    return variant === 'panel' ? <><p className="lx-hint pro-month-empty">{tr('premium.month.empty')}</p>{learning}</> : null;
  }
  const monthAt = data.lastMonth ? monthBounds(now).start - 1 : now;
  const month = new Intl.DateTimeFormat(intlTag(locale), { month: 'long', year: 'numeric' }).format(monthAt);
  const title = tr(data.lastMonth ? 'premium.month.lastTitle' : 'premium.month.title', { month });
  return (
    <section className="v38p-month" aria-label={title}>
      <span className="pro-month-title">{title}</span>
      {pro.length > 0 && (
        <div className="v38p-month-pro">{pro.map(r => <div key={r.label}><b>{r.num}</b><span>{r.label}</span></div>)}</div>
      )}
      {/* Pilotul, acordul și spațiul total sunt ale tuturor: spuse separat, nu trecute în contul Pro. */}
      {pro.length > 0 && rows.length > 0 && <span className="v38p-small">{tr('v38.pro.month.rest')}</span>}
      {rows.map(r => (
        <div key={r.label} className="pro-month-row">
          <b>{r.num}</b>
          <span>{r.label}{r.sub && <small>{r.sub}</small>}</span>
        </div>
      ))}
      {learning}
    </section>
  );
}
