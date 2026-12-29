import { autopilotKeeps } from '../state/batchOps';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStore, type PhotoView } from '../state/store';
import { getDisplayUrl } from '../core/previewUrlCache';
import { recordRitualDay, readRitualDays, streakOf } from '../core/ritualStreak';
import { isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { checkNotificationAccess, isNativeNotificationsAvailable, requestNotificationAccess } from '../core/nativeNotifications';
import { t, plural } from '../i18n';
import { readDailyScore } from '../core/tasteScore';
import { useLx } from '../lumin/lxStore';
import { Icon } from '../lumin/icons';
import { Thumb } from '../lumin/Thumb';
import { CloudNote } from '../lumin/CloudNote';
import { nextMonthBatch } from '../lumin/nextBatch';
import { tomorrowText } from '../lumin/minuteBatch';
import { pastMonth } from '../lumin/pastMonth';
import { pilotRules } from '../lumin/autoSort';
import { readPilotSkip } from '../core/pilot';
import { setMonthClosed } from '../core/closedMonths';
import { userMarked } from '../core/autonomy';
import { learningNow } from '../lumin/learning';
import { visiblePhotos } from '../lumin/useLxPhotos';
import { monthInText, monthLabel } from '../lumin/format';
import { intlTag } from '../i18n';
import '../lumin/v38-sort.css';
import '../lumin/v40-wow.css';

/**
 * O cifră care crește o singură dată, la apariția ecranului; orice schimbare de după se vede direct.
 * Scrie în pagină fără React; după o secundă, cu orice s-ar întâmpla, rămâne valoarea adevărată.
 */
function CountUp({ to }: { to: number }) {
  const el = useRef<HTMLElement>(null);
  const target = useRef(to);
  target.current = to;
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    let still = typeof requestAnimationFrame !== 'function' || typeof node.animate !== 'function' || target.current < 2;
    try { still ||= matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { still = true; }
    if (still) return;
    node.textContent = '0';
    const start = performance.now() + 420;
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.max(0, Math.min(1, (now - start) / 620));
      const n = String(Math.round(target.current * (1 - (1 - t) ** 3)));
      if (node.textContent !== n) node.textContent = n;
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => { cancelAnimationFrame(frame); node.textContent = String(target.current); };
  }, []);
  return <b ref={el} className="v40-n">{to}</b>;
}

/**
 * ui/RitualDone.tsx
 * Finalul alegerii: ce ai păstrat, ce a rămas „nu azi”, câte zile la rând ai
 * terminat, și o singură cerere de coș pentru tot lotul. Swipe-ul doar
 * marchează; nimic nu pleacă din galerie până nu apeși aici, iar pozele
 * ajung în coșul galeriei, de unde se pot recupera.
 *
 * Un singur pas principal, jos, mereu la vedere: coșul pentru pozele scoase, apoi „Gata”
 * (ori „Continuă”, la ieșirea la jumătate). Restul sunt rânduri liniștite, în pagină.
 */
export function RitualDone({ ids, decided, partial, whole = true, month = null, top, note, match, extra, onFinish, onContinue }: {
  ids: readonly string[]; decided: number; partial?: boolean;
  /** Lotul e chiar ziua de azi; altfel „Ziua e pusă în ordine” ar minți (o lună, un album). */
  whole?: boolean;
  /** Luna pusă în ordine (lumin/pastMonth.ts): „Iulie 2023 e gata. Mai ai 14 luni.” */
  month?: number | null;
  /** Deasupra titlului: colajul pozelor păstrate. */
  top?: ReactNode;
  note?: string;
  /** Potrivirea din sesiunea asta; `undefined` = se spune cea a zilei, `null` = nimic de spus. */
  match?: string | null;
  extra?: ReactNode;
  /** Fără el (ecranul vechi de sortare), „Gata” e treaba părintelui. */
  onFinish?: () => void;
  onContinue?: () => void;
}) {
  const photos = useStore(s => s.photos);
  const locale = useStore(s => s.locale);
  const deleteRejectedPhotos = useStore(s => s.deleteRejectedPhotos);
  const tr = (key: string, params?: Record<string, string | number>) => t(locale, key, params);
  const [streak, setStreak] = useState(() => streakOf(readRitualDays()));
  const [trashing, setTrashing] = useState(false);
  const [trashed, setTrashed] = useState<number | null>(null);
  // După primul ritual: o singură întrebare despre notificarea de seară, cu motivul
  // spus pe ecran (opt-in-ul cerut în context e mult mai mare decât la prima pornire).
  const [notify, setNotify] = useState<'ask' | 'done' | null>(null);
  useEffect(() => {
    if (!isNativeNotificationsAvailable() || decided === 0) return;
    let asked = false;
    try { asked = localStorage.getItem('lx.notifyAsked') === '1'; } catch { asked = true; }
    if (asked) return;
    void checkNotificationAccess().then(a => { if (a === 'denied') setNotify('ask'); }).catch(() => {});
  }, [decided]);
  const askNotify = () => {
    try { localStorage.setItem('lx.notifyAsked', '1'); } catch { /* fără stocare */ }
    void requestNotificationAccess().catch(() => 'denied').finally(() => setNotify('done'));
  };

  useEffect(() => {
    if (decided > 0) setStreak(recordRitualDay());
  }, [decided]);

  const session = useMemo(() => {
    const set = new Set(ids);
    const mine = photos.filter(p => set.has(p.id));
    return {
      kept: mine.filter(p => p.status === 'selected').length,
      // Pozele păstrate acum, cu fișier pe telefon: „Trimite familiei” dintr-o atingere.
      keptIds: mine.filter(p => p.status === 'selected' && p.mediaUri && !p.aside).map(p => p.id),
      notToday: mine.filter(p => p.status === 'rejected').length,
      // Doar ce ai văzut acum pe ecran: coșul nu mai ia toată biblioteca „Nu păstrez” fără s-o vezi
      // (raportat: „mă pune să mut 100 de poze în coș fără să știu care sunt”).
      trashIds: mine.filter(p => p.status === 'rejected' && p.mediaUri).map(p => p.id)
    };
  }, [ids, photos]);
  // Aceeași mulțime ca în cardul din Curățenie (fără familia pe care o ștergere în bloc o ocolește):
  // raportat „aici 79, acolo 78”. Iar butonul le deschide, nu doar fila (raportat: „nu le pot vedea”).
  const rejectedList = useMemo(() => photos.filter(p => p.status === 'rejected' && p.mediaUri && autopilotKeeps(p) === null), [photos]);
  const rejectedOnPhone = rejectedList.length;

  // Seria hotărâtă acum de om, cu cel puțin două cadre scoase: „Am făcut 4. A rămas una.”
  const series = useMemo(() => {
    const set = new Set(ids);
    let best: { winner: PhotoView; others: PhotoView[] } | null = null;
    for (const p of photos) {
      if (!set.has(p.id) || !p.groupId || p.aside || p.status !== 'selected' || p.aiDecided !== false) continue;
      const mates = photos.filter(q => q.groupId === p.groupId && q.id !== p.id);
      if (mates.length < 2 || mates.some(q => q.status !== 'rejected')) continue;
      if (!best || mates.length > best.others.length) best = { winner: p, others: mates };
    }
    return best;
  }, [ids, photos]);
  const [sharing, setSharing] = useState(false);
  const shareSeries = async () => {
    if (!series) return;
    setSharing(true);
    try {
      const url = (id: string) => getDisplayUrl(id).catch(() => null);
      const [winner, ...others] = await Promise.all([url(series.winner.id), ...series.others.slice(0, 5).map(p => url(p.id))]);
      if (!winner) return;
      const title = tr('ritual.series.title', { count: series.others.length + 1 });
      const line = tr('ritual.series.line');
      const { renderSeriesCard, shareCard } = await import('../lumin/shareCards');
      const blob = await renderSeriesCard(winner, others.filter((u): u is string => !!u), title, line, tr('lx.share.cta'));
      if (blob) await shareCard(blob, `cherrypic-seria-${Date.now()}.jpg`, `${title} ${line}`, tr('lx.share.cta'));
    } catch { /* foaia de trimitere închisă sau poza lipsă: nimic de spus */ } finally { setSharing(false); }
  };

  // Fără „Poze private” și fără arhivă: nici în cifrele lunii, nici în ce promitem pentru mâine.
  const visible = useMemo(() => { void photos; return visiblePhotos(); }, [photos]);
  const plan = useMemo(() => (month === null || partial ? null : pastMonth(visible, month, pilotRules(), readPilotSkip())), [visible, month, partial]);
  // Favoritele și pozele din albumele omului se păstrează; până se știe care sunt, butonul așteaptă.
  const dropKey = plan?.drop.join(',') ?? '';
  const [marked, setMarked] = useState<{ key: string; ids: ReadonlySet<string> }>({ key: '', ids: new Set() });
  useEffect(() => {
    if (!dropKey) return;
    let alive = true;
    void userMarked(dropKey.split(',')).then(ids => { if (alive) setMarked({ key: dropKey, ids }); });
    return () => { alive = false; };
  }, [dropKey]);
  const past = plan && { ...plan, keep: [...plan.keep, ...plan.drop.filter(id => marked.ids.has(id))], drop: plan.drop.filter(id => !marked.ids.has(id)) };
  const [closed, setClosed] = useState<{ id: string; status: PhotoView['status']; aiDecided?: boolean }[] | null>(null);
  const [closing, setClosing] = useState(false);
  useEffect(() => { if (plan && !plan.open) setMonthClosed(month!, true); }, [plan, month]);
  /** Restul lunii: hotărârile AI-ului rămân ale lui (nu învață din ele) și se pot pune înapoi de aici. */
  const closeMonth = async () => {
    if (!past) return;
    setClosing(true);
    const want = new Set([...past.keep, ...past.drop]), st = useStore.getState();
    setClosed(st.photos.filter(p => want.has(p.id)).map(p => ({ id: p.id, status: p.status, aiDecided: p.aiDecided })));
    try { await st.promoteAutoPicks(past.keep); await st.demoteAutoPicks(past.drop); setMonthClosed(month!, true); } finally { setClosing(false); }
  };
  /** Doar ce e încă hotărârea AI-ului: o poză aleasă de om între timp, din „Vezi încă…”, rămâne cum a pus-o el. */
  const back = useMemo(() => { const own = new Set(photos.filter(p => p.aiDecided === false).map(p => p.id)); return closed?.filter(c => !own.has(c.id)) ?? []; }, [closed, photos]);
  const reopenMonth = async () => {
    if (!back.length) return;
    setClosing(true);
    setMonthClosed(month!, false);
    try { await useStore.getState().restoreDecisions(back); setClosed(null); } finally { setClosing(false); }
  };

  const trash = async () => {
    setTrashing(true);
    try {
      const r = await deleteRejectedPhotos(session.trashIds, { justSeen: true });
      if (!r.cancelled) setTrashed(r.deleted);
    } finally {
      setTrashing(false);
    }
  };

  const next = useMemo(() => nextMonthBatch(photos, new Set(ids), intlTag(locale)), [photos, ids, locale]);
  const native = isNativeMediaLibraryAvailable();
  const canTrash = native && session.trashIds.length > 0 && trashed === null;
  const restIds = rejectedList.filter(p => !(trashed === null && session.trashIds.includes(p.id))).map(p => p.id);
  const seriesCount = series ? series.others.length + 1 : 0;
  // „Alege ca tine”, cu cifre: cât a ghicit AI-ul din deciziile tale reale.
  const day = readDailyScore();
  const matchLine = match !== undefined ? match : (day.total >= 10 ? tr('ritual.match', { hits: day.hits, total: day.total, pct: Math.round((day.hits / day.total) * 100) }) : null);

  return (
    <div className={`rd v38r${onFinish ? ' full' : ''}`}>
      <div className="v38r-body">
        {top}
        {/* La ieșirea la jumătate, „Ziua e pusă în ordine” ar minți (raportat cu video, 22 dec.). */}
        <h2 className="v38r-title">{past ? past.open ? tr('v41.past.step') : tr('v41.past.done', { month: monthLabel(month!, locale) }) : tr(partial ? 'ritual.titlePartial' : whole ? 'ritual.title' : 'v38.sort.doneTitle')}</h2>
        {note && <p className="v38r-note">{note}</p>}
        {past && <p className="v38r-note" role="status">{past.open ? tr('v41.past.rest', { count: past.open, month: monthInText(month!, locale) }) : past.months ? tr('v41.past.left', { count: past.months }) : tr('v41.past.all')}</p>}
        {decided > 0 && (
          <div className="v38r-stats">
            <div className="kept"><CountUp to={session.kept} /><span>{tr(plural(session.kept, 'ritual.kept.one', 'ritual.kept'))}</span></div>
            <div><CountUp to={session.notToday} /><span>{tr('ritual.notToday')}</span></div>
            <div><CountUp to={streak} /><span>{tr(plural(streak, 'ritual.streak.one', 'ritual.streak'))}</span></div>
          </div>
        )}
        {matchLine && <p className="v38r-match">{matchLine}</p>}
        {trashed !== null && <p className="v38r-note" role="status">{tr('ritual.trashed', { count: trashed })}</p>}
        {/* Ce urmează mâine și anunțul de seară, aici sus: la capătul paginii, sub rânduri, nu le vedea nimeni pe un telefon mic. */}
        {!partial && decided > 0 && <p className="v38r-note">{tomorrowText(visible, tr, undefined, learningNow()?.goal === 'sort' && visible.length >= 50)}</p>}
        {notify === 'ask' && (
          <div className="v38r-notify">
            <p>{tr('ritual.notify.ask')}</p>
            <button className="lx-btn ghost" onClick={askNotify}>{tr('ritual.notify.yes')}</button>
            <button className="v38r-link" onClick={() => { try { localStorage.setItem('lx.notifyAsked', '1'); } catch { /* */ } setNotify(null); }}>{tr('ritual.notify.no')}</button>
          </div>
        )}
        <div className="v38r-rows">
          {past && !closed && (!dropKey || marked.key === dropKey) && past.keep.length + past.drop.length > 0 && (
            <button className="v38r-row" disabled={closing} onClick={() => void closeMonth()}>
              <Icon name="sparkle" size={20} /><span>{tr(!past.drop.length ? 'v41.past.closeKeep' : past.keep.length ? 'v41.past.close' : 'v41.past.closeDrop', { keep: past.keep.length, drop: past.drop.length })}</span>
            </button>
          )}
          {back.length > 0 && <button className="v38r-link" disabled={closing} onClick={() => void reopenMonth()}>{tr('v41.past.undo', { count: back.length })}</button>}
          {series && trashed === null && (
            <button className="v38r-series" disabled={sharing} onClick={() => void shareSeries()}>
              <span className="v38r-series-pics" aria-hidden="true">
                <Thumb id={series.winner.id} lqip={series.winner.lqip} edits={series.winner.edits} />
                {series.others.slice(0, 3).map(p => <Thumb key={p.id} id={p.id} lqip={p.lqip} edits={p.edits} />)}
              </span>
              <b>{tr('ritual.series.title', { count: seriesCount })} {tr('ritual.series.line')}</b>
              <span className="v38r-series-go"><Icon name="share" size={16} /><span>{tr('ritual.series.share', { count: seriesCount })}</span></span>
            </button>
          )}
          {/* Ce ai păstrat azi pleacă la familie dintr-o atingere (foaia de partajare: WhatsApp, mesaje…). */}
          {native && session.keptIds.length > 0 && (
            <button className="v38r-row" onClick={() => void useStore.getState().exportSelection('apps', session.keptIds)}>
              <Icon name="heart" size={20} /><span>{tr(plural(session.keptIds.length, 'ritual.shareKept.one', 'ritual.shareKept'), { count: session.keptIds.length })}</span>
            </button>
          )}
          {extra}
          {/* Fără numărătoare inversă și fără insistență: doar luna următoare care mai are poze de ales. */}
          {onFinish && !onContinue && next && (
            <button className="v38r-row" onClick={() => {
              const lx = useLx.getState(); lx.closeSort();
              window.setTimeout(() => lx.openSort(next.ids, next.label, false, true, next.month), 0);
            }}>
              <Icon name="clock" size={20} /><span>{tr(plural(next.waiting, 'v38.next.row.one', 'v38.next.row'), { count: next.waiting, month: next.label })}</span>
            </button>
          )}
          {/* Restul pozelor de la „Nu păstrez” (alese de AI, nevăzute aici): întâi le vezi, în Curățenie. */}
          {native && rejectedOnPhone > session.trashIds.length && restIds.length > 0 && (
            <button className="v38r-link" onClick={() => {
              const lx = useLx.getState(); lx.closeSort(); lx.setTab('clean'); lx.openViewer(restIds, 0);
            }}>
              {tr('ritual.seeRest', { count: restIds.length })}
            </button>
          )}
        </div>
        {/* Cu scrisul mărit, lămurirea coșului trece în pagină: jos rămânea loc doar pentru ea. */}
        {canTrash && <CloudNote />}
        {canTrash && <p className="v38r-small body-hint">{tr('ritual.trashHint')}</p>}
        {streak > 1 && <p className="v38r-small">{tr('ritual.streakNote')}</p>}
      </div>
      {(canTrash || onFinish) && (
        <div className="v38r-foot">
          {canTrash && <p className="v38r-small foot-hint">{tr('ritual.trashHint')}</p>}
          {canTrash ? (
            <button className="v38s-cta" onClick={() => void trash()} disabled={trashing}>
              <Icon name="trash" size={20} /><span>{tr(plural(session.trashIds.length, 'ritual.trashSeen.one', 'ritual.trashSeen'), { count: session.trashIds.length })}</span>
            </button>
          ) : onContinue ? <button className="v38s-cta" onClick={onContinue}>{tr('lx.sort.exit.continue')}</button>
            : onFinish && <button className="v38s-cta" onClick={onFinish}>{tr('lx.sort.finish')}</button>}
          <div className="v38r-links">
            {canTrash && onContinue && <button className="v38r-link" onClick={onContinue}>{tr('lx.sort.exit.continue')}</button>}
            {onFinish && (onContinue ? <button className="v38r-link" onClick={onFinish}>{tr('v38.sort.exitNow')}</button>
              : canTrash && <button className="v38r-link" onClick={onFinish}>{tr('lx.sort.finish')}</button>)}
          </div>
        </div>
      )}
    </div>
  );
}
