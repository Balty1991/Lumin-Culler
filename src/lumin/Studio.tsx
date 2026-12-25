import { byShow } from './beauty';
import { seenSharpness } from '../core/qualityJudge';
import './v38-creatii.css';
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { maybeAskForReview } from '../state/reviewPrompt';
import { useStore, type PhotoView } from '../state/store';
import { intlTag } from '../i18n';
import { bestForReel, reelPicks, weekPicks } from './reelPicks';
import { CardCreator, todaysCard } from './CardCreator';
import { cardBlob, cardPicks, cardTexts, loadCardFonts, renderCard, type DueCard } from './cards';
import { loadImage, shareCollage } from './collage';
import { collageBlob, renderCollage, type CollageOptions } from './collageStudio';
import { useLxActions, useTr } from './context';
import { MiniCanvas, Shot, useNear } from './creationShots';
import { readFaces, rememberFaces } from './faceCover';
import { useLx } from './lxStore';
import { PaneActive, useLxPhotos } from './useLxPhotos';
import { Icon } from './icons';
import { FaceThumb } from './FaceThumb';
import { usePeopleFaces } from './faces';
import { burstFilmAvailable } from './burstFilm';
import { GrowthSheet } from './GrowthButton';
import { withoutHidden } from './hiddenPeople';
import { LookalikeSheet } from './Lookalike';
import { FirstsSheet, YearMinuteSheet } from './Moments';
import { Connections } from './Connections';
import { EmotionYear } from './EmotionYear';
import { DuelOpen, ProfileOpen } from './Insights';
import { duelPairs } from './insights';
import { CapsuleCreator } from './Capsule';
import { FamilyPickSheet } from './FamilyPick';
import { FilmCreator } from './FilmCreator';
import { photoTime } from './days';
import { coverable } from './coverable';
import { NeedScreen, toolTitle } from './NeedScreen';
import { Recaps } from './Recaps';
import { CollageCreator } from './CollageCreator';
import { appCaption } from './shareCards';
import { loadEditable } from './sharp';
import { learnFromShare } from './signals';
import { familyMonth, needOf } from './studioNeeds';
import './v39-album.css';
import { db, type AlbumRecord } from '../core/db';
import { drawAlbumPage, loadPageFonts, loadPagePhoto, PAGE_H, PAGE_W } from './albumPage';
import { albumView, albumWeek, defaultMonth, monthId, viewIds, type ViewPage } from './monthAlbum';
import { monthTitle } from './monthAlbumStore';
import { spanTitle } from './monthAlbumText';
import { openKid } from './KidRow';

/**
 * lumin/Studio.tsx
 * „Creații”: sus, o creație gata făcută din pozele omului, de trimis dintr-o atingere; dedesubt,
 * restul uneltelor pe rânduri, după ce vrei să faci cu ele (Trimite familiei, De postat, De păstrat,
 * Joc), fiecare cu previzualizarea rezultatului. Nimic de aici nu schimbă galeria. Pe Azi, sub
 * „Mai multe”, rămâne doar o bandă cu dalele; „Vezi tot” duce aici.
 * „AI-ul tău” nu mai stă aici: are pagina lui (AiPage.tsx).
 */
type ToolId = 'month' | 'kid' | 'card' | 'week' | 'collage' | 'family' | 'recaps' | 'yearMin' | 'growth' | 'reel' | 'film' | 'look' | 'firsts' | 'links' | 'together' | 'capsule' | 'joy' | 'profile' | 'cover' | 'duel';
type Cat = 'send' | 'post' | 'keep' | 'play';
interface Tool { id: ToolId; cat: Cat; glyph: ReactNode; person?: boolean; films?: boolean }

// Ordinea de pe ecran: în fiecare rând, întâi ce e gata făcut, apoi ce cere alegeri.
const TOOLS: Tool[] = [
  { id: 'card', cat: 'send', glyph: <Icon name="pen" size={26} /> },
  { id: 'week', cat: 'send', glyph: <Icon name="collage" size={26} /> },
  { id: 'family', cat: 'send', glyph: <Icon name="heart" size={26} /> },
  { id: 'growth', cat: 'send', glyph: <Icon name="sprout" size={26} />, person: true, films: true },
  { id: 'collage', cat: 'post', glyph: <Icon name="collage" size={26} /> },
  { id: 'reel', cat: 'post', glyph: <Icon name="sparkle" size={26} />, films: true },
  { id: 'cover', cat: 'post', glyph: <Icon name="book" size={26} /> },
  { id: 'yearMin', cat: 'post', glyph: <Icon name="clock" size={26} />, films: true },
  { id: 'film', cat: 'post', glyph: <Icon name="film" size={26} />, films: true },
  { id: 'profile', cat: 'post', glyph: <Icon name="user" size={26} /> },
  { id: 'month', cat: 'keep', glyph: <Icon name="book" size={26} /> },
  { id: 'kid', cat: 'keep', glyph: <Icon name="sprout" size={26} />, person: true },
  { id: 'recaps', cat: 'keep', glyph: <Icon name="square" size={26} /> },
  { id: 'capsule', cat: 'keep', glyph: <Icon name="lock" size={26} /> },
  { id: 'firsts', cat: 'keep', glyph: <Icon name="flag" size={26} />, person: true },
  { id: 'joy', cat: 'keep', glyph: <Icon name="smile" size={26} /> },
  { id: 'links', cat: 'keep', glyph: <Icon name="similar" size={26} /> },
  { id: 'look', cat: 'play', glyph: <Icon name="faces" size={26} />, person: true },
  { id: 'duel', cat: 'play', glyph: <Icon name="duel" size={26} /> },
  { id: 'together', cat: 'play', glyph: <Icon name="heart" size={26} /> }
];
const CATS: Cat[] = ['send', 'post', 'keep', 'play'];
/** Uneltele despre oameni își arată previzualizarea cu oameni, nu cu peisaje. */
const FACES = new Set<ToolId>(['month', 'kid', 'family', 'growth', 'firsts', 'links', 'look', 'together', 'profile', 'cover', 'capsule', 'joy']);
/** Destul de clară pentru o previzualizare mare. */
const clear = (p: PhotoView) => seenSharpness(p) >= 70;
const own = (id: ToolId) => id === 'card' || id === 'week';
const toolText = (id: ToolId, part: 't' | 'd' | 'info') => (id === 'month' ? `v39.album.tool.${part}` : id === 'kid' ? `v39.kid.tool.${part}` : own(id) ? `v38.cre.${part}.${id}` : `lx.studio.${part}.${id}`);
const capital = (s: string) => s.replace(/^./, c => c.toUpperCase());
const monthName = (locale: string, year = false) => capital(new Intl.DateTimeFormat(intlTag(locale as never), { month: 'long', ...(year ? { year: 'numeric' } : {}) }).format(new Date()));

function useTools(): Tool[] {
  const films = burstFilmAvailable();
  return TOOLS.filter(t => !t.films || films);
}

/** Albumul lunii are ecranul lui, peste toate filele; restul uneltelor se deschid pe loc. */
async function openMonthTool(photos: readonly PhotoView[]): Promise<void> {
  const albums = await db.albums.where('kind').equals('month').toArray().catch(() => []);
  useLx.getState().openMonthAlbum(defaultMonth(withoutHidden(photos), albums, Date.now()));
}

/** Ce se deschide pentru o dală (cu alegerea omului înainte, unde trebuie). */
function ToolSheet({ tool, onClose }: { tool: Tool; onClose: () => void }) {
  const tr = useTr();
  const photos = useLxPhotos();
  const [person, setPerson] = useState<string | null>(null);
  // Socotit o dată, la deschidere: citirea galeriei nu are voie să schimbe ecranul sub deget.
  const [need] = useState(() => needOf(tool.id, photos));
  const [ids] = useState(() => (tool.id === 'week' ? weekPicks(photos) : tool.id === 'family' ? familyMonth(photos) : []));
  if (need) return <NeedScreen need={need} title={tr(toolTitle(tool.id))} onClose={onClose} />;
  if (tool.person && !person) return <PersonPick toolId={tool.id} onPick={name => { if (tool.id === 'kid') { onClose(); void openKid(name); } else setPerson(name); }} onClose={onClose} />;
  switch (tool.id) {
    // Are ecranul lui, deschis din LuminApp (openTool).
    case 'month': case 'kid': return null;
    case 'collage': return <CollageCreator onClose={onClose} />;
    case 'card': return <CardCreator onClose={onClose} />;
    case 'week': return <CollageCreator onClose={onClose} initialIds={ids} initialTitle={tr('lx.studio.week.collageTitle')} sendAllLabel />;
    // „Luna pentru bunici”: cele mai bune 20 de poze cu oameni din ultima lună, colaj + pozele.
    case 'family': return <CollageCreator onClose={onClose} initialIds={ids} initialTitle={tr('lx.grandMonth.title', { month: monthName(useStore.getState().locale) })} sendAllLabel />;
    case 'recaps': return <RecapsSheet onClose={onClose} />;
    case 'yearMin': return <YearMinuteSheet onClose={onClose} />;
    case 'growth': return <GrowthSheet name={person!} list={photos.filter(p => p.capturedAt !== undefined && !p.aside && (p.personNames ?? []).includes(person!))} onClose={onClose} />;
    case 'reel': {
      // Reels / TikTok: cele mai bune poze ale săptămânii, gata în format vertical, cu muzică.
      const best = reelPicks(photos);
      return <FilmCreator startId={best[0]} initialIds={best} initialTransition="fade" preset="reel" onClose={onClose} />;
    }
    case 'film': {
      const recent = [...photos].filter(p => p.status === 'selected' && !p.aside).sort((a, b) => photoTime(b) - photoTime(a));
      const start = recent[0] ?? photos[0];
      return start ? <FilmCreator startId={start.id} initialIds={[]} initialTransition="fade" onClose={onClose} /> : null;
    }
    case 'look': return <LookalikeSheet name={person!} onClose={onClose} />;
    case 'firsts': return <FirstsSheet name={person!} onClose={onClose} />;
    case 'links': return <Connections onClose={onClose} />;
    case 'together': return <FamilyPickSheet onClose={onClose} />;
    case 'capsule': {
      const d0 = new Date(); d0.setHours(0, 0, 0, 0);
      return <CapsuleCreator initialIds={photos.filter(p => photoTime(p) >= d0.getTime() && p.status === 'selected' && coverable(p)).map(p => p.id)} onClose={onClose} />;
    }
    case 'joy': return <EmotionYear onClose={onClose} />;
    case 'profile': return <ProfileOpen mode="profile" onClose={onClose} />;
    case 'cover': return <ProfileOpen mode="cover" onClose={onClose} />;
    case 'duel': return <DuelOpen onClose={onClose} />;
  }
}

/** Alegi omul: fețele recunoscute, cei mai des fotografiați întâi. */
function PersonPick({ toolId, onPick, onClose }: { toolId: ToolId; onPick: (name: string) => void; onClose: () => void }) {
  const tr = useTr();
  const persons = useStore(s => s.persons);
  const faceVersion = useLx(s => s.faceVersion);
  const { people, loading } = usePeopleFaces(persons, faceVersion);
  const sorted = useMemo(() => [...people].sort((a, b) => b.photoIds.length - a.photoIds.length), [people]);
  // Fără oameni numiți: duce direct acolo unde îi numești, nu doar spune unde e.
  if (!persons.length) return <NeedScreen need={{ what: 'names', have: 0, need: 1, ids: [], pending: 0, go: 'people' }} title={tr(toolTitle(toolId))} onClose={onClose} />;
  return createPortal(
    <div className="lx lx-enhance lx-fm rc" role="dialog" aria-modal="true" aria-label={tr(toolText(toolId, 't'))}>
      <header className="lx-viewer-top">
        <button className="lx-icon-btn" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
        <span className="lx-viewer-date">{tr(toolText(toolId, 't'))}</span>
        <span />
      </header>
      <div className="lx-fm-body">
        <p className="lx-hint center">{sorted.length ? tr(toolId === 'kid' ? 'v39.kid.pick' : 'lx.studio.pickPerson') : loading ? '' : tr('lx.studio.noPeople')}</p>
        {!sorted.length && !loading && (
          <button className="lx-btn primary small lx-studio-goPeople" onClick={() => { onClose(); useLx.getState().setTab('days'); useLx.getState().setGalleryView('people'); }}>
            {tr('lx.studio.openPeople')}
          </button>
        )}
        <div className="lx-studio-people">
          {sorted.map(p => (
            <button key={p.name} onClick={() => onPick(p.name)}>
              <FaceThumb photoId={p.photoId} box={p.box} size={76} className="lx-face-img" />
              <b>{p.name}</b>
              <small>{tr('lx.brain.photos', { count: p.photoIds.length })}</small>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}

const MINI: Omit<CollageOptions, 'model'> = { format: 'portrait', bg: 'light', gap: 0.2, radius: 0.35, title: '', subtitle: '' };

/**
 * Previzualizarea fiecărei unelte, desenată din pozele omului (cerut de Alin: „nu poze ca iconiță,
 * la fiecare ceva semnificativ”): colajele și felicitarea ies chiar din motorul lor, restul arată
 * forma rezultatului. Fără cifre inventate: „Cu cine semeni” arată un semn de întrebare, nu 87%.
 */
function ToolPreview({ id, shots, card }: { id: ToolId; shots: PhotoView[]; card: DueCard }) {
  const tr = useTr();
  const locale = useStore(st => st.locale);
  const sh = (i: number, cls = '') => <Shot key={i} photo={shots[i % shots.length]} className={cls} />;
  const mini = (n: number, o: Partial<CollageOptions> & Pick<CollageOptions, 'model'>) =>
    <MiniCanvas photos={shots.slice(0, n)} w={400} h={520} draw={(ctx, W, H, imgs) => renderCollage(ctx, W, H, imgs, { ...MINI, ...o }, /* branded: la 200 px semnătura ar fi o pată */ false)} />;
  switch (id) {
    case 'month': return <span className="v38-pv v39-pv"><span className="v39-pv-page back">{sh(1)}{sh(2)}</span><span className="v39-pv-page front">{sh(0)}<b>{monthTitle(monthId(photoTime(shots[0])), locale, false)}</b></span></span>;
    case 'kid': return <span className="v38-pv v39-pv kid"><span className="v39-pv-page back">{sh(1)}</span><span className="v39-pv-page front">{sh(0)}<b>1, 2, 3…</b></span></span>;
    case 'card': return <MiniCanvas photos={shots.slice(0, 1)} w={400} h={520} draw={async (ctx, W, H, [img]) => {
      const t = cardTexts(tr, card);
      await loadCardFonts(t.title);
      renderCard(ctx, W, H, img, { style: 'cherry', occasion: card.occasion, title: t.title, message: '' }, true);
    }} />;
    case 'week': return mini(5, { model: 'bento' });
    case 'collage': return mini(4, { model: 'grid', bg: 'dark' });
    case 'family': return mini(3, { model: 'polaroid' });
    case 'film': return mini(3, { model: 'film', bg: 'dark' });
    case 'recaps': return mini(3, { model: 'stack' });
    case 'reel': return <span className="v38-pv reel">{sh(0)}<span className="bars"><i /><i /><i /><i /></span><i className="play" /></span>;
    case 'yearMin': return <span className="v38-pv months">{Array.from({ length: 12 }, (_, i) => sh(i))}</span>;
    case 'growth': return <span className="v38-pv growth">{sh(0)}{sh(1)}{sh(2)}</span>;
    case 'cover': return <span className="v38-pv">{sh(0)}<b className="mast">{monthName(locale)}</b></span>;
    case 'profile': return <span className="v38-pv profile">{sh(0)}<span className="stats"><i /><i /><i /></span></span>;
    case 'capsule': return <span className="v38-pv capsule">{sh(0)}<span className="seal"><Icon name="lock" size={26} /></span></span>;
    case 'firsts': return <span className="v38-pv">{sh(0)}<b className="first">1</b></span>;
    case 'joy': return <span className="v38-pv joy">{Array.from({ length: 12 }, (_, i) => ([1, 5, 6, 11].includes(i) ? <i key={i} /> : sh(i)))}</span>;
    case 'links': return <span className="v38-pv links"><svg viewBox="0 0 208 270"><path d="M66 74L155 131M66 74L119 53" /></svg>{sh(0, 'a')}{sh(1, 'b')}{sh(2, 'c')}</span>;
    case 'look': return <span className="v38-pv half">{sh(0)}{sh(1)}<b className="mid">?</b></span>;
    case 'duel': return <span className="v38-pv half">{sh(0)}{sh(1)}<b className="mid">vs</b></span>;
    case 'together': return <span className="v38-pv half tilt">{sh(0)}{sh(1)}<b className="mid"><Icon name="heart" size={20} /></b></span>;
  }
}

/** O unealtă pe rândul ei: rezultatul mare, numele peste umbră, „i” pentru explicația pe larg. */
function ToolCard({ tool, onOpen, shots, card }: { tool: Tool; onOpen: () => void; shots: PhotoView[]; card: DueCard }) {
  const tr = useTr();
  const [info, setInfo] = useState(false);
  const name = tr(toolText(tool.id, 't'));
  return (
    <div className="v38-tool">
      <button className="v38-tool-open" onClick={onOpen}>
        <span className="v38-tool-pv" aria-hidden="true">{shots.length ? <ToolPreview id={tool.id} shots={shots} card={card} /> : <span className="v38-pv bare">{tool.glyph}</span>}</span>
        <span className="v38-tool-text"><b>{name}</b><small>{tr(toolText(tool.id, 'd'))}</small></span>
      </button>
      {/* „Ce face?”, spus pe larg, înainte să intri (cerut: „info la fiecare, să știi ce face”). */}
      <button className="v38-tool-info" onClick={() => setInfo(true)} aria-label={tr('lx.studio.info.about', { name })}>i</button>
      {info && <InfoSheet tool={tool} onOpen={onOpen} onClose={() => setInfo(false)} />}
    </div>
  );
}

function InfoSheet({ tool, onOpen, onClose }: { tool: Tool; onOpen: () => void; onClose: () => void }) {
  const tr = useTr();
  return createPortal(
    // `lx` pe fereastră: în afara lui, „Începe” nu-și găsea culorile și apărea ca un dreptunghi gol.
    <div className="lx lx-sheet-wrap rc" onClick={onClose}>
      <div className="lx-sheet lx-studio-infosheet" role="dialog" aria-modal="true" aria-label={tr(toolText(tool.id, 't'))} onClick={e => e.stopPropagation()}>
        <span className="lx-studio-glyph" aria-hidden="true">{tool.glyph}</span>
        <h2>{tr(toolText(tool.id, 't'))}</h2>
        <p>{tr(toolText(tool.id, 'info'))}</p>
        <div className="lx-decide-actions">
          <button className="lx-btn primary" onClick={() => { onClose(); onOpen(); }}>{tr('lx.studio.info.open')}</button>
          <button className="lx-btn ghost" onClick={onClose}>{tr('lx.close')}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Pe Azi: banda Studio (dale care se derulează) și „Vezi tot”. */
export function StudioStrip() {
  const tr = useTr();
  const tools = useTools();
  const photos = useLxPhotos();
  const [open, show] = useState<Tool | null>(null);
  const setOpen = (t: Tool | null) => (t?.id === 'month' ? void openMonthTool(photos) : show(t));
  return (
    <section className="lx-section lx-studio-strip">
      <div className="lx-section-head">
        <h2>{tr('lx.studio.title')}</h2>
        <button className="lx-link" onClick={() => useLx.getState().setTab('brain')}>{tr('lx.studio.all')} ›</button>
      </div>
      <div className="lx-studio-row">
        {tools.map(t => (
          <div key={t.id} className="lx-studio-tile-wrap compact">
            <button className={`lx-studio-tile c-${t.cat} compact`} onClick={() => setOpen(t)}>
              <span className="lx-studio-glyph" aria-hidden="true">{t.glyph}</span>
              <b>{tr(toolText(t.id, 't'))}</b>
            </button>
          </div>
        ))}
      </div>
      {open && <ToolSheet tool={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** Creația gata făcută: felicitarea zilei, altfel săptămâna, altfel luna. */
type Ready = { kind: 'card'; card: DueCard; ids: string[] } | { kind: 'week' | 'month'; ids: string[] };
export function readyCreation(photos: readonly PhotoView[], card: DueCard | null, now = Date.now()): Ready | null {
  if (card) {
    const ids = cardPicks(photos, card, now, 1);
    if (ids.length) return { kind: 'card', card, ids };
  }
  const week = weekPicks(photos, 6, now);
  if (week.length) return { kind: 'week', ids: week };
  const month = bestForReel(withoutHidden(photos).filter(p => p.status === 'selected' && !p.aside && photoTime(p) >= now - 31 * 86_400_000), 6);
  return month.length >= 3 ? { kind: 'month', ids: month } : null;
}

/** Sus pe Creații: rezultatul întreg, la vedere, și un singur buton mare care îl trimite. */
function ReadyHero({ ready, onOpen, onReel }: { ready: Ready; onOpen: () => void; onReel?: () => void }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const photos = useLxPhotos();
  const active = useContext(PaneActive);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  const [busy, setBusy] = useState(false);
  const isCard = ready.kind === 'card';
  const spec = isCard ? { style: 'paper' as const, occasion: ready.card.occasion, ...cardTexts(tr, ready.card) } : null;
  const opts: CollageOptions = { model: 'bento', format: 'portrait', bg: 'light', gap: 0.3, radius: 0.4, title: ready.kind === 'week' ? tr('lx.studio.week.collageTitle') : monthName(locale, true), subtitle: '' };
  const paint = useRef<(ctx: CanvasRenderingContext2D, W: number, H: number, imgs: HTMLImageElement[]) => void>(() => undefined);
  paint.current = (ctx, W, H, imgs) => (spec ? renderCard(ctx, W, H, imgs[0], spec) : renderCollage(ctx, W, H, imgs, opts));
  const key = ready.ids.map(id => `${id}:${photos.find(p => p.id === id)?.faceCount ?? 0}`).join();
  useEffect(() => {
    if (!active) return;
    let alive = true;
    void (async () => {
      // Copii de ecran, nu originalele: șase poze de 12 MP doar pentru o previzualizare umpleau memoria.
      const imgs: HTMLImageElement[] = [];
      for (const id of key.split(',').map(k => k.slice(0, k.lastIndexOf(':')))) {
        const [r, faces] = await Promise.all([loadEditable(id, 768).catch(() => null), readFaces(id)]);
        if (!alive) return;
        if (r) imgs.push(rememberFaces(r.img, faces));
      }
      await loadCardFonts('Aăâîșț');
      const c = canvas.current, ctx = c?.getContext('2d');
      if (!alive || !c || !ctx || !imgs.length) return;
      paint.current(ctx, c.width, c.height, imgs);
      setDrawn(true);
    })();
    return () => { alive = false; };
  }, [key, active, locale, ready.kind]);

  const send = async () => {
    setBusy(true);
    try {
      const imgs = (await Promise.all(ready.ids.map(loadImage))).filter((x): x is HTMLImageElement => !!x);
      const title = spec?.title ?? opts.title;
      const blob = !imgs.length ? null : spec ? await cardBlob(imgs[0], spec, 'portrait') : await collageBlob(imgs, opts);
      if (!blob) { useStore.getState().setNotice(tr('v38.cre.card.failed')); return; }
      await shareCollage(blob, `cherrypic-${spec ? 'felicitare' : 'colaj'}-${Date.now()}.jpg`, appCaption(title, tr('lx.share.cta')));
      void learnFromShare(photos.filter(p => ready.ids.includes(p.id)));
      maybeAskForReview(1);
    } catch { useStore.getState().setNotice(tr('v38.cre.card.failed')); } finally { setBusy(false); }
  };
  const back = photos.find(p => p.id === ready.ids[0]);
  const heading = isCard
    ? (ready.card.name ? tr('v38.cre.ready.card.birthdayName', { name: ready.card.name }) : tr(`v38.cre.ready.card.${ready.card.occasion}`))
    : tr(`v38.cre.ready.${ready.kind}`, { count: ready.ids.length });
  return (
    <section className="v38-ready" aria-label={heading}>
      {back?.lqip && <img className="v38-ready-back" src={back.lqip} alt="" aria-hidden="true" />}
      <button className={`v38-ready-art${drawn ? ' on' : ''}`} onClick={onOpen} aria-label={tr('v38.cre.ready.edit')}>
        <canvas ref={canvas} width={648} height={810} />
      </button>
      <h2>{heading}</h2>
      <p>{tr(isCard ? 'v38.cre.ready.card.sub' : 'v38.cre.ready.collage.sub')}</p>
      <button className="v38-cta" disabled={busy} onClick={() => void send()}>{tr(isCard ? 'v38.cre.card.send' : 'v38.cre.ready.send')}</button>
      <div className="v38-ready-links">
        <button className="v38-link" onClick={onOpen}>{tr('v38.cre.ready.edit')}</button>
        {onReel && <button className="v38-link" onClick={onReel}>{tr('lx.studio.week.reel')}</button>}
      </div>
    </section>
  );
}

/** Albumul lunii trecute, în primele 7 zile, până îl face omul PDF. */
function useReadyAlbum(photos: readonly PhotoView[]): { rec: AlbumRecord; view: ViewPage[] } | null {
  const rec = useLx(s => s.readyAlbum);
  return useMemo(() => {
    if (!rec || rec.unlocked || !albumWeek(Date.now())) return null;
    const view = albumView(rec, withoutHidden(photos));
    return view.length ? { rec, view } : null;
  }, [rec, photos]);
}

/** „Decembrie e gata”: coperta albumului, cu un singur buton care îl deschide. */
function AlbumHero({ rec, view }: { rec: AlbumRecord; view: ViewPage[] }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const month = monthTitle(rec.id, locale, false), cover = view[0].photos[0];
  const count = viewIds(view).length;
  const heading = rec.from ? spanTitle(rec.id, rec.from, locale) : tr('v39.album.ready', { month });
  const open = () => useLx.getState().openMonthAlbum(rec.id);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    let alive = true;
    void Promise.all([loadPagePhoto(cover.id, 1152, cover.edits), loadPageFonts(rec.title)]).then(([img]) => {
      const c = canvas.current, ctx = c?.getContext('2d');
      if (!alive || !c || !ctx || !img) return;
      ctx.setTransform(c.width / PAGE_W, 0, 0, c.height / PAGE_H, 0, 0);
      drawAlbumPage(ctx, [img], { kind: 'cover', title: rec.title.trim() || spanTitle(rec.id, rec.from, locale), line: view[0].line, cover: rec.cover });
      setDrawn(true);
    });
    return () => { alive = false; };
  }, [cover.id, cover.edits, cover.faceCount, rec.title, rec.id, rec.from, rec.cover, view, locale]);
  return (
    <section className="v38-ready" aria-label={heading}>
      {cover.lqip && <img className="v38-ready-back" src={cover.lqip} alt="" aria-hidden="true" />}
      <button className={`v38-ready-art v39-hero-art${drawn ? ' on' : ''}`} onClick={open} aria-label={tr('v39.album.open')}><canvas ref={canvas} width={720} height={1018} /></button>
      <h2>{heading}</h2>
      <p>{tr('v39.album.hero.sub', { count, pages: view.length })}</p>
      <button className="v38-cta" onClick={open}>{tr('v39.album.open')}</button>
    </section>
  );
}

/** Nimic păstrat încă: în loc de o creație goală, pozele care așteaptă o hotărâre. */
function FirstStep({ photos }: { photos: PhotoView[] }) {
  const tr = useTr();
  const { pick } = useLxActions();
  const waiting = photos.filter(p => !p.aside && p.status !== 'rejected' && p.status !== 'selected').sort((a, b) => photoTime(b) - photoTime(a)).slice(0, 40);
  return (
    <section className="v38-first">
      {waiting.length > 0 && <div className="v38-need-shots n3" aria-hidden="true">{waiting.slice(0, 3).map(p => <Shot key={p.id} photo={p} />)}</div>}
      <h2>{tr('v38.cre.first.title')}</h2>
      <p>{tr(waiting.length ? 'v38.cre.first.sort' : 'v38.cre.first.add')}</p>
      <button className="v38-cta" onClick={() => (waiting.length ? useLx.getState().openSort(waiting.map(p => p.id), tr('lx.studio.title')) : pick())}>
        {waiting.length ? tr(waiting.length === 1 ? 'v38.cre.need.go.sort.one' : 'v38.cre.need.go.sort', { count: waiting.length }) : tr('v38.cre.need.go.add')}
      </button>
    </section>
  );
}

/** Un rând de creații. Previzualizările se desenează abia când rândul se apropie de ecran. */
function ToolRow({ cat, tools, shotsFor, card, onOpen }: { cat: Cat; tools: Tool[]; shotsFor: (id: ToolId) => PhotoView[]; card: DueCard; onOpen: (t: Tool) => void }) {
  const tr = useTr();
  const ref = useRef<HTMLElement>(null);
  const near = useNear(ref);
  return (
    <section className="v38-cre-cat" ref={ref}>
      <h2>{tr(`v38.cre.cat.${cat}`)}</h2>
      <div className="v38-row v38-tools">
        {tools.map(t => <ToolCard key={t.id} tool={t} shots={near ? shotsFor(t.id) : []} card={card} onOpen={() => onOpen(t)} />)}
      </div>
    </section>
  );
}

/** Fila Creații: creația gata făcută, apoi rândurile pe intenții. */
export function StudioTab() {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const tools = useTools();
  const [open, show] = useState<Tool | null>(null);
  const photos = useLxPhotos();
  const setOpen = (t: Tool | null) => (t?.id === 'month' ? void openMonthTool(photos) : show(t));
  const album = useReadyAlbum(photos);
  // Pozele din care se desenează previzualizările: păstratele întâi, oamenii înaintea obiectelor;
  // cu puține păstrate se completează cu cele de văzut (altfel toate arătau aceeași poză).
  const covers = useMemo(() => {
    const seen = new Set<string>();
    return withoutHidden(photos)
      // Nici felicitarea primită, nici poza mișcată nu stau drept copertă a unei creații.
      .filter(p => (p.status === 'selected' || p.status === 'review') && coverable(p))
      .sort((a, b) => Number(clear(b)) - Number(clear(a)) || Number(b.status === 'selected') - Number(a.status === 'selected') || Number((b.faceCount ?? 0) > 0) - Number((a.faceCount ?? 0) > 0) || byShow(a, b))
      .filter(p => !p.groupId || (!seen.has(p.groupId) && !!seen.add(p.groupId)))
      .slice(0, 40);
  }, [photos]);
  const week = useMemo(() => weekPicks(photos), [photos]);
  const card = useMemo(() => todaysCard(locale), [locale]);
  // Felicitarea vine sus doar cât e vremea ei; în rest, colajul săptămânii.
  const due = card.days > 0 || card.occasion !== 'birthday' || !!card.name;
  const ready = useMemo(() => readyCreation(photos, due ? card : null), [photos, card, due]);
  const people = useMemo(() => covers.filter(p => (p.faceCount ?? 0) > 0), [covers]);
  const albumMonth = useMemo(() => defaultMonth(withoutHidden(photos), [], Date.now()), [photos]);
  const pair = useMemo(() => duelPairs(photos.filter(p => !p.aside), 1)[0], [photos]);
  const cardPhoto = useMemo(() => cardPicks(photos, card, Date.now(), 1)[0], [photos, card]);
  // Fiecare unealtă primește alte poze (deplasare pe index), ca rândurile să nu repete aceeași poză.
  const shotsFor = (id: ToolId): PhotoView[] => {
    const named = id === 'week' ? week : id === 'card' && cardPhoto ? [cardPhoto] : [];
    const mine = named.map(x => photos.find(p => p.id === x)).filter((p): p is PhotoView => !!p);
    if (mine.length) return mine;
    if (id === 'duel' && pair) return pair;
    if (!covers.length) return [];
    // Luna la care se deschide albumul, cu pozele ei: pe 3 ianuarie, e tot Decembrie. Fără poze în ea, numele
    // de pe copertă e al lunii pozelor arătate („Noiembrie” stătea peste pozele de Crăciun).
    if (id === 'month') {
      const inIt = covers.filter(p => monthId(photoTime(p)) === albumMonth);
      if (inIt.length >= 3) return inIt;
    }
    const from = people.length >= 3 && FACES.has(id) ? people : covers;
    const k = tools.findIndex(t => t.id === id) * 2;
    return Array.from({ length: Math.min(12, Math.max(from.length, 4)) }, (_, i) => from[(k + i) % from.length]);
  };
  const openId = (id: ToolId) => setOpen(TOOLS.find(t => t.id === id)!);
  const [month, setMonth] = useState<string[] | null>(null);
  const shown = tools.filter(t => t.id !== 'week' || week.length > 0);
  return (
    <div className="lx-screen lx-studio-page v38-cre">
      <header className="lx-head"><h1 className="lx-title">{tr('lx.studio.title')}</h1></header>
      {album ? <AlbumHero rec={album.rec} view={album.view} /> : ready ? <ReadyHero ready={ready} onOpen={() => (ready.kind === 'month' ? setMonth(ready.ids) : openId(ready.kind))} onReel={!('card' in ready) && burstFilmAvailable() ? () => openId('reel') : undefined} />
        : <FirstStep photos={photos} />}
      {CATS.map(c => <ToolRow key={c} cat={c} tools={shown.filter(t => t.cat === c)} shotsFor={shotsFor} card={card} onOpen={setOpen} />)}
      <p className="v38-cre-note">{tr('v38.cre.note')}</p>
      {open && <ToolSheet tool={open} onClose={() => setOpen(null)} />}
      {month && <CollageCreator onClose={() => setMonth(null)} initialIds={month} sendAllLabel />}
    </div>
  );
}

/** Rezumatele (săptămâna, cele mai frumoase din lună, anul), mutate de pe Azi în Studio. */
function RecapsSheet({ onClose }: { onClose: () => void }) {
  const tr = useTr();
  return createPortal(
    <div className="lx lx-enhance lx-fm rc" role="dialog" aria-modal="true" aria-label={tr('lx.studio.t.recaps')}>
      <header className="lx-viewer-top">
        <button className="lx-icon-btn" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
        <span className="lx-viewer-date">{tr('lx.studio.t.recaps')}</span>
        <span />
      </header>
      <div className="lx-fm-body lx-recaps-sheet"><Recaps empty={<p className="lx-hint center">{tr('lx.recaps.empty')}</p>} /></div>
    </div>,
    document.body
  );
}
