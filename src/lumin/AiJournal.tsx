import { Fragment, useEffect, useState } from 'react';
import { db } from '../core/db';
import { PILOT, AI_WEEK_FETCH, aiWeekSummary, recentAiActivity, canUndoJournalEntry, undoAiAutoEntry, undoAiJournalEntry, type AiJournalEntry } from '../core/aiJournal';
import { seriesPhotoIds } from '../core/journalSeries';
import { formatRelativeTime } from '../core/relativeTime';
import { baseLocale, plural } from '../i18n';
import { usePilotUi } from './pilotUi';
import { useStore } from '../state/store';
import { useTr } from './context';
import { Icon } from './icons';
import { useLx } from './lxStore';
import { syncPhotoStatuses } from './photoStatusSync';

/**
 * lumin/AiJournal.tsx
 * „Activitatea AI": ce a hotărât aplicația singură, vizibil și verificabil.
 * Secțiune pe pagina „AI-ul tău", sub ce a învățat. Fiecare faptă cu poză se
 * deschide la atingere în vizualizator — omul poate corecta hotărârea acolo.
 * Jurnalul e fundația autonomiei viitoare: întâi transparență, apoi încredere.
 */
/** Poza lipsește (ștearsă, sau fapta n-are una anume): un semn, nu un pătrat gol. */
const NoThumb = () => <span className="lx-journal-thumb empty" aria-hidden="true"><Icon name="square" size={20} /></span>;

function JournalThumb({ photoId }: { photoId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    let objectUrl: string | null = null;
    void db.thumbnails.get(photoId).then(rec => {
      if (!live || !rec) return;
      objectUrl = URL.createObjectURL(rec.blob);
      setUrl(objectUrl);
    }).catch(() => undefined);
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [photoId]);
  if (!url) return <NoThumb />;
  return <img className="lx-journal-thumb" src={url} alt="" />;
}

export function AiJournal() {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const [rows, setRows] = useState<AiJournalEntry[] | null>(null);
  // După o anulare, același efect recitește jurnalul (tick-ul îl redeclanșează):
  // lista se reîmprospătează exact pe calea pe care s-a și încărcat.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    // Se citește tot jurnalul (plafonul lui), nu doar primele 100 de fapte:
    // rezumatul de 7 zile trebuie să numere și importurile mari, chiar dacă
    // lista de mai jos arată doar cele mai noi rânduri.
    void recentAiActivity(AI_WEEK_FETCH).then(r => { if (live) setRows(r); });
    return () => { live = false; };
  }, [tick]);
  // Anularea unei decizii autonome: pozele revin la starea de dinainte, iar
  // intrarea rămâne în jurnal, marcată ca anulată — dovada rămâne completă.
  const onUndo = async (entry: AiJournalEntry) => {
    if (entry.id == null) return;
    if (entry.kind === 'redecide' || entry.kind === 'series') {
      const r = await undoAiJournalEntry(entry.id);
      if (r.restoredIds.length) {
        await syncPhotoStatuses(r.restoredIds);
        setTick(t => t + 1);
      } else {
        useStore.getState().setNotice(tr('lx.activity.undoStale'));
      }
      return;
    }
    if (await undoAiAutoEntry(entry.id)) {
      // Baza s-a schimbat sub ecran: pozele readuse trebuie să apară și în store.
      await syncPhotoStatuses((entry.autoUndo ?? []).map(u => u.id));
      setTick(t => t + 1);
    }
  };
  const statusName = (s?: string) => (s ? tr(`lx.activity.status.${s}`) : '');
  // Rezumatul de deasupra listei: jurnalul nu e doar o arhivă, e dovada că
  // AI-ul chiar lucrează. Cifra e din toate rândurile păstrate, fără rotunjiri.
  const weekCount = rows ? aiWeekSummary(rows).decisions : 0;
  const shown = rows ? rows.slice(0, 100) : null;
  // Timp relativ („acum 2 ore", „ieri") — peste 7 zile, funcția întoarce data,
  // în același format ca înainte (vezi core/relativeTime.ts).
  const when = (at: number) => formatRelativeTime(at, Date.now(), baseLocale(locale));
  // Un rând „series" deschide toată seria (păstratul primul, apoi cadrele
  // retrogradate), nu doar poza păstrată — vezi core/journalSeries.ts.
  const openRow = async (r: AiJournalEntry) => {
    if (!r.photoId) return;
    if (r.category === PILOT && r.id != null) { usePilotUi.getState().show('report', r.id); return; }
    if (r.kind !== 'series') { useLx.getState().openViewer([r.photoId], 0); return; }
    try {
      const keeper = await db.photos.get(r.photoId);
      const members = keeper?.groupId ? await db.photos.where('groupId').equals(keeper.groupId).toArray() : [];
      const ids = seriesPhotoIds({ kind: 'series', photoId: r.photoId }, members);
      useLx.getState().openViewer(ids.length ? ids : [r.photoId], 0);
    } catch { useLx.getState().openViewer([r.photoId], 0); }
  };
  return (
    <section className="lx-section lx-journal">
      <div className="lx-section-head"><h2>{tr('lx.activity.title')}</h2></div>
      <p className="lx-journal-sub">{tr('lx.activity.sub')}</p>
      {weekCount > 0 && <p className="lx-journal-sub">{tr('lx.activity.summary', { count: weekCount })}</p>}
      {rows !== null && rows.length === 0 && <p className="lx-journal-empty">{tr('lx.activity.empty')}</p>}
      {shown !== null && shown.length > 0 && (
        <div className="lx-journal-list">
          {shown.map(r => (
            <Fragment key={r.id}>
              <button
                className="lx-journal-row"
                onClick={() => void openRow(r)}
              >
                {r.photoId ? <JournalThumb photoId={r.photoId} /> : <NoThumb />}
                <span className="lx-journal-text">
                  <span>
                    {r.kind === 'redecide'
                      ? tr('lx.activity.redecide', { from: statusName(r.from), to: statusName(r.to) })
                      : r.kind === 'autoOff'
                        ? tr('lx.activity.autoOff')
                        : r.category === PILOT
                          ? tr(plural(r.count ?? 0, 'v39.pro.journal.one', 'v39.pro.journal.other'), { count: r.count ?? 0 })
                        : r.kind === 'auto'
                          ? ((r.count ?? r.autoUndo?.length ?? 0) === 1
                            ? tr('lx.activity.auto.one')
                            : tr('lx.activity.auto', { count: r.count ?? r.autoUndo?.length ?? 0 }))
                          : tr('lx.activity.series', { count: r.count ?? 0, changed: r.changed ?? 0 })}
                  </span>
                  <span className="lx-journal-when">{when(r.at)}</span>
                </span>
              </button>
              {r.undoneAt
                ? <p className="lx-journal-sub">{tr('lx.activity.undone')}</p>
                : canUndoJournalEntry(r) && (
                  <button className="lx-btn ghost small" onClick={() => void onUndo(r)}>{tr('lx.activity.undo')}</button>
                )}
            </Fragment>
          ))}
        </div>
      )}
    </section>
  );
}
