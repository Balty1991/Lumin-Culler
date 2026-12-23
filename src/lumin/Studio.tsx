import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { reelPicks, weekPicks } from './reelPicks';
import { withoutHidden } from './hiddenPeople';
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
  { id: 'recaps', cat: 'memories', glyph: <Icon name="square" size={26} /> },
  { id: 'joy', cat: 'memories', glyph: <Icon name="smile" size={26} /> },
  { id: 'capsule', cat: 'memories', glyph: <Icon name="lock" size={26} /> },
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
      const recent = withoutHidden(photos).filter(p => !p.aside && p.status === 'selected' && photoTime(p) >= month);
      const people = recent.filter(p => (p.faceCount ?? 0) > 0 || (p.personNames?.length ?? 0) > 0);
      // Cât fețele încă se caută, „nicio poză cu oameni” ar fi fals: intră și cele necitite, după oameni.
      const pool = people.length >= 3 ? people : [...people, ...recent.filter(p => p.facesPending && !people.includes(p))];
      const rank = (p: PhotoView) => Number(people.includes(p)) * 1000 + p.aiScore;
      const seen = new Set<string>();
      const ids = pool.sort((a, b) => rank(b) - rank(a)).filter(p => !p.groupId || (!seen.has(p.groupId) && !!seen.add(p.groupId))).slice(0, 20).map(p => p.id);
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
    <div className="lx lx-enhance lx-fm rc" role="dialog" aria-modal="true" aria-label={tr(`lx.studio.t.${toolId}`)}>
      <header className="lx-viewer-top">
        <button className="lx-icon-btn" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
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

/**
 * Previzualizarea rezultatului fiecărei unelte, desenată din pozele omului
 * (cerut de Alin: „nu poze ca iconiță — la fiecare ceva semnificativ”): colajul
 * arată ca un colaj, filmul ca o bandă de film, reelul ca un ecran vertical,
 * anul ca 12 luni, „Cu cine semeni” ca două fețe față în față etc.
 */
function ToolPreview({ id, shots }: { id: string; shots: PhotoView[] }) {
  const locale = useStore(st => st.locale);
  const month = new Date().toLocaleDateString(locale === 'en' ? 'en-GB' : 'ro-RO', { month: 'long' });
  const ph = (i: number, cls = '') => {
    const p = shots[i % shots.length];
    return <span key={i} className={`rc-pv-ph ${cls}`}><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /></span>;
  };
  const kind: Record<string, string> = {
    reel: 'phone', collage: 'collage', family: 'prints', film: 'strip', yearMin: 'months',
    growth: 'growth', look: 'pair', firsts: 'first', links: 'web', together: 'together',
    recaps: 'cards', joy: 'joy', capsule: 'capsule', cover: 'magazine', profile: 'profile', duel: 'duel'
  };
  const k = kind[id] ?? 'collage';
  let body: ReactNode;
  switch (k) {
    case 'phone': body = <span className="rc-pv-phone">{ph(0)}<i className="rc-pv-play" /><span className="rc-pv-dots"><i /><i /><i /></span></span>; break;
    case 'collage': body = <span className="rc-pv-collage">{ph(0, 'big')}{ph(1)}{ph(2)}</span>; break;
    case 'prints': body = <span className="rc-pv-prints">{ph(2, 'p3')}{ph(1, 'p2')}{ph(0, 'p1')}<i className="rc-pv-heart">♥</i></span>; break;
    case 'strip': body = <span className="rc-pv-strip">{ph(0)}{ph(1)}{ph(2)}</span>; break;
    case 'months': body = <span className="rc-pv-months">{Array.from({ length: 12 }, (_, i) => ph(i))}</span>; break;
    case 'growth': body = <span className="rc-pv-growth">{ph(0, 's1')}{ph(1, 's2')}{ph(2, 's3')}{ph(3, 's4')}</span>; break;
    case 'pair': body = <span className="rc-pv-pair">{ph(0, 'face')}<b className="rc-pv-pct">87%</b>{ph(1, 'face')}</span>; break;
    case 'first': body = <span className="rc-pv-first">{ph(0)}<b className="rc-pv-badge">1</b></span>; break;
    case 'web': body = <span className="rc-pv-web">{ph(0, 'center')}{ph(1, 'n1')}{ph(2, 'n2')}{ph(3, 'n3')}</span>; break;
    case 'together': body = <span className="rc-pv-together">{ph(0, 'l')}{ph(1, 'r')}</span>; break;
    case 'cards': body = <span className="rc-pv-cards">{ph(2, 'c3')}{ph(1, 'c2')}{ph(0, 'c1')}</span>; break;
    case 'joy': body = <span className="rc-pv-joy">{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ opacity: 0.18 + ((i * 37) % 10) / 12 }} />)}</span>; break;
    case 'capsule': body = <span className="rc-pv-capsule">{ph(0)}<i className="rc-pv-seal">🔒</i></span>; break;
    case 'magazine': body = <span className="rc-pv-mag">{ph(0)}<b className="rc-pv-mast">{month.charAt(0).toUpperCase() + month.slice(1)}</b></span>; break;
    case 'profile': body = <span className="rc-pv-profile">{ph(0, 'face')}<span className="rc-pv-bars"><i style={{ width: '80%' }} /><i style={{ width: '55%' }} /><i style={{ width: '68%' }} /></span></span>; break;
    case 'duel': body = <span className="rc-pv-duel">{ph(0)}<b className="rc-pv-vs">vs</b>{ph(1)}</span>; break;
  }
  return <span className="rc-pv" aria-hidden="true">{body}</span>;
}

function Tile({ tool, onOpen, compact, shots }: { tool: Tool; onOpen: () => void; compact?: boolean; /** Pozele omului din care se desenează previzualizarea rezultatului. */ shots?: PhotoView[] }) {
  const tr = useTr();
  const [info, setInfo] = useState(false);
  return (
    <>
      <div className={`lx-studio-tile-wrap${compact ? ' compact' : ''}`}>
        <button className={`lx-studio-tile c-${tool.cat}${compact ? ' compact' : ''}${shots?.length ? ' rc-preview-tile' : ''}`} onClick={onOpen}>
          {shots?.length ? <ToolPreview id={tool.id} shots={shots} /> : null}
          <span className="lx-studio-glyph" aria-hidden="true">{tool.glyph}</span>
          <b>{tr(`lx.studio.t.${tool.id}`)}</b>
          {!compact && <small>{tr(`lx.studio.d.${tool.id}`)}</small>}
        </button>
        {/* „Ce face?”, spus pe larg, înainte să intri (cerut: „info la fiecare, să știi ce face”). */}
        {!compact && <button className="lx-studio-info" onClick={() => setInfo(true)} aria-label={tr('lx.studio.info.about', { name: tr(`lx.studio.t.${tool.id}`) })}>i</button>}
      </div>
      {info && createPortal(
        // `lx` pe fereastră: în afara lui, „Începe” nu-și găsea culorile și apărea ca un dreptunghi gol.
        <div className="lx lx-sheet-wrap rc" onClick={() => setInfo(false)}>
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
    // Cu puține păstrate, toate dalele arătau aceeași poză: completează cele de văzut, după ele.
    .filter(p => (p.status === 'selected' || p.status === 'review') && !p.aside)
    .sort((a, b) => Number(b.status === 'selected') - Number(a.status === 'selected') || Number((b.faceCount ?? 0) > 0) - Number((a.faceCount ?? 0) > 0) || b.aiScore - a.aiScore)
    .slice(0, 40), [photos]);
  // Fiecare unealtă primește alte poze (deplasare pe index), ca dalele să nu repete aceeași poză.
  const shotsFor = (id: string) => {
    if (!covers.length) return undefined;
    const k = tools.findIndex(t => t.id === id) * 3;
    return Array.from({ length: 12 }, (_, i) => covers[(k + i) % covers.length]);
  };
  // Creația gata făcută, sus: săptămâna omului, din pozele lui, la o atingere de trimis.
  const week = useMemo(() => weekPicks(photos), [photos]);
  const [weekOpen, setWeekOpen] = useState<'collage' | 'reel' | null>(null);
  return (
    <div className="lx-screen lx-studio-page">
      <header className="lx-head"><h1 className="lx-title">{tr('lx.studio.title')}</h1></header>
      <PageIntro textKey="lx.studio.intro" />
      {week.length > 0 && (
        <section className="lx-studio-week" aria-label={tr('lx.studio.week.title', { count: week.length })}>
          <span className="lx-studio-week-shots" aria-hidden="true">
            {[...week].sort((x, y) => Number((photos.find(q => q.id === y)?.faceCount ?? 0) > 0) - Number((photos.find(q => q.id === x)?.faceCount ?? 0) > 0)).slice(0, 3).map((id, i) => {
              const p = photos.find(x => x.id === id);
              return p ? <Thumb key={id} id={id} lqip={p.lqip} edits={p.edits} className={`w${i}`} /> : null;
            })}
          </span>
          <span className="lx-eyebrow">{tr('lx.studio.week.eyebrow')}</span>
          <b>{tr('lx.studio.week.title', { count: week.length })}</b>
          <small>{tr('lx.studio.week.sub')}</small>
          <div className="lx-studio-week-actions">
            <button className="lx-btn primary" onClick={() => setWeekOpen('collage')}>{tr('lx.studio.week.collage')}</button>
            {burstFilmAvailable() && <button className="lx-btn ghost" onClick={() => setWeekOpen('reel')}>{tr('lx.studio.week.reel')}</button>}
          </div>
        </section>
      )}
      {weekOpen === 'collage' && <CollageCreator onClose={() => setWeekOpen(null)} initialIds={week} initialTitle={tr('lx.studio.week.collageTitle')} sendAllLabel />}
      {weekOpen === 'reel' && <FilmCreator startId={week[0]} initialIds={week} initialTransition="fade" preset="reel" onClose={() => setWeekOpen(null)} />}
      {CATS.map(c => {
        const list = tools.filter(t => t.cat === c);
        if (!list.length) return null;
        return (
          <section key={c} className="lx-studio-cat">
            <h3>{tr(`lx.studio.cat.${c}`)}</h3>
            <div className="lx-studio-grid">
              {list.map(t => <Tile key={t.id} tool={t} shots={shotsFor(t.id)} onOpen={() => setOpen(t)} />)}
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
