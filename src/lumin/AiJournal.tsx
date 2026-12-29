import { useEffect, useMemo, useState } from 'react';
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
import { SafetyLine } from './TwinParts';
import { readSafety } from './twin';
import { useLxPhotos } from './useLxPhotos';

/**
 * lumin/AiJournal.tsx
 * „Ce am hotărât singur": ce a hotărât aplicația singură, vizibil și verificabil.
 * Secțiune pe pagina „AI-ul tău": ultimele fapte, restul la „Vezi tot". Fiecare faptă cu poză se
 * deschide la atingere în vizualizator — omul poate corecta hotărârea acolo.
 * Jurnalul e fundația autonomiei viitoare: întâi transparență, apoi încredere.
 */
const FEW = 2;

/** Poza lipsește (ștearsă, privată, sau fapta n-are una anume): un semn, nu un pătrat gol. */
const NoThumb = () => <span className="lx-journal-thumb none" aria-hidden="true"><Icon name="square" size={20} /></span>;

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
  const [all, setAll] = useState(false);
  const photos = useLxPhotos();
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
  const shown = rows ? rows.slice(0, all ? 100 : FEW) : null;
  // Pozele private și cele din arhivă nu se văd și nu se deschid de aici; cele puse deoparte n-au miniatură.
  const visible = useMemo(() => {
    const want = new Set((rows ?? []).slice(0, 100).map(r => r.photoId));
    return new Map(photos.filter(p => want.has(p.id)).map(p => [p.id, !p.aside]));
  }, [rows, photos]);
  // Timp relativ („acum 2 ore", „ieri") — peste 7 zile, funcția întoarce data,
  // în același format ca înainte (vezi core/relativeTime.ts).
  const when = (at: number) => formatRelativeTime(at, Date.now(), baseLocale(locale));
  // Un rând „series" deschide toată seria (păstratul primul, apoi cadrele
  // retrogradate), nu doar poza păstrată — vezi core/journalSeries.ts.
  const openRow = async (r: AiJournalEntry) => {
    if (!r.photoId) return;
    if (r.category === PILOT && r.id != null) { usePilotUi.getState().show('report', r.id); return; }
    if (!visible.has(r.photoId)) return;
    if (r.kind !== 'series') { useLx.getState().openViewer([r.photoId], 0); return; }
    try {
      const keeper = await db.photos.get(r.photoId);
      const members = keeper?.groupId ? await db.photos.where('groupId').equals(keeper.groupId).toArray() : [];
      const seen = new Set(photos.map(p => p.id));
      const ids = seriesPhotoIds({ kind: 'series', photoId: r.photoId }, members).filter(id => seen.has(id));
      useLx.getState().openViewer(ids.length ? ids : [r.photoId], 0);
    } catch { useLx.getState().openViewer([r.photoId], 0); }
  };
  return (
    <section className="v38-ai-block lx-journal">
      <h3>{tr('v38.ai.history')}</h3>
      <p>{tr(rows?.length === 0 ? 'lx.activity.empty' : weekCount > 0 ? 'lx.activity.summary' : 'lx.activity.sub', { count: weekCount })}</p>
      {shown !== null && shown.length > 0 && (
        <div className="lx-journal-list">
          {shown.map(r => (
            <div key={r.id} className="v41-did">
              <button
                className="lx-journal-row"
                onClick={() => void openRow(r)}
              >
                {r.photoId && visible.get(r.photoId) ? <JournalThumb photoId={r.photoId} /> : <NoThumb />}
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
            </div>
          ))}
        </div>
      )}
      {rows !== null && rows.length > FEW && !all && <button className="v41-gust-no" onClick={() => setAll(true)}>{tr('v41.did.all')}</button>}
      {rows !== null && (rows.length ? all || rows.length <= FEW : readSafety().rejectPrecision !== null) && <SafetyLine />}
    </section>
  );
}
