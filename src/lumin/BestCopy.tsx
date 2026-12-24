import './v38-creatii.css';
import './v39-copie.css';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatBytes } from '../core/freedSpace';
import { TreeCopy, treeCopyAvailable } from '../core/nativeTreeCopy';
import type { TreeState } from '../core/bestCopy';
import { intlTag, necesitaDe, plural } from '../i18n';
import { useStore, type PhotoView } from '../state/store';
import { useLayerA11y } from '../ui/useLayerA11y';
import { copyBacklog, copyChoice, copyDest, setCopyDest, startBestCopy, stopBestCopy, useBestCopy } from './bestCopyRun';
import { useTr } from './context';
import { Shot } from './creationShots';
import { Icon } from './icons';
import { usePacedPhotos } from './useLxPhotos';

/** „1.240 de”: numărul gata scris, cu „de” unde îl cere româna. */
function useCount(): (n: number) => string {
  const locale = useStore(s => s.locale);
  return n => n.toLocaleString(intlTag(locale)) + (locale === 'ro' && necesitaDe(n) ? ' de' : '');
}

/**
 * lumin/BestCopy.tsx
 * „Copia pozelor bune”: pozele păstrate, copiate pe un card, pe un stick sau într-un folder ales de om.
 * Gratuită. Nu șterge nimic și nu propune ștergerea de pe telefon: e o copie în plus, nu o mutare.
 */
export function BestCopyRow() {
  const tr = useTr(), count = useCount();
  const locale = useStore(s => s.locale);
  const [open, setOpen] = useState(false);
  const photos = usePacedPhotos();
  const collections = useStore(s => s.collections);
  const { running, progress } = useBestCopy();
  const [fresh, setFresh] = useState<number | null>(null);
  useEffect(() => {
    if (running || open || !treeCopyAvailable()) return;
    let alive = true;
    void copyBacklog(copyChoice(photos).photos).then(b => { if (alive) setFresh(b ? b.left.length : null); }).catch(() => {});
    return () => { alive = false; };
  }, [photos, collections, running, open]);
  if (!treeCopyAvailable()) return null;
  const sub = running && progress ? tr('v39.copy.row.running', { done: progress.done.toLocaleString(intlTag(locale)), total: progress.total.toLocaleString(intlTag(locale)) })
    : fresh === null ? tr('v39.copy.row.sub')
      : fresh === 0 ? tr('v39.copy.row.upToDate')
        : tr(plural(fresh, 'v39.copy.row.new.one', 'v39.copy.row.new'), { n: count(fresh) });
  return (
    <>
      <button className="lx-row button" onClick={() => setOpen(true)}>
        <span><b>{tr('v39.copy.title')}</b><small>{sub}</small></span>
        <span className="lx-chev" aria-hidden="true">›</span>
      </button>
      {open && <BestCopy onClose={() => setOpen(false)} />}
    </>
  );
}

const facesFirst = (a: PhotoView, b: PhotoView) => (b.faceCount ? 1 : 0) - (a.faceCount ? 1 : 0) || b.aiScore - a.aiScore;

export function BestCopy({ onClose }: { onClose: () => void }) {
  const tr = useTr(), count = useCount();
  const locale = useStore(s => s.locale);
  const layer = useLayerA11y<HTMLDivElement>();
  const { running, stopping, progress, outcome, clear } = useBestCopy();
  const photos = usePacedPhotos();
  const choice = useMemo(() => copyChoice(photos), [photos]);
  const shots = useMemo(() => [...choice.photos].sort(facesFirst).slice(0, 3), [choice]);
  const [dest, setDest] = useState(copyDest);
  const [place, setPlace] = useState<TreeState | null>(null);
  const [left, setLeft] = useState<PhotoView[]>(choice.photos);
  /** Selectorul a fost închis fără alegere: de obicei cardul întreg, pe care telefonul nu-l lasă ales. */
  const [notPicked, setNotPicked] = useState<'cancelled' | 'none' | null>(null);

  useEffect(() => {
    if (running) return;
    let alive = true;
    void (async () => {
      const state = dest ? await TreeCopy.checkTree({ treeUri: dest }).catch((): TreeState => ({ ok: false, reason: 'gone', name: '', onPhone: false, leftovers: [] })) : null;
      const back = await copyBacklog(choice.photos).catch(() => null);
      if (alive) { setPlace(state); setLeft(back?.left ?? choice.photos); }
    })();
    return () => { alive = false; };
  }, [dest, choice, running]);

  const pick = async () => {
    setNotPicked(null);
    try {
      const r = await TreeCopy.pickDirectory();
      if (r.cancelled || !r.treeUri) { setNotPicked('cancelled'); return; }
      clear();
      setCopyDest(r.treeUri);
      setPlace(null);
      setDest(r.treeUri);
      if (r.treeUri === dest) setPlace(await TreeCopy.checkTree({ treeUri: r.treeUri }).catch(() => null));
    } catch { setNotPicked('none'); }
  };
  const go = () => { if (dest) void startBestCopy(dest); };
  const close = () => { if (!running) clear(); onClose(); };

  const bytes = left.reduce((n, p) => n + (p.sizeBytes ?? 0), 0);
  const size = bytes > 0 ? formatBytes(bytes, locale).replace(' ', '\u00a0') : '';
  const photosOf = (n: number, key: string) => tr(plural(n, `${key}.one`, key), { n: count(n) });
  const problem = outcome?.stopped && outcome.stopped !== 'cancelled' ? outcome.stopped : place && !place.ok ? place.reason ?? 'gone' : null;
  const finished = outcome && !outcome.stopped;

  let title: string, body: string, cta: { label: string; run: () => void } | null = null, other: { label: string; run: () => void } | null = null;
  const again = { label: tr('v39.copy.pickOther'), run: () => void pick() };
  if (running) {
    const p = progress;
    title = p ? tr('v39.copy.run.title', { done: p.done.toLocaleString(intlTag(locale)), total: p.total.toLocaleString(intlTag(locale)) }) : tr('v39.copy.run.reading');
    body = tr('v39.copy.run.body');
    cta = null;
  } else if (finished) {
    title = photosOf(outcome.safe, 'v39.copy.done.title');
    body = tr('v39.copy.done.body');
    cta = { label: tr('v39.copy.done.ok'), run: close };
  } else if (problem) {
    title = tr(`v39.copy.stop.${problem}`);
    body = tr(`v39.copy.stop.${problem}.body`);
    const lost = problem === 'permission' || problem === 'readonly' || problem === 'full';
    cta = lost ? { label: tr('v39.copy.pick'), run: () => void pick() } : { label: tr(outcome ? 'v39.copy.resume' : 'v39.copy.retry'), run: go };
    other = lost ? (problem === 'full' ? { label: tr('v39.copy.resume'), run: go } : null) : again;
  } else if (outcome) {
    title = tr('v39.copy.stop.cancelled');
    body = tr('v39.copy.stop.cancelled.body');
    cta = { label: tr('v39.copy.resume'), run: go };
  } else if (!choice.photos.length) {
    title = tr('v39.copy.none');
    body = tr('v39.copy.none.body');
    cta = { label: tr('v39.copy.done.ok'), run: close };
  } else if (dest && place) {
    title = left.length ? photosOf(left.length, left.length < choice.photos.length ? 'v39.copy.ready.new' : 'v39.copy.ready') : tr('v39.copy.row.upToDate');
    body = tr('v39.copy.ready.body');
    // Și când totul pare copiat: verificarea recitește folderul și pune la loc ce lipsește.
    cta = { label: tr(left.length ? 'v39.copy.go' : 'v39.copy.check'), run: go };
    other = again;
  } else {
    title = tr('v39.copy.intro');
    body = tr('v39.copy.intro.body');
    cta = { label: tr('v39.copy.pick'), run: () => void pick() };
  }

  const intro = !running && !outcome && !problem && choice.photos.length > 0;
  const tight = intro && place?.free !== undefined && bytes > place.free;
  const pct = progress?.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return createPortal(
    <div ref={layer} className="lx rc v39-copy" role="dialog" aria-modal="true" aria-label={tr('v39.copy.title')}>
      <button className="v38-glass v39-copy-x" onClick={close} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
      <div className="v39-copy-scroll">
        <div className={`v39-copy-shots n${shots.length}`} aria-hidden="true">{shots.map(p => <Shot key={p.id} photo={p} full />)}</div>
        <div className="v39-copy-text">
          <h1 aria-live={running ? undefined : 'polite'}>{title}</h1>
          <p>{body}</p>
          {running && (
            <>
              <div className="v39-copy-bar" role="progressbar" aria-label={tr('v39.copy.title')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ transform: `scaleX(${pct / 100})` }} /></div>
              {!!progress?.bytesTotal && <p className="v39-copy-size">{tr('v39.copy.run.size', { done: formatBytes(Math.min(progress.bytes, progress.bytesTotal), locale), total: formatBytes(progress.bytesTotal, locale) })}</p>}
            </>
          )}
          {!running && outcome?.stopped && outcome.safe > 0 && <p className="strong">{photosOf(outcome.safe, 'v39.copy.stop.safe')} {outcome.left > 0 && photosOf(outcome.left, 'v39.copy.stop.left')}</p>}
          {outcome && outcome.unreadable > 0 && <p>{photosOf(outcome.unreadable, 'v39.copy.unreadable')}</p>}
          {finished && outcome.left > outcome.unreadable && <p>{photosOf(outcome.left - outcome.unreadable, 'v39.copy.notWritten')}</p>}
          {outcome && outcome.unlocated > 0 && <p>{tr('v39.copy.unlocated')}</p>}
          {intro && (
            <dl className="v39-copy-facts">
              {place?.ok && <div><dt>{tr('v39.copy.fact.where')}</dt><dd>{[place.label ?? (place.onPhone ? tr('v39.copy.onPhone') : ''), place.name].filter(Boolean).join(' · ')}</dd></div>}
              {(!dest || left.length > 0) && <div><dt>{tr('v39.copy.fact.what')}</dt><dd>{photosOf(left.length, 'v39.copy.photos')}{size && `, ${tr('v39.copy.about', { size })}`}</dd></div>}
              <div><dt>{tr('v39.copy.fact.how')}</dt><dd>{tr('v39.copy.fact.how.v')}</dd></div>
              <div><dt>{tr('v39.copy.fact.not')}</dt><dd>{tr('v39.copy.fact.not.v')}{choice.unreachable > 0 && ` ${photosOf(choice.unreachable, 'v39.copy.unreachable')}`}</dd></div>
            </dl>
          )}
          {intro && place?.onPhone && <p className="v39-copy-tip">{tr('v39.copy.onPhone.tip')}</p>}
          {tight && <p className="v39-copy-tip">{tr('v39.copy.tight', { size: formatBytes(place!.free!, locale) })}</p>}
          {notPicked ? <p className="v39-copy-tip" role="status">{tr(`v39.copy.pick.${notPicked}`)}</p>
            : intro && !dest && <p className="v39-copy-tip">{tr('v39.copy.pick.hint')}</p>}
        </div>
      </div>
      <div className="v39-copy-foot">
        {running ? <button className="v38-cta" disabled={stopping} onClick={stopBestCopy}>{tr(stopping ? 'v39.copy.stopping' : 'v39.copy.stop')}</button>
          : cta && <button className="v38-cta" onClick={cta.run}>{cta.label}</button>}
        {!running && other && <button className="v38-link" onClick={other.run}>{other.label}</button>}
      </div>
    </div>,
    document.body
  );
}
