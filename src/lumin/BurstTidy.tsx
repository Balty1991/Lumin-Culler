import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore, type PhotoView } from '../state/store';
import { useTr } from './context';
import { Icon } from './icons';
import { Thumb } from './Thumb';
import { photoTime } from './days';
import { intlTag } from '../i18n';

type BatchEvent = ReturnType<typeof useStore.getState>['batchHistory'][number];
const lastOf = <T,>(list: readonly T[]): T | undefined => list[list.length - 1];

/**
 * „Seriile, dintr-o atingere”: în fiecare rafală/serie cu mai multe poze
 * încă păstrate, rămâne una singură (cea aleasă de om, altfel cea mai bună
 * după AI); celelalte trec la „Nu azi” — nimic nu se șterge.
 * Înainte de a face ceva, omul vede fiecare serie și poate schimba alegerea
 * (raportat: „ar trebui să văd care sunt”).
 */
export function BurstTidy({ photos }: { photos: readonly PhotoView[] }) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  /** După „Mută”: rezultatul rămâne pe ecran, cu „Anulează” cât timp se mai poate. */
  const [done, setDone] = useState<TidyDone | null>(null);
  const groups = useMemo(() => {
    const m = new Map<string, PhotoView[]>();
    for (const p of photos) if (p.groupId && p.status !== 'rejected') m.set(p.groupId, [...(m.get(p.groupId) ?? []), p]);
    return [...m.entries()].filter(([, v]) => v.length >= 2);
  }, [photos]);
  const extra = groups.reduce((a, [, v]) => a + v.length - 1, 0);
  const total = groups.reduce((a, [, v]) => a + v.length, 0);
  const undoTidy = async (d: TidyDone) => {
    const st = useStore.getState();
    // Doar dacă între timp n-a mai decis nimic altceva: altfel „Anulează” ar desface altceva.
    const s0 = useStore.getState();
    const newer = (lastOf(s0.history)?.ts ?? 0) > d.after || (lastOf(s0.fieldBatchHistory)?.ts ?? 0) > d.after
      || s0.batchHistory.some(e => e.ts > d.after && !d.events.includes(e));
    if (!newer) {
      // Istoricul ține doar ultimele câteva acțiuni în bloc; pe ale noastre le-am păstrat aici
      // și le punem înapoi pe rând, ca anularea obișnuită a magazinului să le desfacă.
      for (const ev of [...d.events].reverse()) {
        useStore.setState(s => ({ batchHistory: [...s.batchHistory.filter(e => e !== ev), ev] }));
        await st.undo();
      }
    }
    st.setNotice(tr(newer ? 'lx.burstTidy.undoLate' : 'lx.burstTidy.undone'));
    setDone(null);
  };
  if (done) return (
    <section className="lx-tidy-done" role="status">
      <span>{tr('lx.burstTidy.doneCard', { count: done.count })}<small>{tr('lx.burstTidy.doneNext')}</small></span>
      {done.events.length > 0 && <button className="lx-btn ghost small" onClick={() => void undoTidy(done)}>{tr('lx.burstTidy.undo')}</button>}
    </section>
  );
  if (groups.length === 0) return null;
  return (
    <>
      <button className="lx-burst-tidy" onClick={() => setOpen(true)}>
        <span className="lx-burst-tidy-icon"><Icon name="similar" size={18} /></span>
        <span className="lx-burst-tidy-text">
          <b>{tr('lx.burstTidy.title', { count: extra })}</b>
          <small>{tr('lx.burstTidy.sub', { groups: groups.length, total })}</small>
        </span>
        <span aria-hidden="true">›</span>
      </button>
      {open && <BurstTidySheet groups={groups} onClose={() => setOpen(false)} onDone={setDone} />}
    </>
  );
}

interface TidyDone {
  count: number;
  /** Acțiunile din istoric (câte una pe grup), păstrate aici pentru „Anulează”. */
  events: BatchEvent[];
  /** Momentul de dinainte: o decizie făcută după el oprește anularea. */
  after: number;
}

function BurstTidySheet({ groups, onClose, onDone }: { groups: Array<[string, PhotoView[]]>; onClose: () => void; onDone: (d: TidyDone) => void }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const [keep, setKeep] = useState<Record<string, string>>({});
  const [zoom, setZoom] = useState<{ gid: string; ids: string[]; at: number } | null>(null);
  const zoomX = useRef(0);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  // Propunerea: cea aleasă de om (dacă e una singură păstrată), altfel cea mai bună după AI.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const st = useStore.getState();
      const out: Record<string, string> = {};
      for (const [gid, members] of groups) {
        const kept = members.filter(m => m.status === 'selected');
        out[gid] = kept.length === 1 ? kept[0].id : (await st.selectBestPhotoInGroup(gid).catch(() => null)) ?? members[0].id;
      }
      if (alive) setKeep(out);
    })();
    return () => { alive = false; };
  }, [groups]);

  const active = groups.filter(([gid]) => !skip.has(gid));
  const moving = active.reduce((a, [, v]) => a + v.length - 1, 0);
  const apply = async () => {
    setBusy(true);
    try {
      const st = useStore.getState();
      const after = Date.now();
      const events: BatchEvent[] = [];
      for (const [gid] of active) {
        if (!keep[gid]) continue;
        const prev = lastOf(useStore.getState().batchHistory);
        await st.keepOnlyInGroup(gid, keep[gid]);
        const last = lastOf(useStore.getState().batchHistory);
        if (last && last !== prev) events.push(last);
      }
      onDone({ count: moving, events, after });
      onClose();
    } finally { setBusy(false); }
  };

  return createPortal(
    <div className="lx lx-enhance lx-tidy rc" role="dialog" aria-modal="true" aria-label={tr('lx.burstTidy.go')}>
      <header className="lx-viewer-top">
        <button className="lx-icon-btn" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
        <span className="lx-viewer-date">{tr('lx.burstTidy.reviewTitle', { groups: groups.length })}</span>
        <span />
      </header>
      <p className="lx-hint center lx-tidy-hint">{tr('lx.burstTidy.reviewHint')}</p>
      <div className="lx-tidy-list">
        {groups.map(([gid, members]) => {
          const off = skip.has(gid);
          return (
            <section key={gid} className={off ? 'lx-tidy-group off' : 'lx-tidy-group'}>
              {/* De când e seria și câte poze are (raportat: „ce serii, de când, de unde”). */}
              <b className="lx-tidy-when">{new Date(photoTime(members[0])).toLocaleDateString(intlTag(locale), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · {tr('lx.burstTidy.groupCount', { count: members.length })}</b>
              <div className="lx-tidy-row">
                {members.map(m => {
                  const isKeep = keep[gid] === m.id;
                  return (
                    <div key={m.id} className="lx-tidy-cell">
                      <button className={isKeep ? 'lx-tidy-photo keep' : 'lx-tidy-photo'} disabled={off}
                        onClick={() => setKeep(k => ({ ...k, [gid]: m.id }))} aria-pressed={isKeep}>
                        <Thumb id={m.id} lqip={m.lqip} edits={m.edits} />
                        {isKeep && <span className="lx-tidy-badge"><Icon name="check" size={14} /></span>}
                      </button>
                      {/* Mare, ca să vezi diferențele (cerut): treci de la una la alta și alegi de acolo. */}
                      <button className="lx-tidy-zoom" onClick={() => setZoom({ gid, ids: members.map(x => x.id), at: members.indexOf(m) })} aria-label={tr('lx.burstTidy.zoom')}>⤢</button>
                    </div>
                  );
                })}
              </div>
              <button className="lx-link lx-tidy-skip" onClick={() => setSkip(s => { const n = new Set(s); if (n.has(gid)) n.delete(gid); else n.add(gid); return n; })}>
                {off ? tr('lx.burstTidy.include') : tr('lx.burstTidy.leave')}
              </button>
            </section>
          );
        })}
      </div>
      {zoom && (
        <div className="lx-tidy-zoomview" role="dialog" aria-modal="true">
          <header className="lx-viewer-top">
            <button className="lx-icon-btn" onClick={() => setZoom(null)} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
            <span className="lx-viewer-date">{zoom.at + 1} / {zoom.ids.length}</span>
          </header>
          <div className="lx-tidy-zoomimg"
            onTouchStart={e => { zoomX.current = e.touches[0].clientX; }}
            onTouchEnd={e => { const dx = e.changedTouches[0].clientX - zoomX.current; if (Math.abs(dx) > 40) setZoom(z => z && ({ ...z, at: Math.max(0, Math.min(z.ids.length - 1, z.at + (dx < 0 ? 1 : -1))) })); }}>
            <Thumb key={zoom.ids[zoom.at]} id={zoom.ids[zoom.at]} full />
            {zoom.at > 0 && <button className="lx-viewer-arrow prev" onClick={() => setZoom(z => z && ({ ...z, at: z.at - 1 }))} aria-label={tr('lx.story.prev')}>‹</button>}
            {zoom.at < zoom.ids.length - 1 && <button className="lx-viewer-arrow next" onClick={() => setZoom(z => z && ({ ...z, at: z.at + 1 }))} aria-label={tr('lx.story.next')}>›</button>}
          </div>
          <div className="lx-decide-actions">
            {keep[zoom.gid] === zoom.ids[zoom.at]
              ? <button className="lx-btn ghost" onClick={() => setZoom(null)}>✓ {tr('lx.burstTidy.thisStays')}</button>
              : <button className="lx-btn primary" onClick={() => { setKeep(k => ({ ...k, [zoom.gid]: zoom.ids[zoom.at] })); setZoom(null); }}>{tr('lx.burstTidy.keepThis')}</button>}
          </div>
        </div>
      )}
      <div className="lx-viewer-info">
        <p className="lx-tidy-note">{tr('lx.burstTidy.safeNote')}</p>
        <div className="lx-decide-actions">
          <button className="lx-btn ghost" onClick={onClose}>{tr('confirmDialog.cancel')}</button>
          <button className="lx-btn primary" disabled={busy || moving === 0 || Object.keys(keep).length === 0} onClick={() => void apply()}>
            {tr('lx.burstTidy.goCount', { count: moving })}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
