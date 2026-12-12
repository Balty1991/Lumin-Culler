import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { reelPicks } from './reelPicks';
import { createPortal } from 'react-dom';
import { useStore } from '../state/store';
import { useTr } from './context';
import { useLx } from './lxStore';
import { useLxPhotos } from './useLxPhotos';
import { Icon } from './icons';
import { FaceThumb } from './FaceThumb';
import { usePeopleFaces } from './faces';
import { burstFilmAvailable } from './burstFilm';
import { GrowthSheet } from './GrowthButton';
import { LookalikeSheet } from './Lookalike';
import { FirstsSheet, YearMinuteSheet } from './Moments';
import { Connections } from './Connections';
import { EmotionYear } from './EmotionYear';
import { DuelOpen, ProfileOpen } from './Insights';
import { CapsuleCreator } from './Capsule';
import { FamilyPickSheet } from './FamilyPick';
import { FilmCreator } from './FilmCreator';
import { photoTime } from './days';
import { Recaps } from './Recaps';
import { CollageCreator } from './CollageCreator';
import { PageIntro } from './PageHead';
import { Thumb } from './Thumb';
import type { PhotoView } from '../state/store';

/**
 * lumin/Studio.tsx
 * „Creații” (fostul „Studio”, nume care nu spunea ce face): toate creațiile într-un
 * singur loc, pe categorii (Filme și colaje, Familie, Amintiri, Jocuri). Nimic de aici
 * nu schimbă galeria. Pe Azi, sub „Mai multe”, rămâne doar o bandă cu dalele; „Vezi tot”
 * duce la fila Creații (era o a doua copie a ecranului, deschisă peste Azi).
 * „AI-ul tău” nu mai stă aici: are pagina lui (AiPage.tsx).
 */
type ToolId = 'collage' | 'family' | 'recaps' | 'yearMin' | 'growth' | 'reel' | 'film' | 'look' | 'firsts' | 'links' | 'together' | 'capsule' | 'joy' | 'profile' | 'cover' | 'duel';
type Cat = 'films' | 'family' | 'memories' | 'games';
interface Tool { id: ToolId; cat: Cat; glyph: ReactNode; person?: boolean; films?: boolean }

// Ordinea de pe ecran: întâi ce se trimite des (Reel, colaj, luna pentru bunici), apoi
// familia, amintirile și jocul. Fiecare categorie e un rând de titlu pe fila Creații.
const TOOLS: Tool[] = [
  { id: 'reel', cat: 'films', glyph: <Icon name="sparkle" size={26} />, films: true },
  { id: 'collage', cat: 'films', glyph: <Icon name="collage" size={26} /> },
  { id: 'family', cat: 'films', glyph: <Icon name="heart" size={26} /> },
  { id: 'film', cat: 'films', glyph: <Icon name="film" size={26} />, films: true },
  { id: 'yearMin', cat: 'films', glyph: <Icon name="clock" size={26} />, films: true },
  { id: 'growth', cat: 'family', glyph: <Icon name="sprout" size={26} />, person: true, films: true },
  { id: 'look', cat: 'family', glyph: <Icon name="faces" size={26} />, person: true },
  { id: 'firsts', cat: 'family', glyph: <Icon name="flag" size={26} />, person: true },
  { id: 'links', cat: 'family', glyph: <Icon name="similar" size={26} /> },
  { id: 'together', cat: 'family', glyph: <Icon name="heart" size={26} /> },
  { id: 'recaps', cat: 'memories', glyph: <Icon name="square" size={24} /> },
  { id: 'joy', cat: 'memories', glyph: <Icon name="smile" size={26} /> },
  { id: 'capsule', cat: 'memories', glyph: <Icon name="lock" size={24} /> },
  { id: 'cover', cat: 'memories', glyph: <Icon name="book" size={26} /> },
  { id: 'profile', cat: 'memories', glyph: <Icon name="user" size={26} /> },
  { id: 'duel', cat: 'games', glyph: <Icon name="duel" size={26} /> }
];
const CATS: Cat[] = ['films', 'family', 'memories', 'games'];

function useTools(): Tool[] {
  const films = burstFilmAvailable();
  return TOOLS.filter(t => !t.films || films);
}

/** Fără poze păstrate: spune ce lipsește și închide (nu în timpul afișării). */
function NoReel({ onClose, msg = 'lx.reel.needKept' }: { onClose: () => void; msg?: string }) {
  const tr = useTr();
  useEffect(() => { useStore.getState().setNotice(tr(msg)); onClose(); }, [onClose, tr, msg]);
  return null;
}

/** Ce se deschide pentru o dală (cu alegerea omului înainte, unde trebuie). */
function ToolSheet({ tool, onClose }: { tool: Tool; onClose: () => void }) {
  const tr = useTr();
  const photos = useLxPhotos();
  const [person, setPerson] = useState<string | null>(null);
  if (tool.person && !person) return <PersonPick toolId={tool.id} onPick={setPerson} onClose={onClose} />;
  switch (tool.id) {
    case 'collage': return <CollageCreator onClose={onClose} />;
    case 'family': {
      // „Luna pentru bunici”: cele mai bune 20 de poze cu oameni din ultima lună, colaj + pozele.
      const month = Date.now() - 31 * 86_400_000;
      const ids = photos.filter(p => !p.aside && p.status === 'selected' && (p.faceCount ?? 0) > 0 && photoTime(p) >= month)
        .sort((a, b) => b.aiScore - a.aiScore).slice(0, 20).map(p => p.id);
      // Mesajul lui, nu cel de la Reel (raportat la test: „Luna pentru bunici” spunea „fac un Reel”).
      if (ids.length < 3) return <NoReel onClose={onClose} msg="lx.grandMonth.needKept" />;
      const name = new Intl.DateTimeFormat(useStore.getState().locale, { month: 'long' }).format(new Date());
      return <CollageCreator onClose={onClose} initialIds={ids} initialTitle={tr('lx.grandMonth.title', { month: name.replace(/^./, c => c.toUpperCase()) })} sendAllLabel />;
    }
    case 'recaps': return <RecapsSheet onClose={onClose} />;
    case 'yearMin': return <YearMinuteSheet onClose={onClose} />;
    case 'growth': return <GrowthSheet name={person!} list={photos.filter(p => p.capturedAt !== undefined && !p.aside && (p.personNames ?? []).includes(person!))} onClose={onClose} />;
    case 'reel': {
      // Reels / TikTok: cele mai bune poze ale săptămânii, gata în format vertical, cu muzică.
      const ids = reelPicks(photos);
      if (!ids.length) return <NoReel onClose={onClose} />;
      return <FilmCreator startId={ids[0]} initialIds={ids} initialTransition="fade" preset="reel" onClose={onClose} />;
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
      return <CapsuleCreator initialIds={photos.filter(p => photoTime(p) >= d0.getTime() && p.status === 'selected').map(p => p.id)} onClose={onClose} />;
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
  const { people } = usePeopleFaces(persons, faceVersion);
  const sorted = useMemo(() => [...people].sort((a, b) => b.photoIds.length - a.photoIds.length), [people]);
  return createPortal(
    <div className="lx lx-enhance lx-fm" role="dialog" aria-modal="true" aria-label={tr(`lx.studio.t.${toolId}`)}>
      <header className="lx-viewer-top">
        <button className="lx-icon-btn" onClick={onClose} aria-label={tr('lx.close')}>✕</button>
        <span className="lx-viewer-date">{tr(`lx.studio.t.${toolId}`)}</span>
        <span />
      </header>
      <div className="lx-fm-body">
        <p className="lx-hint center">{sorted.length ? tr('lx.studio.pickPerson') : tr('lx.studio.noPeople')}</p>
        {/* Fără oameni numiți: duce direct acolo unde îi numești, nu doar spune unde e. */}
        {!sorted.length && (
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

function Tile({ tool, onOpen, compact, cover }: { tool: Tool; onOpen: () => void; compact?: boolean; /** Redesign C: o poză reală din galerie ca fundal al dalei. */ cover?: PhotoView }) {
  const tr = useTr();
  const [info, setInfo] = useState(false);
  return (
    <>
      <div className={`lx-studio-tile-wrap${compact ? ' compact' : ''}`}>
        <button className={`lx-studio-tile c-${tool.cat}${compact ? ' compact' : ''}${cover ? ' rc-photo-tile' : ''}`} onClick={onOpen}>
          {cover && <span className="rc-tile-cover" aria-hidden="true"><Thumb id={cover.id} lqip={cover.lqip} edits={cover.edits} /></span>}
          {cover && <span className="rc-tile-shade" aria-hidden="true" />}
          <span className="lx-studio-glyph" aria-hidden="true">{tool.glyph}</span>
          <b>{tr(`lx.studio.t.${tool.id}`)}</b>
          {!compact && <small>{tr(`lx.studio.d.${tool.id}`)}</small>}
        </button>
        {/* „Ce face?”, spus pe larg, înainte să intri (cerut: „info la fiecare, să știi ce face”). */}
        {!compact && <button className="lx-studio-info" onClick={() => setInfo(true)} aria-label={tr('lx.studio.info.about', { name: tr(`lx.studio.t.${tool.id}`) })}>i</button>}
      </div>
      {info && createPortal(
        // `lx` pe fereastră: în afara lui, „Începe” nu-și găsea culorile și apărea ca un dreptunghi gol.
        <div className="lx lx-sheet-wrap" onClick={() => setInfo(false)}>
          <div className="lx-sheet lx-studio-infosheet" role="dialog" aria-modal="true" aria-label={tr(`lx.studio.t.${tool.id}`)} onClick={e => e.stopPropagation()}>
            <span className="lx-studio-glyph" aria-hidden="true">{tool.glyph}</span>
            <h2>{tr(`lx.studio.t.${tool.id}`)}</h2>
            <p>{tr(`lx.studio.info.${tool.id}`)}</p>
            <div className="lx-decide-actions">
              <button className="lx-btn primary" onClick={() => { setInfo(false); onOpen(); }}>{tr('lx.studio.info.open')}</button>
              <button className="lx-btn ghost" onClick={() => setInfo(false)}>{tr('lx.close')}</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

/** Pe Azi: banda Studio (dale care se derulează) și „Vezi tot”. */
export function StudioStrip() {
  const tr = useTr();
  const tools = useTools();
  const [open, setOpen] = useState<Tool | null>(null);
  return (
    <section className="lx-section lx-studio-strip">
      <div className="lx-section-head">
        <h2>{tr('lx.studio.title')}</h2>
        <button className="lx-link" onClick={() => useLx.getState().setTab('brain')}>{tr('lx.studio.all')} ›</button>
      </div>
      <div className="lx-studio-row">
        {tools.map(t => <Tile key={t.id} tool={t} compact onOpen={() => setOpen(t)} />)}
      </div>
      {open && <ToolSheet tool={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** Fila Creații: titlul, la ce folosește, apoi dalele pe categorii. */
export function StudioTab() {
  const tr = useTr();
  const tools = useTools();
  const [open, setOpen] = useState<Tool | null>(null);
  const photos = useLxPhotos();
  // Redesign C: fiecare dală are ca fundal o poză păstrată (cele mai bune întâi, oamenii
  // înaintea obiectelor), câte una diferită pe unealtă cât ajung; fără păstrate, dala
  // rămâne cum era.
  const covers = useMemo(() => photos
    .filter(p => p.status === 'selected' && !p.aside)
    .sort((a, b) => Number((b.faceCount ?? 0) > 0) - Number((a.faceCount ?? 0) > 0) || b.aiScore - a.aiScore)
    .slice(0, 40), [photos]);
  const coverFor = (id: string) => covers.length ? covers[tools.findIndex(t => t.id === id) % covers.length] : undefined;
  return (
    <div className="lx-screen lx-studio-page">
      <header className="lx-head"><h1 className="lx-title">{tr('lx.studio.title')}</h1></header>
      <PageIntro textKey="lx.studio.intro" />
      {CATS.map(c => {
        const list = tools.filter(t => t.cat === c);
        if (!list.length) return null;
        return (
          <section key={c} className="lx-studio-cat">
            <h3>{tr(`lx.studio.cat.${c}`)}</h3>
            <div className="lx-studio-grid">
              {list.map(t => <Tile key={t.id} tool={t} cover={coverFor(t.id)} onOpen={() => setOpen(t)} />)}
            </div>
          </section>
        );
      })}
      {open && <ToolSheet tool={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Rezumatele (săptămâna, cele mai frumoase din lună, anul), mutate de pe Azi în Studio. */
function RecapsSheet({ onClose }: { onClose: () => void }) {
  const tr = useTr();
  return createPortal(
    <div className="lx lx-enhance lx-fm" role="dialog" aria-modal="true" aria-label={tr('lx.studio.t.recaps')}>
      <header className="lx-viewer-top">
        <button className="lx-icon-btn" onClick={onClose} aria-label={tr('lx.close')}>✕</button>
        <span className="lx-viewer-date">{tr('lx.studio.t.recaps')}</span>
        <span />
      </header>
      <div className="lx-fm-body lx-recaps-sheet"><Recaps empty={<p className="lx-hint center">{tr('lx.recaps.empty')}</p>} /></div>
    </div>,
    document.body
  );
}
