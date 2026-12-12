import { useEffect, useState } from 'react';
import { AI_WEEK_FETCH, aiWeekSummary, recentAiActivity } from '../core/aiJournal';
import { plural } from '../i18n';
import { useTr } from './context';
import { useLx } from './lxStore';

/**
 * lumin/CuratorHero.tsx
 * Raportul curatorului, pe Azi (redesign v2): cât a lucrat AI-ul în ultimele
 * 7 zile, din jurnalul real de activitate — nu cifre de prezentare. Fără
 * activitate recentă, nu se randează nimic: ecranul rămâne cel de azi.
 * Butonul duce pe pagina „AI-ul tău", unde fiecare faptă se poate verifica.
 */
export function CuratorHero() {
  const tr = useTr();
  const setTab = useLx(s => s.setTab);
  const [stats, setStats] = useState<{ photos: number; series: number; redecided: number } | null>(null);
  useEffect(() => {
    let live = true;
    void recentAiActivity(AI_WEEK_FETCH).then(rows => {
      if (!live) return;
      // Aceeași numărătoare ca rezumatul din jurnal (core/aiJournal):
      // la serii contează pozele cu starea schimbată, nu toți membrii.
      const s = aiWeekSummary(rows);
      setStats({ photos: s.photos, series: s.series, redecided: s.redecided });
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (!stats || stats.photos === 0) return null;
  return (
    <section className="lx-card lx-curator">
      <div className="lx-curator-top">
        <span className="lx-curator-orb" aria-hidden="true" />
        <div className="lx-curator-text">
          <h2 className="lx-curator-title">{tr(plural(stats.photos, 'lx.curator.sorted.one', 'lx.curator.sorted'), { count: stats.photos })}</h2>
          <p className="lx-sub">{tr('lx.curator.sub')}</p>
        </div>
      </div>
      <div className="lx-curator-pills">
        {stats.series > 0 && <span className="lx-pill ok">{tr(plural(stats.series, 'lx.curator.series.one', 'lx.curator.series'), { count: stats.series })}</span>}
        {stats.redecided > 0 && <span className="lx-pill">{tr(plural(stats.redecided, 'lx.curator.redecided.one', 'lx.curator.redecided'), { count: stats.redecided })}</span>}
      </div>
      <button className="lx-btn primary" onClick={() => setTab('ai')}>{tr('lx.curator.see')}</button>
    </section>
  );
}
