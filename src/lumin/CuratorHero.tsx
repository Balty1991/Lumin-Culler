import { useEffect, useState } from 'react';
import { AI_WEEK_FETCH, aiWeekSummary, recentAiActivity } from '../core/aiJournal';
import { readTwin } from './twin';
import { plural } from '../i18n';
import { useTr } from './context';
import { useLx } from './lxStore';

/**
 * lumin/CuratorHero.tsx
 * Raportul curatorului, pe Azi (redesign v2/v3): cât a lucrat AI-ul în
 * ultimele 7 zile, din jurnalul real de activitate — nu cifre de prezentare.
 * Inelul arată procentul REAL cu care hotărârile AI-ului au coincis cu ale
 * tale (gemănul digital, aceeași măsurătoare ca pe pagina „AI-ul tău");
 * fără destule hotărâri măsurate, inelul e doar cadru și în mijloc stă
 * numărul de poze sortate. Fără activitate recentă nu se randează nimic.
 * Rândul plat de jos duce pe pagina „AI-ul tău", unde fiecare faptă se poate
 * verifica (val 3: fără buton principal propriu — card de stare, nu de acțiune).
 */
const RING_R = 30;
const RING_C = 2 * Math.PI * RING_R;

export function CuratorHero() {
  const tr = useTr();
  const setTab = useLx(s => s.setTab);
  const [data, setData] = useState<{
    photos: number; series: number; redecided: number;
    lastSeries: { count: number; kept: number } | null;
  } | null>(null);
  const [twin] = useState(() => { try { return readTwin(); } catch { return null; } });
  useEffect(() => {
    let live = true;
    void recentAiActivity(AI_WEEK_FETCH).then(rows => {
      if (!live) return;
      // Aceeași numărătoare ca rezumatul din jurnal (core/aiJournal):
      // la serii contează pozele cu starea schimbată, nu toți membrii.
      const s = aiWeekSummary(rows);
      const last = [...rows].reverse().find(r => r.kind === 'series');
      setData({
        photos: s.photos, series: s.series, redecided: s.redecided,
        lastSeries: last ? { count: last.count ?? 0, kept: Math.max(0, (last.count ?? 0) - (last.changed ?? 0)) } : null
      });
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (!data || data.photos === 0) return null;
  const pct = twin?.percent ?? null;
  const arc = pct ?? 100;
  return (
    <section className="lx-card lx-curator-v3">
      <div className="lx-hero3-top">
        <div className={pct === null ? 'lx-ring dim' : 'lx-ring'} aria-hidden="true">
          <svg viewBox="0 0 72 72">
            <circle className="lx-ring-track" cx="36" cy="36" r={RING_R} />
            <circle className="lx-ring-arc" cx="36" cy="36" r={RING_R}
              strokeDasharray={RING_C} strokeDashoffset={RING_C * (1 - arc / 100)} />
          </svg>
          <span className="lx-ring-num">{pct !== null ? `${pct}%` : data.photos}</span>
        </div>
        <div className="lx-curator-text">
          {/* Schița r3-1, exact: fără antet mic, titlul cardului de stare și linia cu
              numărul real de poze puse în ordine săptămâna asta. Fără procent măsurat,
              titlul rămâne numărul de poze sortate (nu inventăm procente). Dalele bento
              au ieșit: detaliile lor (serii, re-hotărâri) stau în jurnalul din pagina AI. */}
          <h2 className="lx-curator-title">
            {pct !== null ? tr('lx.curator.knowsYou') : tr(plural(data.photos, 'lx.curator.sorted.one', 'lx.curator.sorted'), { count: data.photos })}
          </h2>
          <p className="lx-sub">{pct !== null
            ? tr(plural(data.photos, 'lx.curator.weekLine.one', 'lx.curator.weekLine'), { count: data.photos })
            : tr('lx.curator.sub')}</p>
        </div>
      </div>
      {/* Val 3 (schița r3): cardul de stare nu are buton principal propriu — acțiunea
          principală a ecranului stă în cardul zilei. Aici doar un rând plat de
          navigare, cu săgeată, ca în schiță. */}
      <button className="lx-curator-see" onClick={() => setTab('ai')}>
        <span>{tr('lx.curator.see')}</span>
        <span className="lx-chev" aria-hidden="true">›</span>
      </button>
    </section>
  );
}
