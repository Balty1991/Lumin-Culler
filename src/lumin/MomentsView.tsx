import { byShow } from './beauty';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { PhotoRange, useLxPhotos, usePacedPhotos } from './useLxPhotos';
import { useArchive } from './archive';
import { cachedWrite, cloudEnabled, cloudWrite } from './cloud';
import { useStore } from '../state/store';
import { bestSpread, buildEvents, buildMomentAlbums, type MomentAlbum } from './momentAlbums';
import { useTripPlaces } from './tripPlaces';
import { eventPhotos, goodPhotos, savedAlbums, savedEvents, saveEvent } from './eventOffer';
import { capitalizeFirst } from './format';
import { useLx } from './lxStore';
import { useTr } from './context';
import { Icon } from './icons';
import { Thumb } from './Thumb';
import { StoryButton } from './Story';
import { CollageButton } from './CollageSheet';
import { canMakePhoneAlbums, copyToPhoneAlbum } from './phoneAlbums';
import type { PhotoView } from '../state/store';
import { intlTag, baseLocale } from '../i18n';

/**
 * lumin/MomentsView.tsx
 * Galerie → Momente: albumele care s-au făcut singure. Fiecare e o copertă
 * mare (cea mai bună poză păstrată), cu numele momentului; o atingere îl
 * deschide, de unde se sortează sau se trimit alegerile.
 */
/**
 * Momentele depind doar de lista de poze: calculate o dată și ținute între vizite (Muse val 11, K1-5 —
 * la 30.000 de poze, fiecare intrare în filă costa 12–18 s). Cheia: aceleași obiecte din care se
 * face lista vizibilă (pozele, dosarul privat, arhiva, intervalul) și limba.
 */
let momentsCache: { key: readonly unknown[]; albums: MomentAlbum<PhotoView>[]; events: MomentAlbum<PhotoView>[] } | null = null;
export function cachedMoments(key: readonly unknown[], photos: readonly PhotoView[], locale: 'ro' | 'en') {
  if (momentsCache && momentsCache.key.length === key.length && momentsCache.key.every((k, i) => k === key[i])) return momentsCache;
  momentsCache = { key, albums: buildMomentAlbums(photos, locale), events: buildEvents(photos, locale) };
  return momentsCache;
}

export function MomentsView() {
  const photos = useLxPhotos();
  const paced = usePacedPhotos();
  const collections = useStore(s => s.collections);
  const archived = useArchive(s => s.ids);
  const range = useContext(PhotoRange);
  const locale = useStore(s => s.locale);
  const tr = useTr();
  const [open, setOpen] = useState<string | null>(null);
  const { albums, events: rawEvents } = useMemo(
    () => cachedMoments([paced, collections, archived, range?.[0], range?.[1], locale], photos, baseLocale(locale)),
    [paced, collections, archived, range, locale, photos]
  );
  // Vacanțele cu numele locului din poze („Vacanță · Grecia · 12–18 aug.”).
  const placed = useTripPlaces(rawEvents, photos, locale);
  // Albumele păstrate de om stau primele; evenimentul din care s-au făcut nu se mai arată încă o dată.
  const saved = useMemo(() => savedAlbums(collections, photos), [collections, photos]);
  const events = useMemo(() => { const has = savedEvents(collections); return placed.filter(e => !has({ id: e.id, kind: e.kind!, start: e.start, end: e.end })); }, [placed, collections]);
  const [shownAlbums, setShownAlbums] = useState(ALBUM_PAGE);
  const albumSentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = albumSentinel.current;
    if (!el || shownAlbums >= albums.length) return;
    if (typeof IntersectionObserver === 'undefined') { setShownAlbums(albums.length); return; }
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) setShownAlbums(n => Math.min(albums.length, n + ALBUM_PAGE));
    }, { rootMargin: '800px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [shownAlbums, albums.length, open]);
  const album = open ? (saved.find(a => a.id === open) ?? events.find(a => a.id === open) ?? albums.find(a => a.id === open)) : undefined;

  if (album) return <AlbumView key={album.id} album={album} onBack={() => setOpen(null)} />;
  if (!albums.length && !saved.length) return <p className="lx-empty">{tr('lx.moments.empty')}</p>;

  return (
    <>
    <AlbumStrip title={tr('v41.event.mine')} list={saved} onOpen={setOpen} />
    <AlbumStrip title={tr('lx.events.title')} list={events} onOpen={setOpen} />
    <div className="lx-albums">
      {albums.slice(0, shownAlbums).map((a, i) => (
        <button key={a.id} className="lx-album" style={{ animationDelay: `${Math.min(i, 10) * 50}ms` }} onClick={() => setOpen(a.id)}>
          <Thumb id={a.cover.id} lqip={a.cover.lqip} edits={a.cover.edits} className="lx-album-cover" />
          <span className="lx-album-shade" />
          <span className="lx-album-text">
            <b>{albumTitle(a, locale, tr)}</b>
            <span>{tr('lx.moments.meta', { count: a.photos.length, kept: a.photos.filter(p => p.status === 'selected').length })}</span>
          </span>
        </button>
      ))}
    </div>
    {shownAlbums < albums.length && <div ref={albumSentinel} className="lx-grid-sentinel" aria-hidden="true" style={{ height: 1 }} />}
    </>
  );
}

/** Un rând de coperte care se derulează într-o parte: albumele omului sau evenimentele găsite. */
function AlbumStrip({ title, list, onOpen }: { title: string; list: readonly MomentAlbum<PhotoView>[]; onOpen: (id: string) => void }) {
  const tr = useTr();
  if (!list.length) return null;
  return (
    <section className="lx-section">
      <div className="lx-section-head"><h2>{title}</h2></div>
      <div className="lx-events">
        {list.map(e => (
          <button key={e.id} className="lx-event" onClick={() => onOpen(e.id)}>
            <Thumb id={e.cover.id} lqip={e.cover.lqip} edits={e.cover.edits} />
            <span className="lx-album-shade" />
            <span className="lx-event-text"><b>{e.title}</b><span>{tr('lx.moments.meta', { count: e.photos.length, kept: e.photos.filter(p => p.status === 'selected').length })}</span></span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Câte albume se montează odată: la 30.000 de poze erau ~700 de coperți deodată (Muse val 12, E-1). */
const ALBUM_PAGE = 40;


export function albumTitle(a: MomentAlbum, locale: string, tr: (k: string, p?: Record<string, string | number>) => string): string {
  if (a.title) return a.title;
  const day = capitalizeFirst(new Date(a.start).toLocaleDateString(intlTag(locale), { weekday: 'long', day: 'numeric', month: 'short' })).replace(/(\d) /g, '$1\u00a0');
  const part = tr(`lx.moments.part.${a.part}`);
  return a.subject ? `${a.subject} · ${day}, ${part}` : `${day}, ${part}`;
}

/**
 * „Cele mai bune 30” dintr-un eveniment mare (o vacanță de 300 de poze): din
 * tot intervalul, ca să fie și începutul, și sfârșitul, și fiecare loc. Le
 * vezi, le păstrezi pe toate dintr-o atingere sau le trimiți.
 */
function BestOf({ album, title }: { album: MomentAlbum<PhotoView>; title: string }) {
  const tr = useTr();
  const setStatus = useStore(s => s.setStatus);
  const exportSelection = useStore(s => s.exportSelection);
  const setNotice = useStore(s => s.setNotice);
  const [picks, setPicks] = useState<PhotoView[] | null>(null);
  const n = Math.min(30, Math.max(10, Math.round(album.photos.length / 10)));
  if (!picks) return <button className="lx-btn primary wide" onClick={() => setPicks(bestSpread(album.photos, n))}>{tr('lx.best.button', { count: n, total: album.photos.length })}</button>;
  const keepAll = async () => {
    for (const p of picks) if (p.status !== 'selected') await setStatus(p.id, 'selected');
    setNotice(tr('lx.best.kept', { count: picks.length }));
    setPicks(null);
  };
  return (
    <section className="lx-section">
      <div className="lx-section-head"><h2>{tr('lx.best.title', { count: picks.length })}</h2></div>
      <div className="lx-grid">
        {picks.map((p, i) => (
          <button key={p.id} className={`lx-grid-cell ${p.status}`} onClick={() => useLx.getState().openViewer(picks.map(x => x.id), i)}>
            <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
          </button>
        ))}
      </div>
      <div className="lx-decide-actions lx-album-actions">
        <button className="lx-btn ghost" onClick={() => void exportSelection('apps', picks.map(p => p.id))}><Icon name="share" size={18} /> {tr('lx.wall.share')}</button>
        <CollageButton className="lx-btn ghost" photos={picks} title={title} subtitle={tr('lx.best.title', { count: picks.length })} />
        <button className="lx-btn primary" onClick={() => void keepAll()}>{tr('lx.best.keep')}</button>
      </div>
    </section>
  );
}

/** Un eveniment găsit se poate păstra și de aici; un album păstrat se redenumește sau se desface. */
function AlbumKeep({ album, title, onBack }: { album: MomentAlbum<PhotoView>; title: string; onBack: () => void }) {
  const tr = useTr();
  const { askPrompt, askConfirm, renameCollection, deleteCollection } = useStore.getState();
  const id = album.album;
  if (!id) {
    const good = goodPhotos(eventPhotos(album.photos));
    if (!good.length) return null;
    return <button className="lx-link center v41-event-link" onClick={() => { void saveEvent({ id: album.id, kind: album.kind!, start: album.start, end: album.end }, title, good).then(ok => { if (ok) onBack(); }); }}>{tr('v41.event.keep')}</button>;
  }
  const rename = async () => { const name = await askPrompt(tr('v41.event.prompt'), title, { confirmLabel: tr('v41.event.rename') }); if (name?.trim()) await renameCollection(id, name); };
  const remove = async () => { if (await askConfirm(tr('v41.event.removeAsk', { name: title }), { confirmLabel: tr('v41.event.remove') })) { await deleteCollection(id); onBack(); } };
  return (
    <div className="v41-event-links">
      <button className="lx-link v41-event-link" onClick={() => void rename()}>{tr('v41.event.rename')}</button>
      <button className="lx-link v41-event-link" onClick={() => void remove()}>{tr('v41.event.remove')}</button>
    </div>
  );
}

function AlbumView({ album, onBack }: { album: MomentAlbum<PhotoView>; onBack: () => void }) {
  const locale = useStore(s => s.locale);
  const exportSelection = useStore(s => s.exportSelection);
  const openSort = useLx(s => s.openSort);
  const tr = useTr();
  const title = albumTitle(album, locale, tr);
  const kept = album.photos.filter(p => p.status === 'selected');
  // Titlul și rândul de album scrise de AI-ul online (cu acord), din cele mai bune 4 poze.
  const aiIds = [...(kept.length ? kept : album.photos)].sort(byShow).slice(0, 4).map(p => p.id);
  const [ai, setAi] = useState<{ title?: string; line?: string } | null>(() => (album.album ? null : cachedWrite('describe', aiIds) as { title?: string; line?: string } | null));
  useEffect(() => {
    // Numele pus de om rămâne al lui.
    if (ai || album.album || !cloudEnabled()) return;
    let alive = true;
    const names = [...new Set(album.photos.flatMap(p => p.personNames))].slice(0, 3);
    const ctx = `${title}. ${album.photos.length} photos.${names.length ? ` People (named by the user): ${names.join(', ')}.` : ''}`;
    void cloudWrite('describe', aiIds, ctx).then(r => { if (alive && r) setAi(r as { title?: string; line?: string }); });
    return () => { alive = false; };
  }, [album.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const waiting = album.photos.filter(p => p.status === 'review' || p.status === 'pending' || p.status === 'candidate');
  return (
    <div className="lx-album-view">
      <div className="lx-album-hero">
        <Thumb id={album.cover.id} lqip={album.cover.lqip} edits={album.cover.edits} full className="lx-album-hero-img" />
        <span className="lx-album-shade" />
        <button className="lx-icon-btn lx-album-back" onClick={onBack} aria-label={tr('lx.back')}>‹</button>
        <div className="lx-album-hero-text">
          <h2>{typeof ai?.title === 'string' && ai.title ? ai.title : title}</h2>
          {typeof ai?.line === 'string' && ai.line && <p className="lx-album-ai">{ai.line}</p>}
          <span>{ai?.title ? `${title} · ` : ''}{tr('lx.moments.meta', { count: album.photos.length, kept: kept.length })}</span>
        </div>
      </div>
      <div className="lx-decide-actions lx-album-actions">
        {waiting.length > 0 && <button className="lx-btn primary" onClick={() => openSort(waiting.map(p => p.id), title)}>{tr('lx.today.check')} · {waiting.length}</button>}
        {kept.length > 0 && <button className="lx-btn ghost" onClick={() => void exportSelection('apps', kept.map(p => p.id))}>{tr('lx.day.share', { count: kept.length })}</button>}
        {kept.length > 0 && canMakePhoneAlbums() && <button className="lx-btn ghost" onClick={() => void copyToPhoneAlbum(title, kept)}>{tr('lx.phone.toAlbum')}</button>}
        <StoryButton className="lx-btn ghost" ids={(kept.length >= 3 ? kept : album.photos).map(p => p.id)} title={title} subtitle={tr('lx.moments.meta', { count: album.photos.length, kept: kept.length })} />
        <CollageButton className="lx-btn ghost" photos={kept.length >= 3 ? kept : album.photos} title={title} subtitle={tr('lx.moments.meta', { count: album.photos.length, kept: kept.length })} />
      </div>
      {(album.album || album.kind) && <AlbumKeep album={album} title={title} onBack={onBack} />}
      {album.photos.length >= 40 && <BestOf album={album} title={title} />}
      <div className="lx-wall">
        {album.photos.map((p, i) => (
          <button key={p.id} className={`lx-tile in ${p.status}`} style={{ animationDelay: `${i * 30}ms` }} onClick={() => useLx.getState().openViewer(album.photos.map(x => x.id), i)}>
            <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
            {p.status === 'selected' && <span className="lx-tile-star" aria-hidden="true">★</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
