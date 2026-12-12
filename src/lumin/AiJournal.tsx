import { useEffect, useState } from 'react';
import { db, type AiJournalRecord } from '../core/db';
import { AI_WEEK_FETCH, aiWeekSummary, recentAiActivity } from '../core/aiJournal';
import { useStore } from '../state/store';
import { useTr } from './context';
import { useLx } from './lxStore';

/**
 * lumin/AiJournal.tsx
 * „Activitatea AI": ce a hotărât aplicația singură, vizibil și verificabil.
 * Secțiune pe pagina „AI-ul tău", sub ce a învățat. Fiecare faptă cu poză se
 * deschide la atingere în vizualizator — omul poate corecta hotărârea acolo.
 * Jurnalul e fundația autonomiei viitoare: întâi transparență, apoi încredere.
 */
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
  if (!url) return <span className="lx-journal-thumb empty" aria-hidden="true" />;
  return <img className="lx-journal-thumb" src={url} alt="" />;
}

export function AiJournal({ limit }: { limit?: number } = {}) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const [rows, setRows] = useState<AiJournalRecord[] | null>(null);
  useEffect(() => {
    let live = true;
    // Se citește tot jurnalul (plafonul lui), nu doar primele 100 de fapte:
    // rezumatul de 7 zile trebuie să numere și importurile mari, chiar dacă
    // lista de mai jos arată doar cele mai noi rânduri.
    void recentAiActivity(AI_WEEK_FETCH).then(r => { if (live) setRows(r); });
    return () => { live = false; };
  }, []);
  const statusName = (s?: string) => (s ? tr(`lx.activity.status.${s}`) : '');
  // Rezumatul de deasupra listei: jurnalul nu e doar o arhivă, e dovada că
  // AI-ul chiar lucrează. Cifra e din toate rândurile păstrate, fără rotunjiri.
  const weekCount = rows ? aiWeekSummary(rows).decisions : 0;
  const shown = rows ? rows.slice(0, limit ?? 100) : null;
  const when = (at: number) => new Date(at).toLocaleString(locale === 'ro' ? 'ro-RO' : 'en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });
  return (
    <section className="lx-card lx-journal">
      <h2 className="lx-card-title">{tr('lx.activity.title')}</h2>
      <p className="lx-journal-sub">{tr('lx.activity.sub')}</p>
      {weekCount > 0 && <p className="lx-journal-sub">{tr('lx.activity.summary', { count: weekCount })}</p>}
      {rows !== null && rows.length === 0 && <p className="lx-journal-empty">{tr('lx.activity.empty')}</p>}
      {shown !== null && shown.length > 0 && (
        <div className="lx-journal-list">
          {shown.map(r => (
            <button
              key={r.id}
              className="lx-journal-row"
              onClick={() => { if (r.photoId) useLx.getState().openViewer([r.photoId], 0); }}
            >
              {r.photoId ? <JournalThumb photoId={r.photoId} /> : (
                <span className="lx-journal-thumb empty" aria-hidden="true">{r.kind === 'redecide' ? '↺' : '▣'}</span>
              )}
              <span className="lx-journal-text">
                <span className="lx-journal-label">
                  {r.kind === 'redecide'
                    ? tr('lx.activity.redecide', { from: statusName(r.from), to: statusName(r.to) })
                    : tr('lx.activity.series', { count: r.count ?? 0, changed: r.changed ?? 0 })}
                </span>
                <span className="lx-journal-when">{when(r.at)}</span>
              </span>
              {r.photoId && <span className="lx-journal-chev" aria-hidden="true">›</span>}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
