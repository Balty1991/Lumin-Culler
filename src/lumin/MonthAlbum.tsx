import './v38-creatii.css';
import './v39-album.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { db, type AlbumRecord } from '../core/db';
import { formatBytes } from '../core/freedSpace';
import { noteProUse } from '../core/proUse';
import { intlTag, plural } from '../i18n';
import { useStore, type PhotoView } from '../state/store';
import { maybeAskForReview } from '../state/reviewPrompt';
import { useLayerA11y } from '../ui/useLayerA11y';
import { AlbumPages, type AlbumSheet } from './AlbumPages';
import { makeAlbumPdf, type AlbumPdf } from './albumPdf';
import { pickFilmMimeType } from '../core/recapVideoRender';
import type { BurstFilm } from './burstFilm';
import { PhotoPicker } from './CollageCreator';
import { useTr } from './context';
import { Shot } from './creationShots';
import { FilmSheet } from './FilmSheet';
import { withoutHidden } from './hiddenPeople';
import { Icon } from './icons';
import { useLx } from './lxStore';
import {
  albumMonths, albumView, exportRight, frozen, makeCover, monthDone, monthNeed, monthRange, removePhoto, replacePhoto,
  settleCover, viewIds, writeLine, writeTitle
} from './monthAlbum';
import { markAlbumSeen, monthAlbum, monthTitle, restartAlbum, saveAlbum } from './monthAlbumStore';
import { NeedScreen } from './NeedScreen';
import { setPaywallContext } from './paywallMoment';
import { learnFromShare } from './signals';
import { useHoldAnalysis } from './useHoldAnalysis';
import { useLxPhotos } from './useLxPhotos';
import { makeYearMinute } from './yearMinute';
import { shareYearBook } from './yearBook';

/**
 * lumin/MonthAlbum.tsx
 * „Decembrie e gata”: albumul lunii, făcut din pozele păstrate, răsfoit cu degetul. O poză atinsă se
 * schimbă sau se scoate; titlul și rândurile le scrie omul. Totul e liber; doar PDF-ul albumelor de
 * după primul cere Pro (monthAlbum.ts, exportRight).
 */
type Work = { kind: 'pdf' | 'film'; value: number; total: number } | null;

export function MonthAlbum({ id, onClose }: { id: string; onClose: () => void }) {
  const all = useLxPhotos();
  const [state, setState] = useState<{ id: string; rec: AlbumRecord | null; albums: AlbumRecord[] } | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const rec = await monthAlbum(id).catch(() => null);
      const albums = await db.albums.where('kind').equals('month').toArray().catch(() => []);
      if (rec) void markAlbumSeen(id).catch(() => undefined);
      if (alive) setState({ id, rec: rec && { ...rec, seen: true }, albums });
    })();
    return () => { alive = false; };
  }, [id]);
  // Oamenii ascunși se citesc la deschidere: ecranul de ascuns nu se poate deschide peste album.
  const photos = useMemo(() => withoutHidden(all), [all]);
  if (!state) return null;
  const rec = state.id === id ? state.rec : null;
  if (state.id === id && (!rec || !albumView(rec, photos).length)) return <MonthNeed id={id} photos={photos} albums={state.albums} onClose={onClose} />;
  return rec ? <AlbumScreen key={id} first={rec} albums={state.albums} photos={photos} onClose={onClose} /> : null;
}

function MonthNeed({ id, photos, albums, onClose }: { id: string; photos: PhotoView[]; albums: AlbumRecord[]; onClose: () => void }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const [need] = useState(() => monthNeed(photos, id) ?? { what: 'kept' as const, have: 0, need: 6, ids: [], pending: 0, go: 'gallery' as const });
  const [other] = useState(() => albumMonths(photos, albums).find(m => m !== id));
  return <NeedScreen need={need} title={tr('v39.album.of', { month: monthTitle(id, locale) })} onClose={onClose}
    extra={other ? { label: tr('v39.album.openOther', { month: monthTitle(other, locale) }), go: () => useLx.getState().openMonthAlbum(other) } : undefined} />;
}

function range(photos: readonly PhotoView[], locale: string): string {
  const times = photos.map(p => p.capturedAt ?? p.importedAt);
  // formatRange lipsește din tipurile vechi și din WebView-urile foarte vechi: atunci, prima zi.
  const f = new Intl.DateTimeFormat(intlTag(locale), { day: 'numeric', month: 'long' }) as Intl.DateTimeFormat & { formatRange: (a: number, b: number) => string };
  try { return f.formatRange(Math.min(...times), Math.max(...times)); } catch { return f.format(Math.min(...times)); }
}

function AlbumScreen({ first, albums, photos, onClose }: { first: AlbumRecord; albums: AlbumRecord[]; photos: PhotoView[]; onClose: () => void }) {
  useHoldAnalysis();
  const tr = useTr();
  const layer = useLayerA11y<HTMLDivElement>();
  const locale = useStore(s => s.locale);
  const premium = useStore(s => s.premium);
  const premiumLocked = useStore(s => s.premiumLocked);
  const [rec, setRec] = useState(first);
  const [at, setAt] = useState(0);
  const [touched, setTouched] = useState<PhotoView | null>(null);
  const [replacing, setReplacing] = useState<PhotoView | null>(null);
  const [work, setWork] = useState<Work>(null);
  const [done, setDone] = useState<AlbumPdf | null>(null);
  const [film, setFilm] = useState<BurstFilm | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);

  const month = monthTitle(rec.id, locale, false);
  const view = useMemo(() => albumView(rec, photos), [rec, photos]);
  const inAlbum = useMemo(() => view.flatMap(p => p.photos), [view]);
  const sheets = useMemo<AlbumSheet[]>(() => view.map((p, i) => ({
    key: p.src, photos: p.photos,
    spec: i === 0 ? { kind: 'cover', title: rec.title.trim() || monthTitle(rec.id, locale), sub: tr('v39.album.cover.sub', { count: inAlbum.length, range: range(inAlbum, locale) }), line: p.line }
      : { kind: 'page', line: p.line, number: i + 1 }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [view, inAlbum, rec.title, rec.id, locale]);
  const page = Math.min(at, view.length - 1), src = view[page]?.src ?? 0;
  const days = new Set(inAlbum.map(p => new Date(p.capturedAt ?? p.importedAt).toDateString())).size;
  const right = exportRight(rec, albums, premiumLocked);
  const months = useMemo(() => albumMonths(photos, albums).filter(m => m !== rec.id), [photos, albums, rec.id]);
  const pool = useMemo(() => {
    const [from, to] = monthRange(rec.id), used = new Set(inAlbum.map(p => p.id));
    return photos.filter(p => !p.aside && p.status !== 'rejected' && p.capturedAt !== undefined && p.capturedAt >= from && p.capturedAt < to && !used.has(p.id))
      .sort((a, b) => Number(b.status === 'selected') - Number(a.status === 'selected') || a.capturedAt! - b.capturedAt!);
  }, [photos, inAlbum, rec.id]);

  const change = (next: (a: AlbumRecord) => AlbumRecord) => {
    const out = next(settleCover(rec, view));
    if (out === rec) return;
    setRec(out); setDone(null);
    void saveAlbum(out).catch(() => useStore.getState().setNotice(tr('v39.album.saveFailed')));
  };
  const act = (what: 'cover' | 'remove') => {
    const p = touched!;
    setTouched(null);
    change(a => (what === 'cover' ? makeCover : removePhoto)(a, p.id, Date.now()));
  };
  const restart = async () => {
    if (!(await useStore.getState().askConfirm(tr('v39.album.restart.ask'), { confirmLabel: tr('v39.album.restart') }))) return;
    const out = await restartAlbum(rec);
    if (out) { setRec(out); setDone(null); setAt(0); } else useStore.getState().setNotice(tr('v39.album.restart.few'));
  };

  const pdf = async () => {
    // Dreptul se citește din bază chiar acum: „primul gratuit” nu are voie să depindă de ce știa ecranul.
    const known = await db.albums.where('kind').equals('month').toArray().catch(() => albums);
    if (exportRight(rec, known, useStore.getState().premiumLocked) === 'locked') {
      setPaywallContext(tr('v39.album.paywall', { month }));
      if (useStore.getState().gatePremium('album')) return;
    }
    const control = new AbortController();
    stop.current = control;
    setDone(null); setWork({ kind: 'pdf', value: 0, total: sheets.length });
    try {
      const out = await makeAlbumPdf(sheets, (value, total) => setWork({ kind: 'pdf', value, total }), control.signal);
      if (control.signal.aborted) return;
      if (!out) { useStore.getState().setNotice(tr('v39.album.failed')); return; }
      // Făcut = al omului, și fără abonament. Câmpul se scrie peste ce e în bază, ca să nu piardă o editare.
      await db.albums.update(rec.id, { unlocked: true });
      setRec(r => ({ ...r, unlocked: true }));
      noteProUse({ monthAlbums: 1 });
      void learnFromShare(inAlbum);
      setDone(out); setWork(null);
      await send(out);
      maybeAskForReview(1);
    } catch { useStore.getState().setNotice(tr('v39.album.failed')); } finally { setWork(null); stop.current = null; }
  };
  const send = (out: AlbumPdf) => shareYearBook(out.blob, `cherrypic-album-${rec.id}.pdf`);

  const makeFilm = async () => {
    const control = new AbortController();
    stop.current = control;
    setWork({ kind: 'film', value: 0, total: 1 });
    try {
      const list = [...inAlbum].sort((a, b) => (a.capturedAt ?? 0) - (b.capturedAt ?? 0));
      const f = await makeYearMinute(list.map(p => ({ id: p.id, at: p.capturedAt ?? p.importedAt })), t => new Date(t).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'short' }),
        rec.title.trim() || monthTitle(rec.id, locale), 'happy', value => setWork(w => (w ? { ...w, value } : w)), control.signal);
      if (control.signal.aborted) return;
      if (f) setFilm(f); else useStore.getState().setNotice(tr('v39.album.film.failed'));
    } catch { useStore.getState().setNotice(tr('v39.album.film.failed')); } finally { setWork(null); stop.current = null; }
  };
  const sendPhotos = async () => { if (await useStore.getState().exportSelection('apps', viewIds(view))) void learnFromShare(inAlbum); };

  const now = Date.now(), ready = monthDone(rec.id, now);
  const pageName = (i: number) => (i === 0 ? tr('v39.album.cover') : tr('v39.album.page', { index: i + 1 }));
  return createPortal(
    <div className="lx rc v39-alb" role="dialog" aria-modal="true" aria-label={tr('v39.album.of', { month: monthTitle(rec.id, locale) })} ref={layer}>
      <header className="v39-alb-top">
        <button className="v39-x" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
      </header>
      <div className="v39-alb-scroll">
        <h1>{tr(ready ? 'v39.album.ready' : 'v39.album.soFar', { month })}</h1>
        <p className="v39-alb-sub">{tr(`v39.album.sub${rec.edited ? '.edited' : ''}${days === 1 ? '.one' : ''}`, { count: inAlbum.length, days })} {tr(ready || frozen(rec) ? 'v39.album.sub.touch' : 'v39.album.sub.open')}</p>
        <AlbumPages sheets={sheets} at={page} onAt={setAt} label={pageName} onPhoto={work ? undefined : setTouched} />
        <p className="v39-alb-count" aria-live="polite">{page === 0 ? tr('v39.album.coverOf', { total: view.length }) : tr('v39.album.pageOf', { name: pageName(page), total: view.length })}</p>
        {page === 0 && <label className="v38-field"><span>{tr('v39.album.title.label')}</span>
          <input value={rec.title} disabled={!!work} maxLength={40} placeholder={monthTitle(rec.id, locale)} onChange={e => change(a => writeTitle(a, e.target.value, Date.now()))} /></label>}
        <label className="v38-field"><span>{tr(page === 0 ? 'v39.album.line.cover' : 'v39.album.line.page', { index: page + 1 })}</span>
          <textarea key={src} rows={3} disabled={!!work} value={rec.pages[src]?.line ?? ''} maxLength={90} placeholder={tr('v39.album.line.hint')} onChange={e => change(a => writeLine(a, src, e.target.value, Date.now()))} /></label>
        <div className="v39-alb-more">
          {pickFilmMimeType() !== null && inAlbum.length >= 2 && <button className="v39-line-btn" disabled={!!work} onClick={() => void makeFilm()}><Icon name="film" size={20} /><span><b>{tr('v39.album.film')}</b><small>{tr('v39.album.film.sub', { count: inAlbum.length })}</small></span></button>}
          <button className="v39-line-btn" disabled={!!work} onClick={() => void sendPhotos()}><Icon name="share" size={20} /><span><b>{tr('v39.album.send')}</b><small>{tr('v39.album.send.sub', { count: inAlbum.length })}</small></span></button>
          {frozen(rec) && <button className="v39-line-btn" disabled={!!work} onClick={() => void restart()}><Icon name="reset" size={20} /><span><b>{tr('v39.album.restart')}</b><small>{tr('v39.album.restart.sub')}</small></span></button>}
        </div>
        {months.length > 0 && <section className="v39-alb-months" aria-label={tr('v39.album.months')}>
          <h2>{tr('v39.album.months')}</h2>
          <div className="v38-row v38-chips">{months.map(m => <button key={m} disabled={!!work} onClick={() => useLx.getState().openMonthAlbum(m)}>{monthTitle(m, locale)}</button>)}</div>
        </section>}
      </div>
      <div className="v39-alb-foot">
        {work ? (
          <WorkBar label={work.kind === 'pdf' ? tr('v39.album.working', { index: Math.min(work.value + 1, work.total), total: work.total }) : tr('v39.album.film.working', { percent: Math.round(work.value * 100) })}
            part={work.value / work.total} onStop={() => stop.current?.abort()} />
        ) : done ? (
          <>
            <p className="v39-foot-note"><b>{tr(plural(done.pages, 'v39.album.done.one', 'v39.album.done'), { dpi: done.dpi, pages: done.pages, size: formatBytes(done.blob.size, locale) })}</b>{done.small > 0 && ` ${tr(done.small === 1 ? 'v39.album.small.one' : 'v39.album.small', { count: done.small })}`}</p>
            <button className="v38-cta" onClick={() => void send(done)}>{tr('v39.album.sendAgain')}</button>
          </>
        ) : (
          <>
            {(right !== 'pro' || premium) && <p className="v39-foot-note">{tr(`v39.album.right.${right}`)}</p>}
            <button className="v38-cta" onClick={() => void pdf()}>{tr(right === 'locked' ? 'v39.album.make.pro' : 'v39.album.make')}</button>
          </>
        )}
      </div>
      {touched && <PhotoActions photo={touched} isCover={view[0]?.photos[0]?.id === touched.id} canReplace={pool.length > 0} last={inAlbum.length <= 1}
        onReplace={() => { setReplacing(touched); setTouched(null); }} onCover={() => act('cover')} onRemove={() => act('remove')} onClose={() => setTouched(null)} />}
      {replacing && <div className="v39-pick" role="dialog" aria-modal="true" aria-label={tr('v38.cre.card.pickOne')}>
        <PhotoPicker pool={pool} chosen={[]} max={1} single onDone={([next]) => { const old = replacing; setReplacing(null); if (next) change(a => replacePhoto(a, old.id, next, Date.now())); }} />
      </div>}
      {film && <FilmSheet film={film} onClose={() => setFilm(null)} />}
    </div>,
    document.body
  );
}

/** Progresul, cu „Oprește”, în locul butonului de jos. */
export function WorkBar({ label, part, onStop }: { label: string; part: number; onStop: () => void }) {
  const tr = useTr();
  return (
    <div className="v39-work" role="status">
      <span>{label}</span>
      <div className="v39-bar"><i style={{ width: `${Math.round(part * 100)}%` }} /></div>
      <button className="v38-link" onClick={onStop}>{tr('v39.album.stop')}</button>
    </div>
  );
}

/** Ce poți face cu poza atinsă. „Scoate” o ia doar din album: poza rămâne în galerie. */
export function PhotoActions({ photo, isCover, canReplace, last, removeLabel, onReplace, onCover, onRemove, onClose }: { photo: PhotoView; isCover: boolean; canReplace: boolean; last: boolean; removeLabel?: string; onReplace: () => void; onCover: () => void; onRemove: () => void; onClose: () => void }) {
  const tr = useTr();
  const layer = useLayerA11y<HTMLDivElement>();
  return (
    <div className="v39-sheet-wrap" onClick={onClose}>
      <div className="v39-sheet" role="dialog" aria-modal="true" aria-label={tr('v39.album.photo')} ref={layer} onClick={e => e.stopPropagation()}>
        <div className="v39-sheet-pic"><Shot photo={photo} full /><button className="v38-glass" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button></div>
        {canReplace && <button className="v39-line-btn" onClick={onReplace}><Icon name="similar" size={20} /><span><b>{tr('v39.album.photo.replace')}</b></span></button>}
        {!isCover && <button className="v39-line-btn" onClick={onCover}><Icon name="book" size={20} /><span><b>{tr('v39.album.photo.cover')}</b></span></button>}
        {!last && <button className="v39-line-btn" onClick={onRemove}><Icon name="x" size={20} /><span><b>{removeLabel ?? tr('v39.album.photo.remove')}</b><small>{tr('v39.album.photo.remove.sub')}</small></span></button>}
      </div>
    </div>
  );
}
