import { useMemo, useState } from 'react';
import { settleFreeCleanup, useStore } from '../state/store';
import { useLxPhotos } from './useLxPhotos';
import { useLx } from './lxStore';
import { useTr } from './context';
import { formatBytes } from '../core/freedSpace';
import { cleanReports, dailyDone, markDailyDone, markWeeklyDone, weeklyDone } from './weeklyReport';
import { Thumb } from './Thumb';
import { photoTime } from './days';
import { intlTag } from '../i18n';
import { rejectWhyKey } from './reasons';

/**
 * lumin/WeeklyClean.tsx
 * „Curățenia săptămânii” pe ecran: ce a pregătit Pilotul din ultimele șapte zile,
 * câteva miniaturi, cât eliberează și un singur buton. Omul poate vedea tot
 * înainte; ștergerea trece prin confirmarea Android și prin coșul galeriei.
 * Pro: în fiecare săptămână. Gratuit: intră la curățenia gratuită a lunii.
 */
/**
 * După „Vezi raportul” din Azi: fila Curățenie se deschide, iar aici se derulează la primul
 * raport (al zilei sau al săptămânii) și se evidențiază scurt. Fila se randează după schimbare,
 * așa că se caută cardul câteva cadre la rând.
 */
export function revealCleanReport(): void {
  let tries = 0;
  const seek = () => {
    const el = document.querySelector<HTMLElement>('[data-clean-report]');
    if (!el) { if (++tries < 60) requestAnimationFrame(seek); return; }
    // Cardurile stau strânse în „Alte feluri de a curăța”: întâi se deschide sertarul.
    el.closest('details')?.setAttribute('open', '');
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el.classList.remove('lx-flash'); void el.offsetWidth; el.classList.add('lx-flash');
    window.setTimeout(() => el.classList.remove('lx-flash'), 1800);
  };
  requestAnimationFrame(seek);
}

/** `daily`: „Curățenia zilei” — doar pozele de azi, fără prag minim (cerut: „fă și curățenia zilei”). */
export function WeeklyClean({ daily = false }: { daily?: boolean } = {}) {
  const tr = useTr();
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const premiumLocked = useStore(s => s.premiumLocked);
  const [busy, setBusy] = useState(false);
  const [freed, setFreed] = useState<{ count: number; bytes: number } | null>(null);
  // Fără aceeași poză în ambele carduri: cât e de făcut ziua, săptămâna ia zilele dinainte.
  const reports = useMemo(() => cleanReports(photos), [photos]);
  const report = daily ? reports.daily : reports.weekly;
  const k = daily ? 'lx.daily' : 'lx.weekly';
  const isDone = daily ? dailyDone : weeklyDone;
  const markDone = daily ? markDailyDone : markWeeklyDone;

  if (freed) return (
    <section className="lx-card lx-weekly" role="status">
      <span className="lx-eyebrow">{tr(`${k}.eyebrow`)}</span>
      <b>{tr(`${k}.done`, { count: freed.count })}</b>
      {freed.bytes > 0 && <span>{tr('lx.weekly.freed', { size: formatBytes(freed.bytes, locale) })}</span>}
    </section>
  );
  if (report.photos.length < (daily ? 1 : 3) || isDone(report.week)) return null;

  const ids = report.photos.map(p => p.id);
  const when = (p: (typeof report.photos)[number]) => { const t = photoTime(p); return t ? new Date(t).toLocaleString(intlTag(locale), daily ? { hour: '2-digit', minute: '2-digit' } : { weekday: 'long', day: 'numeric', month: 'long' }) : ''; };
  const run = async () => {
    const st = useStore.getState();
    if (st.gatePremium('cleanup')) return;
    setBusy(true);
    try {
      const r = await st.trashPhotos(ids);
      settleFreeCleanup(r.cancelled ? 0 : r.deleted);
      if (!r.cancelled && r.deleted > 0) { markDone(report.week); setFreed({ count: r.deleted, bytes: report.bytes }); }
    } finally { setBusy(false); }
  };

  return (
    <section className="lx-card lx-weekly" data-clean-report={daily ? 'daily' : 'weekly'}>
      <span className="lx-eyebrow">{tr(`${k}.eyebrow`)}{premiumLocked && <b className="lx-pro">PRO</b>}</span>
      <b>{tr(!daily && reports.split ? 'lx.weekly.titleBefore' : `${k}.title`, { count: report.photos.length })}</b>
      <span>{[
        report.extras > 0 ? tr('lx.weekly.extras', { count: report.extras }) : '',
        report.rejected > 0 ? tr('lx.weekly.rejected', { count: report.rejected }) : '',
        report.bytes > 0 ? tr('lx.weekly.size', { size: formatBytes(report.bytes, locale) }) : ''
      ].filter(Boolean).join(' · ')}</span>
      {/* Fiecare poză cu ziua ei și de ce pleacă (raportat: „nu înțelegi ce ștergi, ce serii,
          de când, la ce se referă pozele în plus”). */}
      <ul className="lx-clean-list">
        {report.photos.slice(0, 4).map(p => (
          <li key={p.id}>
            <button onClick={() => useLx.getState().openViewer(ids, ids.indexOf(p.id))}>
              <span className="lx-clean-thumb"><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /></span>
              <span className="lx-clean-text">
                <b>{when(p)}</b>
                <small>{p.status === 'rejected' ? tr('lx.clean.why.rejectedBecause', { why: tr(rejectWhyKey(p)) }) : tr('lx.clean.why.extra')}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {report.photos.length > 4 && <small className="lx-weekly-note">{tr('lx.clean.more', { count: report.photos.length - 4 })}</small>}
      <div className="lx-decide-actions">
        <button className="lx-btn primary" disabled={busy} onClick={() => void run()}>{tr(`${k}.go`, { count: report.photos.length })}</button>
        <button className="lx-btn ghost" onClick={() => useLx.getState().openViewer(ids, 0)}>{tr('lx.feed.see')}</button>
      </div>
      <small className="lx-weekly-note">{tr(daily ? 'lx.daily.note' : premiumLocked ? 'lx.weekly.noteFree' : 'lx.weekly.note')}</small>
    </section>
  );
}
