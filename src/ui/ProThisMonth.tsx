import { useEffect, useState } from 'react';
import { AI_WEEK_FETCH, recentAiActivity } from '../core/aiJournal';
import { db } from '../core/db';
import { estimateSecondsSaved, medianDecisionSeconds } from '../core/decisionPace';
import { formatBytes, freedSummary } from '../core/freedSpace';
import { formatSpan } from '../core/formatTime';
import { summarizeProMonth } from '../core/proMonth';
import { intlTag, t } from '../i18n';
import { readTwin } from '../lumin/twin';
import { useStore } from '../state/store';

const MB = 1_048_576;

export interface ProMonthData {
  count: number;
  days: number;
  freed: number;
  percent: number | null;
  seconds: number | null;
}

/** Citirea, separată de randare (testată prin `ProThisMonthView`). */
async function loadProMonth(now: number): Promise<ProMonthData> {
  const entries = await recentAiActivity(AI_WEEK_FETCH);
  const { count, days } = summarizeProMonth(entries, now);
  let pace: number | null = null;
  try { pace = medianDecisionSeconds((await db.corrections.orderBy('ts').toArray()).map(r => r.ts)); } catch { /* fără ritm, fără rândul de timp */ }
  return { count, days, freed: freedSummary(now).month, percent: readTwin().percent, seconds: estimateSecondsSaved(count, pace) };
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
  if (data.count >= 1) {
    rows.push({
      num: data.count.toLocaleString(intlTag(locale)),
      label: tr(data.count === 1 ? 'premium.month.autoLabelOne' : 'premium.month.autoLabel'),
      sub: tr(data.days === 1 ? 'premium.month.autoDaysOne' : 'premium.month.autoDays', { days: data.days })
    });
  }
  if (data.freed >= MB) rows.push({ num: formatBytes(data.freed, locale), label: tr('premium.month.freedLabel') });
  if (data.percent !== null) rows.push({ num: `${data.percent}%`, label: tr('premium.month.agreeLabel') });
  if (data.count >= 1 && data.seconds !== null) rows.push({ num: `≈ ${formatSpan(data.seconds)}`, label: tr('premium.month.timeLabel') });
  if (!rows.length) {
    return variant === 'panel' ? <p className="lx-hint pro-month-empty">{tr('premium.month.empty')}</p> : null;
  }
  const month = new Intl.DateTimeFormat(intlTag(locale), { month: 'long', year: 'numeric' }).format(now);
  return (
    <section className={variant === 'panel' ? 'pro-month' : 'lx-card pro-month'} aria-label={tr('premium.month.title', { month })}>
      <span className="pro-month-title">{tr('premium.month.title', { month })}</span>
      {rows.map(r => (
        <div key={r.label} className="pro-month-row">
          <b>{r.num}</b>
          <span>{r.label}{r.sub && <small>{r.sub}</small>}</span>
        </div>
      ))}
    </section>
  );
}
