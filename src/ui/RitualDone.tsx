import { autopilotKeeps } from '../state/batchOps';
import { useEffect, useMemo, useState } from 'react';
import { useStore, type PhotoView } from '../state/store';
import { getDisplayUrl } from '../core/previewUrlCache';
import { recordRitualDay, readRitualDays, streakOf } from '../core/ritualStreak';
import { isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { checkNotificationAccess, isNativeNotificationsAvailable, requestNotificationAccess } from '../core/nativeNotifications';
import { t, plural } from '../i18n';
import { readDailyScore } from '../core/tasteScore';
import { useLx } from '../lumin/lxStore';

/**
 * ui/RitualDone.tsx
 * Finalul alegerii: ce ai păstrat, ce a rămas „nu azi”, câte zile la rând ai
 * terminat, și o singură cerere de coș pentru tot lotul. Swipe-ul doar
 * marchează; nimic nu pleacă din galerie până nu apeși aici, iar pozele
 * ajung în coșul galeriei, de unde se pot recupera.
 */
export function RitualDone({ ids, decided, partial }: { ids: readonly string[]; decided: number; partial?: boolean }) {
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

  const trash = async () => {
    setTrashing(true);
    try {
      const r = await deleteRejectedPhotos(session.trashIds, { justSeen: true });
      if (!r.cancelled) setTrashed(r.deleted);
    } finally {
      setTrashing(false);
    }
  };

  return (
    <div className="rd">
      {/* La ieșirea la jumătate, „Ziua e pusă în ordine” ar minți (raportat cu video, 22 dec.). */}
      <span className="v3-kicker">{tr(partial ? 'ritual.kickerPartial' : 'ritual.kicker')}</span>
      <h3 className="rd-title">{tr(partial ? 'ritual.titlePartial' : 'ritual.title')}</h3>
      {decided > 0 && (
        <div className="v3-stats rd-stats">
          <div><b style={{ color: 'var(--pick)' }}>{session.kept}</b><span>{tr(plural(session.kept, 'ritual.kept.one', 'ritual.kept'))}</span></div>
          <div><b>{session.notToday}</b><span>{tr('ritual.notToday')}</span></div>
          <div><b style={{ color: 'var(--review)' }}>{streak}</b><span>{tr(plural(streak, 'ritual.streak.one', 'ritual.streak'))}</span></div>
        </div>
      )}
      {streak > 1 && <p className="rd-note">{tr('ritual.streakNote')}</p>}
      {/* „Alege ca tine”, cu cifre: cât a ghicit AI-ul din deciziile tale reale. */}
      {(() => {
        const sc = readDailyScore();
        if (sc.total < 10) return null;
        const pct = Math.round((sc.hits / sc.total) * 100);
        return <p className="rd-match">{tr('ritual.match', { hits: sc.hits, total: sc.total, pct })}</p>;
      })()}
      {/* Ce ai păstrat azi pleacă la familie dintr-o atingere (foaia de partajare: WhatsApp, mesaje…). */}
      {isNativeMediaLibraryAvailable() && session.keptIds.length > 0 && (
        <button className="v3-outline-btn rd-share" onClick={() => void useStore.getState().exportSelection('apps', session.keptIds)}>
          {tr(plural(session.keptIds.length, 'ritual.shareKept.one', 'ritual.shareKept'), { count: session.keptIds.length })}
        </button>
      )}
      {series && trashed === null && (
        <button className="v3-outline-btn rd-share" disabled={sharing} onClick={() => void shareSeries()}>
          {tr('ritual.series.share', { count: series.others.length + 1 })}
        </button>
      )}
      {isNativeMediaLibraryAvailable() && session.trashIds.length > 0 && trashed === null && (
        <button className="v3-cta" onClick={() => void trash()} disabled={trashing}>
          <span>{tr(plural(session.trashIds.length, 'ritual.trashSeen.one', 'ritual.trashSeen'), { count: session.trashIds.length })}</span>
          <span className="v3-mono">→</span>
        </button>
      )}
      {/* Restul pozelor de la „Nu păstrez” (alese de AI, nevăzute aici): întâi le vezi, în Curățenie. */}
      {isNativeMediaLibraryAvailable() && rejectedOnPhone > session.trashIds.length && (
        <button className="v3-outline-btn" onClick={() => {
          const seen = new Set(trashed === null ? session.trashIds : []);
          const ids = rejectedList.filter(p => !seen.has(p.id)).map(p => p.id);
          const lx = useLx.getState(); lx.closeSort(); lx.setTab('clean'); if (ids.length) lx.openViewer(ids, 0);
        }}>
          {tr('ritual.seeRest', { count: rejectedList.filter(p => !(trashed === null && session.trashIds.includes(p.id))).length })}
        </button>
      )}
      {trashed !== null && <p className="rd-note">{tr('ritual.trashed', { count: trashed })}</p>}
      {notify === 'ask' && (
        <div className="rd-notify">
          <p className="rd-note">{tr('ritual.notify.ask')}</p>
          <button className="v3-outline-btn" onClick={askNotify}>{tr('ritual.notify.yes')}</button>
          <button className="lx-link" onClick={() => { try { localStorage.setItem('lx.notifyAsked', '1'); } catch { /* */ } setNotify(null); }}>{tr('ritual.notify.no')}</button>
        </div>
      )}
      {isNativeMediaLibraryAvailable() && session.trashIds.length > 0 && trashed === null && <p className="rd-note">{tr('ritual.trashHint')}</p>}
    </div>
  );
}
