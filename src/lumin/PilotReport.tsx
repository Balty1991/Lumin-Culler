import './v38-pro.css';
import './v39-pilot.css';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { PILOT, recentAiActivity, undoPilotEntry, type AiAutoUndoItem, type AiJournalEntry } from '../core/aiJournal';
import { startOfDay } from '../core/todayDigest';
import { plural } from '../i18n';
import { useStore } from '../state/store';
import { useLayerA11y } from '../ui/useLayerA11y';
import { useTr } from './context';
import { pilotHead } from './dailyAssistant';
import { photoTime } from './days';
import { Icon } from './icons';
import { useLx } from './lxStore';
import { syncPhotoStatuses } from './photoStatusSync';
import { usePilotUi } from './pilotUi';
import { Thumb } from './Thumb';
import { useLxPhotos } from './useLxPhotos';
import { last7 } from './weekOrder';
import { personalWhyFull, useWhyContext } from './why';

/**
 * lumin/PilotReport.tsx
 * „Am hotărât 12, te întreb de 4”: ce a pus Pilotul Pro, de ce, poză cu poză, și „Pune totul înapoi”.
 * Din jurnalul AI, deci exact ce s-a întâmplat, nu o socoteală refăcută.
 */
const PAGE = 40;
/** Motive care nu spun nimic despre poză: în locul lor, dovada. */
const VAGUE = ['lx.why.fallbackKeep', 'lx.why.fallbackDrop', 'lx.why.peopleFallbackDrop'];
type Row = AiAutoUndoItem & { entry: number };

export function PilotReport() {
  const tr = useTr();
  const close = usePilotUi(s => s.close);
  const entryId = usePilotUi(s => s.entryId);
  const layer = useLayerA11y<HTMLDivElement>();
  const photos = useLxPhotos();
  const [entries, setEntries] = useState<AiJournalEntry[] | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const all = (await recentAiActivity(500)).filter(e => e.category === PILOT && e.autoUndo?.length);
    const today = all.filter(e => e.at >= startOfDay());
    setEntries(entryId === 'week' ? all.filter(e => e.at >= last7()) : entryId !== null ? all.filter(e => e.id === entryId) : today.length ? today : all.slice(0, 1));
  }, [entryId]);
  useEffect(() => { void load(); }, [load]);

  const byId = useMemo(() => new Map(photos.map(p => [p.id, p])), [photos]);
  const rows = useMemo<Row[]>(() => (entries ?? []).flatMap(e => (e.autoUndo ?? []).filter(i => byId.has(i.id)).map(i => ({ ...i, back: i.back || !!e.undoneAt, entry: e.id! }))), [entries, byId]);
  const ask = useMemo(() => photos.filter(p => !p.aside && p.status === 'review' && startOfDay(photoTime(p)) === startOfDay()), [photos]);
  const live = rows.filter(r => !r.back);
  const put = async (only?: Row) => {
    setBusy(true);
    const done: string[] = [];
    for (const id of new Set(only ? [only.entry] : live.map(r => r.entry))) done.push(...await undoPilotEntry(id, only ? [only.id] : undefined));
    await syncPhotoStatuses(done);
    await load();
    setBusy(false);
  };
  const why = useWhyContext();
  const proof = (r: Row) => tr(r.why === 'keep' ? 'v39.pro.why.keep' : 'v39.pro.why.drop', { hits: r.hits ?? 0, total: r.of ?? 0 });
  /** Ce se vede în poză; fără un motiv anume, dovada: în câte verificări ați ales la fel. */
  const seen = (r: Row) => {
    const w = personalWhyFull(byId.get(r.id)!, why, tr);
    return w.keep === (r.to === 'selected') && !VAGUE.some(k => w.sentence.includes(tr(k))) ? w.sentence : proof(r);
  };
  const reason = (r: Row) => r.why === 'dup' ? tr((byId.get(r.id)?.faceCount ?? 0) > 0 ? 'v39.pro.why.dupPeople' : 'v39.pro.why.dup')
    : r.why === 'copy' ? tr('v39.pro.why.copy')
    : seen(r);

  if (!entries) return null;
  const section = (to: 'rejected' | 'selected') => {
    const list = rows.slice(0, shown).filter(r => r.to === to);
    if (!list.length) return null;
    const measured = list.find(r => !r.back && (r.why === 'keep' || r.why === 'drop'));
    return (
      <section>
        <h3>{tr(to === 'rejected' ? 'v39.pro.rep.dropped' : 'v39.pro.rep.kept', { count: live.filter(r => r.to === to).length || list.length })}</h3>
        {measured && <small>{proof(measured)}</small>}
        <ul>
          {list.map(r => {
            const p = byId.get(r.id)!, k = r.keptId ? byId.get(r.keptId) : undefined;
            return (
              <li key={`${r.entry}-${r.id}`} className={r.back ? 'back' : ''}>
                <button className="v39p-pic" onClick={() => useLx.getState().openViewer(k ? [p.id, k.id] : [p.id], 0)} aria-label={tr('v39.pro.rep.see')}>
                  <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
                  {k && <span aria-hidden="true"><Thumb id={k.id} lqip={k.lqip} edits={k.edits} /></span>}
                </button>
                <p>{r.back ? tr('v39.pro.rep.wasBack') : reason(r)}</p>
                {!r.back && <button className="v38p-mini-btn" disabled={busy} onClick={() => void put(r)}>{tr('v39.pro.rep.back')}</button>}
              </li>
            );
          })}
        </ul>
      </section>
    );
  };
  const n = live.length;
  return createPortal(
    <div className="lx rc v39p-layer report" ref={layer} role="dialog" aria-modal="true" aria-label={tr('v39.pro.rep.title')}>
      <div className="v39p-top">
        <button className="v38p-round plain" onClick={close} aria-label={tr('lx.close')}><Icon name="x" size={22} /></button>
        <b>{tr('v39.pro.rep.title')}</b><span />
      </div>
      <div className="v39p-list">
        <h2>{n === 0 ? tr('v39.pro.rep.allBack') : pilotHead(n, entryId === null ? ask.length : 0, tr)}</h2>
        <p>{tr(n === 0 ? 'v39.pro.rep.allBackSub' : 'v39.pro.rep.safe')}</p>
        {section('rejected')}
        {section('selected')}
        {rows.length > shown && <button className="v38p-second" onClick={() => setShown(x => x + PAGE)}>{tr('v39.pro.rep.more', { count: rows.length - shown })}</button>}
      </div>
      <div className="v39p-foot">
        {ask.length > 0
          ? <button className="v38p-cta" onClick={() => { close(); useLx.getState().openSort(ask.map(p => p.id), tr('lx.wall.waitingGoTitle')); }}>{tr(plural(ask.length, 'v39.pro.rep.ask.one', 'v39.pro.rep.ask.other'), { count: ask.length })}</button>
          : <button className="v38p-cta" onClick={close}>{tr('v39.pro.res.done')}</button>}
        {n > 0 && <button className="v38p-link dark" disabled={busy} onClick={() => void put()}>{tr('v39.pro.rep.backAll')}</button>}
      </div>
    </div>,
    document.body
  );
}
