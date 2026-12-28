import { byShow, steady } from './beauty';
import { useCoverFit } from './coverFit';
import { NotSoSheet } from './NotSoSheet';
import { useLayerA11y } from '../ui/useLayerA11y';
import { useHoldAnalysis } from './useHoldAnalysis';
import { lockedFromAutoDecision } from '../core/aiDecision';
import { recordTwinDecision } from './twin';
import { SELECT_THRESHOLD, REJECT_THRESHOLD } from '../core/scoreThresholds';
import { memo, startTransition, useCallback, useContext, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { canVoiceSearch, haptic, hdrViewOn, isUltraHdr, setHdrMode, voiceSearch } from '../core/device';
import { useLx } from './lxStore';
import { closeWithTransition, endFlight, landPhoto, openWithTransition } from './viewTransition';
import { PaneActive, PhotoRange, useLxPhotos } from './useLxPhotos';
import { flushSync } from 'react-dom';
import { createPortal } from 'react-dom';
import { useStore, type PhotoView } from '../state/store';
import { photoTime } from './days';
import { capitalizeFirst, monthLabel } from './format';
import { monthStart } from './coverage';
import { TimeOverview, type Scale } from './TimeOverview';
import { personalWhyFull, useWhyContext } from './why';
import { TwinCompare, betterTwin } from './TwinCompare';
import { NotPerson } from './NotPerson';
import { learnFromOpen, learnFromShare } from './signals';
import { findVisuallySimilar } from './visualSimilar';
import { useGalleryIdeas } from './galleryIdeas';
import { inFolder, SMART_FOLDERS, type SmartFolder } from './smartFolders';
import { hidePhotos } from './PrivatePhotos';
import { CaptionSheet, CloudLine } from './CloudParts';
import { cloudAvailable, cloudConcepts, cloudEnabled } from './cloud';
import { translateSceneTag } from '../core/sceneTagLabels';
import { useLxActions, useTr } from './context';
import { Thumb } from './Thumb';
import { matchReason, searchPhotos } from './textSearch';
import { SearchNothing, Understood, useGallerySearch, warmGallerySearch } from './SearchBits';
import { devUnlimitedAvailable } from '../core/entitlement';
import { catOverDog, zeroShot } from '../core/clip/clipEngine';
import { db } from '../core/db';
import { findSimilarPhotos } from '../core/similarPhotos';
import { Icon, type IconName } from './icons';
import './v38-galerie.css';
import { planBestTake, renderBestTake, type BestTakeFix } from './bestTake';
import { burstFilmAvailable } from './burstFilm';
import { FilmCreator } from './FilmCreator';
import { useSelection } from './selection';
import { CollageSheet } from './CollageSheet';
import { CapsuleCreator } from './Capsule';
import { useShieldedShare } from './ShareShield';
import { LivePhotoSheet } from './LivePhoto';
import { livePhotoAvailable } from './livePhoto';
import { RephotoSheet, canRephoto } from './Rephoto';
import { FamilyVote } from './FamilyVote';
import { Tunnel3D } from './Tunnel3D';
import { saveEditedBlob } from './saveEdited';
import { SCREEN_SIZE, ZOOM_SIZE, originalUri, sharpUrl, sizeFor } from './sharp';
import { CleanupCard } from './Cleanup';
import { intlTag, baseLocale, plural } from '../i18n';
import { selectBlinks, selectBlurry } from '../state/batchOps';

/**
 * Alegerea din vizualizator intră și ea în „Aleg ca tine în X%”: părerea AI-ului e luată înainte
 * (statusul pus de el sau, la cele nehotărâte, scorul față de mijloc). Doar prima decizie a omului.
 */
function noteTwin(p: { id: string; status: string; aiScore: number; aiDecided?: boolean; faceCount?: number }, keep: boolean): void {
  // Fără semn cine a ales = o alegere veche a omului, nu o părere a AI-ului (core/aiDecision.ts).
  if (p.aiDecided === false || lockedFromAutoDecision(p as Parameters<typeof lockedFromAutoDecision>[0])) return;
  const aiKeep = p.status === 'selected' ? true : p.status === 'rejected' ? false : p.aiScore >= (SELECT_THRESHOLD + REJECT_THRESHOLD) / 2;
  recordTwinDecision(aiKeep, keep, { firm: p.status === 'selected' || p.status === 'rejected', people: (p.faceCount ?? 0) > 0, id: p.id, score: p.aiScore });
}

type Filter = 'all' | 'kept' | 'waiting' | 'notToday' | 'blinks' | 'blurry';
/** „De ales”: nici păstrate, nici scoase (raportat: pozele apăreau doar la „Toate”). */
const isWaiting = (status: string) => status === 'review' || status === 'pending' || status === 'candidate';
const PAGE = 60;

/**
 * Pozele intră în scenă când ajung pe ecran (nu toate odată, la încărcare):
 * un singur observator pentru tot zidul, care pune clasa `in`.
 */
/**
 * Dalele deja arătate, după poză. Clasa „in” pusă de observator se pierdea când
 * React rescria className-ul dalei (starea pozei se schimbă la sortare/import):
 * dala rămânea invizibilă — goluri negre în galerie (raportat cu capturi).
 * Acum dala își cere singură „in” la randare, dacă a mai fost văzută.
 */
const revealed = new Set<string>();

function useReveal(): (el: HTMLElement | null) => void {
  const io = useRef<IntersectionObserver | null>(null);
  useEffect(() => () => io.current?.disconnect(), []);
  // Aceeași funcție la fiecare randare: altfel React o re-leagă pe fiecare dală
  // la orice schimbare. Observatorul, creat la prima folosire (ref-urile se leagă înaintea efectelor).
  return useCallback((el: HTMLElement | null) => {
    if (!el || el.classList.contains('in')) return;
    if (typeof IntersectionObserver === 'undefined') { el.classList.add('in'); return; }
    io.current ??= new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) {
        e.target.classList.add('in');
        const id = (e.target as HTMLElement).dataset.revealId;
        if (id) revealed.add(id);
        io.current?.unobserve(e.target);
      }
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
    io.current.observe(el);
  }, []);
}

/**
 * lumin/GalleryWall.tsx
 * Galeria ca galerie profesională: un mozaic fără goluri (pozele păstrate
 * mari, unele înalte), zoom cu două degete între 2 și 5 coloane, coperta
 * fiecărei luni cu adâncime la derulare, pozele care intră în scenă în 3D și
 * o bară de timp în dreapta pentru a sări la orice lună. O atingere: poza
 * „zboară” din grilă pe tot ecranul.
 *
 * Doar transform și opacitate în animații — filtrele mari (blur) făceau
 * straturi negre pe telefoanele mai slabe.
 */
type Density = 2 | 3 | 4 | 5;
const DENSITY_KEY = 'lumin-wall-density';
const GAP = 4;

function readDensity(): Density {
  try { const n = Number(localStorage.getItem(DENSITY_KEY)); if (n >= 2 && n <= 5) return n as Density; } catch { /* fără stocare */ }
  return 3;
}

/** Cât ocupă o poză în mozaic: păstratele mari, câte una înaltă pentru ritm. */
/**
 * Mărimea fiecărei dale, pe toată luna deodată, ca mozaicul să nu lase goluri.
 * Raportat: la început mozaic, apoi poze mari una sub alta cu coloana din dreapta
 * goală — când multe poze la rând erau „mari”, nu mai rămâneau poze mici care să
 * umple locul de lângă ele. Acum, după o poză mare sau înaltă urmează mereu
 * destule poze mici cât să umple exact golul lăsat lângă ea.
 */
export function computeSpans(list: readonly PhotoView[], density: Density): ('big' | 'tall' | '')[] {
  const out: ('big' | 'tall' | '')[] = [];
  let need = 0; // câte dale mici mai trebuie până la următoarea mare/înaltă
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const left = list.length - i - 1;
    let span: 'big' | 'tall' | '' = '';
    if (need === 0 && !steady(p)) { /* mișcată: rămâne mică, locul mare îl ia următoarea */ }
    else if (need === 0) {
      if (density === 2) {
        // Pe două coloane, o poză înaltă lasă o coloană × 2 rânduri: 2 mici.
        if (p.status === 'selected' && i % 3 === 0 && left >= 2) { span = 'tall'; need = 2; }
      } else if (p.status === 'selected' && p.aiScore >= 60 && left >= 2 * density - 4) {
        span = 'big'; need = 2 * density - 4;
      } else if (i % 7 === 3 && left >= 2 * density - 2) {
        span = 'tall'; need = 2 * density - 2;
      }
    } else need--;
    out.push(span);
  }
  return out;
}

/**
 * Cine derulează de fapt: în aplicație e `body` (nu fereastra), așa că
 * ascultăm pe document, cu captură — prinde derularea oricărui container.
 */
function onAnyScroll(fn: (el: Element) => void): () => void {
  const h = (e: Event) => {
    const t = e.target;
    fn(t instanceof Element ? t : (document.scrollingElement ?? document.documentElement));
  };
  document.addEventListener('scroll', h, { capture: true, passive: true });
  return () => document.removeEventListener('scroll', h, { capture: true });
}

function scrollToTop() {
  for (const el of [document.scrollingElement, document.body]) el?.scrollTo({ top: 0, behavior: 'smooth' });
}

/**
 * Rezerva pentru „Asemănătoare” când poza n-are încă amprentă vizuală: ce se
 * vede în ea (etichetele de scenă) și cine e în ea, potrivite cu restul.
 */
export function similarByContent(photos: readonly PhotoView[], id: string, limit = 40): string[] {
  const src = photos.find(p => p.id === id);
  if (!src) return [];
  const bag = (p: PhotoView) => new Set([...(p.sceneTags ?? []).map(t => t.toLowerCase()), ...p.personNames.map(n => `@${n}`)]);
  const a = bag(src);
  if (!a.size) return [];
  return photos
    .filter(p => p.id !== id && !p.aside)
    .map(p => {
      const b = bag(p);
      let common = 0;
      for (const x of b) if (a.has(x)) common++;
      return { id: p.id, score: common / (a.size + b.size - common || 1) };
    })
    .filter(x => x.score >= 0.34)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map(x => x.id);
}

/** Schimbă ceva cu tranziție animată între stări, unde telefonul o are (View Transitions). */
/**
 * Schimbarea filtrului se face direct, fără View Transition: cu telefonul ocupat (citire, reluarea
 * deciziilor), tranziția rămânea pe ecran cu o captură veche — bara de filtre tăiată pe jumătate,
 * fără butoanele de sus (raportat cu captură). Câștigul vizual era mic, riscul nu.
 */
function withTransition(change: () => void) {
  change();
}

/**
 * Golul galeriei spune DE CE e gol și ce faci mai departe: fără poze deloc (cu butonul de
 * adăugat și promisiunea că nu pleacă nicăieri), o căutare fără rezultat (cu ce să încerci)
 * sau un filtru gol. Înainte era mereu „Nicio poză aici încă.”, și la căutări.
 */
function WallEmpty({ query, filter, hasPhotos, searching, nothing }: { query: string; filter: Filter; hasPhotos: boolean; searching?: boolean; nothing?: ReactNode }) {
  const tr = useTr();
  const actions = useLxActions();
  // Cu filtrul pe dată („Azi”, „Luna asta”…) lista goală nu înseamnă o galerie goală: înainte
  // apărea „Galeria ta e goală deocamdată” doar pentru că azi nu făcuseși poze.
  const ranged = useContext(PhotoRange) !== null;
  if (ranged && !hasPhotos && !query) return <p className="lx-empty">{tr('lx.wall.emptyWhen')}</p>;
  if (!hasPhotos && !query) {
    return (
      <div className="lx-empty-card lx-wall-empty">
        <span className="lx-empty-icon" aria-hidden="true"><Icon name="sparkle" size={24} /></span>
        <b>{tr('lx.wall.emptyAll.title')}</b>
        <p>{tr('lx.wall.emptyAll.sub')}</p>
        <button className="lx-btn primary small" onClick={() => actions.pick()}>{tr('lx.addPhotos')}</button>
        <small className="lx-wall-empty-private">{tr('lx.privacy.stays')}</small>
      </div>
    );
  }
  if (query) {
    // Căutarea vizuală n-a răspuns încă: „Nimic pentru …” ar fi o minciună de o
    // secundă — exact secunda în care căutătorul renunță.
    if (searching) {
      return (
        <div className="lx-empty-card lx-wall-empty" role="status">
          <b>{tr('lx.search.looking', { query })}</b>
          <p>{tr('lx.search.lookingSub')}</p>
        </div>
      );
    }
    return <>{nothing}</>;
  }
  const key = filter === 'blinks' || filter === 'blurry' ? 'lx.wall.kindEmpty'
    : filter === 'kept' ? 'lx.wall.emptyKept'
    : filter === 'waiting' ? 'lx.wall.emptyWaiting'
    : filter === 'notToday' ? 'lx.wall.emptyNotToday'
    : 'lx.wall.empty';
  return <p className="lx-empty">{tr(key)}</p>;
}

const NO_FOLDERS: ReadonlyMap<string, number> = new Map();
/** Aceleași luni, cu obiectele vechi acolo unde pozele și locurile lor sunt neschimbate. */
export function keepGroups(prev: readonly MonthGroup[], next: MonthGroup[]): MonthGroup[] {
  const old = new Map(prev.map(g => [g.start, g]));
  return next.map(g => {
    const o = old.get(g.start);
    return o && o.title === g.title && o.from === g.from && o.items.length === g.items.length && g.items.every((x, k) => x.p === o.items[k].p) ? o : g;
  });
}

export function GalleryWall({ toolbar, menu, periodControl, scale = 'all', onScale }: {
  toolbar?: ReactNode;
  /** „⋯” al Galeriei, pe același rând cu căutarea. */
  menu?: ReactNode;
  /** De cât de departe se vede galeria: ani, luni sau toate pozele. */
  scale?: Scale;
  onScale?: (s: Scale) => void;
  /** Filtrul pe dată („Oricând”, „Luna asta”…): pe perete stă în foaia „Filtre”, nu la vedere. */
  periodControl?: ReactNode;
}) {
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const tr = useTr();
  const [filter, setFilter] = useState<Filter>('all');
  const [shown, setShown] = useState(PAGE);
  const [viewer, setViewer] = useState<{ index: number } | null>(null);
  const [tunnel, setTunnel] = useState(false);
  const [query, setQuery] = useState('');
  const [withDocs, setWithDocs] = useState(false);
  useEffect(() => { setWithDocs(false); }, [query]);
  /** Dosarul inteligent deschis („Mașina”, „Mâncare”…), din etichetele pozelor. */
  const [folder, setFolder] = useState<SmartFolder | null>(null);
  /** Ce a înțeles AI-ul online din căutare, când pe telefon nu s-a găsit nimic („tort” → cake). */
  const [aiTerms, setAiTerms] = useState<{ q: string; terms: string[] } | null>(null);
  /** „Asemănătoare”: poza de plecare și cele care seamănă cu ea (după ce se vede, nu după dată). */
  const [similar, setSimilar] = useState<{ source: string; ids: string[] } | null>(null);
  // Căutarea pe înțelesul omului (cine, când, unde, ce se vede), aceeași ca a Asistentului.
  const search = useGallerySearch(photos, query);
  const found = similar ? null : search.found;
  const [density, setDensityState] = useState<Density>(readDensity);
  // Căutarea stă la vedere, pe același rând cu „Filtre” și „⋯”; sub ea, un singur rând de propuneri.
  // Restul filtrelor rămân în foaia „Filtre” (înainte erau 5 rânduri de comenzi deasupra primei poze).
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => {
    const onSearch = () => { window.setTimeout(() => searchInput.current?.focus(), 60); };
    const onFilters = () => setFiltersOpen(true);
    window.addEventListener('cherrypic-gal-search', onSearch);
    window.addEventListener('cherrypic-gal-filters', onFilters);
    return () => { window.removeEventListener('cherrypic-gal-search', onSearch); window.removeEventListener('cherrypic-gal-filters', onFilters); };
  }, []);
  const setNotice = useStore(s => s.setNotice);
  const sentinel = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  // La revenirea în tab, încă o măsurare (lățimea era 0 cât a stat ascuns).
  const paneActive = useContext(PaneActive);
  const [cell, setCell] = useState(() => Math.max(40, (Math.min(window.innerWidth, 720) - 32 - GAP * (density - 1)) / density));

  const list = useMemo(() => {
    if (similar) {
      const byId = new Map(photos.map(p => [p.id, p]));
      return [similar.source, ...similar.ids].map(id => byId.get(id)).filter((p): p is PhotoView => !!p);
    }
    // Căutarea e globală și are prioritate față de dosarul deschis: înainte, dosarul
    // câștiga în fața căutării (ramura lui era prima), iar semnul dosarului dispare
    // din rând când tastezi — utilizatorul scria „pisică” într-un dosar de mașini și
    // primea tot mașini, fără nicio explicație. Dosarul rămâne contextul la care
    // revii când golești căutarea.
    // Cu o căutare: și documentele (bonul de benzină se caută), în ordinea potrivirii.
    if (found) {
      const hits = [...found.exact, ...found.maybe, ...(withDocs ? found.docs : [])];
      if (hits.length || aiTerms?.q !== query.trim()) return hits;
      const seen = new Set<string>();
      return aiTerms.terms.flatMap(t => searchPhotos(photos, t)).filter(p => !seen.has(p.id) && !!seen.add(p.id));
    }
    // Filtrul de stare (Păstrate / De ales / Nu păstrez) se aplică și în dosar (raportat: „Păstrate”
    // arăta și pozele de la Nu păstrez când era deschis dosarul „Mașina”).
    if (folder) return photos.filter(p => inFolder(p, folder)
      && (filter === 'kept' ? p.status === 'selected' : filter === 'notToday' ? p.status === 'rejected' : filter === 'waiting' ? isWaiting(p.status) : true))
      .sort((a, b) => photoTime(b) - photoTime(a));
    const base = photos
      .filter(p => !p.aside)
      .filter(p => filter === 'kept' ? p.status === 'selected' : filter === 'notToday' ? p.status === 'rejected' : filter === 'waiting' ? isWaiting(p.status) : true)
      .sort((a, b) => photoTime(b) - photoTime(a));
    if (filter === 'blinks') return selectBlinks(base);
    if (filter === 'blurry') return selectBlurry(base);
    return base;
  }, [photos, filter, found, query, similar, aiTerms, folder, withDocs]);
  const ideas = useGalleryIdeas(photos, paneActive);
  const folders = ideas?.folders ?? NO_FOLDERS;
  // Doar cât foaia „Filtre” e deschisă: altfel nu le vede nimeni.
  const issues = useMemo(() => {
    if (!filtersOpen) return { blinks: 0, blurry: 0 };
    const base = photos.filter(p => !p.aside);
    return { blinks: selectBlinks(base).length, blurry: selectBlurry(base).length };
  }, [photos, filtersOpen]);
  const folderIdeas = useMemo(() => SMART_FOLDERS.filter(f => !f.aside && (folders.get(f.id) ?? 0) >= 3).slice(0, 6), [folders]);
  const reveal = useReveal();
  // Nimic găsit pe telefon: întreabă AI-ul online ce înseamnă căutarea, în etichetele pe care le avem.
  const nothingFound = !!found && !search.busy && list.length === 0;
  useEffect(() => {
    const q = query.trim();
    if (!nothingFound || !cloudEnabled() || aiTerms?.q === q) return;
    const timer = window.setTimeout(() => {
      const vocab = [...new Set(photos.flatMap(p => p.sceneTags ?? []))].slice(0, 600);
      void cloudConcepts(q, vocab).then(terms => setAiTerms({ q, terms }));
    }, 700);
    return () => window.clearTimeout(timer);
  }, [nothingFound, query, photos, aiTerms]);

  /**
   * Raportat: la +/− galeria sărea uneori la mijloc. Cauza: browserul își „ancorează”
   * derularea pe o poză de mai jos, iar poza își schimbă locul când se schimbă
   * mărimea. Acum ancora e chiar butonul apăsat: rămâne exact unde era.
   */
  const setDensity = (d: Density, anchor?: Element | null) => {
    if (d === density) return;
    try { localStorage.setItem(DENSITY_KEY, String(d)); } catch { /* fără stocare */ }
    const before = anchor?.getBoundingClientRect().top;
    const root = document.documentElement;
    root.style.overflowAnchor = 'none';
    flushSync(() => setDensityState(d));
    if (anchor && before !== undefined) window.scrollBy(0, anchor.getBoundingClientRect().top - before);
    requestAnimationFrame(() => { root.style.overflowAnchor = ''; });
  };

  // Latura unei celule, din lățimea reală: rândurile mozaicului sunt pătrate.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    // Cât tabul e ascuns, lățimea e 0: rândurile ajungeau la 40 px și pozele apăreau
    // turtite câteva secunde la intrarea în Galerie (raportat cu captură). Atunci se ia
    // lățimea ecranului, nu zero.
    const measure = () => {
      const width = el.clientWidth || Math.min(window.innerWidth, 720) - 32;
      setCell(Math.max(40, (width - GAP * (density - 1)) / density));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [density, paneActive]);

  // Zoom cu două degete: depărtat = mai puține coloane, apropiat = mai multe.
  const pinch = useRef<{ d: number; done: boolean } | null>(null);
  const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const onTouchStart = (e: TouchEvent) => { if (e.touches.length === 2) pinch.current = { d: dist(e.touches), done: false }; };
  const onTouchMove = (e: TouchEvent) => {
    const g = pinch.current;
    if (!g || g.done || e.touches.length !== 2) return;
    const r = dist(e.touches) / g.d;
    if (r > 1.25 && density > 2) { g.done = true; setDensity((density - 1) as Density); }
    else if (r < 0.8 && density < 5) { g.done = true; setDensity((density + 1) as Density); }
  };
  const onTouchEnd = () => { pinch.current = null; };

  // Coperta lunii: adâncime la derulare (o singură ascultare, pe cadru).
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      frame = 0;
      const h = window.innerHeight;
      document.querySelectorAll<HTMLElement>('.lx-hero-tile.in').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > h) return;
        const progress = (r.top + r.height / 2 - h / 2) / h;
        el.style.setProperty('--py', `${(progress * -60).toFixed(1)}px`);
      });
    };
    const off = onAnyScroll(() => { if (!frame) frame = requestAnimationFrame(tick); });
    tick();
    return () => { off(); if (frame) cancelAnimationFrame(frame); };
  }, []);

  useEffect(() => { setShown(PAGE); }, [filter, query, similar]);

  const showSimilar = async (id: string) => {
    const rows = await db.analyses.toArray();
    // Trei căi, una peste alta: amprenta vizuală de la import, ce se vede în ea
    // (etichete, oameni) și comparația directă a miniaturilor — merge pe orice poză.
    const merged = new Set(findSimilarPhotos(rows.map(a => ({ photoId: a.photoId, imageEmbedding: a.imageEmbedding, clipEmbedding: a.clipEmbedding })), id));
    for (const x of similarByContent(photos, id)) merged.add(x);
    if (merged.size < 6) for (const x of await findVisuallySimilar(photos.filter(p => !p.aside || p.id === id).map(p => p.id), id)) merged.add(x);
    const ids = [...merged].slice(0, 40);
    if (!ids.length) { setNotice(tr('lx.similar.none')); return; }
    setViewer(null);
    setQuery('');
    setSimilar({ source: id, ids });
    scrollToTop();
  };
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(entries => {
      // Fără plafon la lungimea de acum: la import lista crește, iar plafonul oprea grila (raportat).
      // Ca tranziție: următoarele dale se pregătesc fără să blocheze derularea în curs.
      if (entries.some(e => e.isIntersecting)) startTransition(() => setShown(n => n + PAGE));
    }, { rootMargin: '800px' });
    io.observe(el);
    return () => io.disconnect();
  }, [list.length]);

  // Toate lunile din listă, o dată pe listă (nu la fiecare pagină adusă de derulare).
  const lastGroups = useRef<MonthGroup[]>([]);
  const groups = useMemo(() => {
    let out: MonthGroup[] = [];
    // La căutare, ordinea e potrivirea, apoi frumusețea, nu luna: întâi ce ai cerut, apoi ce e aproape.
    if (found) {
      const cut: [number, number, string][] = [[-1, found.exact.length, ''], [-2, found.maybe.length, tr(found.visual === found.maybe.length ? 'v40.cauta.looksLike' : 'v40.cauta.maybe')], [-3, withDocs ? found.docs.length : 0, tr('v40.cauta.docs')]];
      let from = 0;
      for (const [start, n, title] of cut) { if (n) out.push({ start, title, items: list.slice(from, from + n).map((p, k) => ({ p, i: from + k })), from }); from += n; }
      if (out.length) return out;
    }
    list.forEach((p, i) => {
      const m = monthStart(photoTime(p));
      const last = out[out.length - 1];
      if (last && last.start === m) last.items.push({ p, i });
      else out.push({ start: m, items: [{ p, i }], from: i });
    });
    // Luna în care nu s-a schimbat nicio poză își păstrează obiectul: la o listă nouă venită din fundal
    // (note, momente) se redesenează doar lunile atinse, nu tot peretele.
    out = keepGroups(lastGroups.current, out);
    lastGroups.current = out;
    return out;
  }, [list, found, withDocs]); // eslint-disable-line react-hooks/exhaustive-deps
  // Partea arătată: lunile întregi își păstrează obiectul, deci (memo) nu se redesenează când derularea
  // mai aduce o pagină; doar luna de la capăt e tăiată. Înainte, fiecare pagină reclădea toate lunile.
  const months = useMemo(() => {
    const out: MonthGroup[] = [];
    for (const g of groups) {
      if (g.from >= shown) break;
      out.push(g.from + g.items.length <= shown ? g : { ...g, items: g.items.slice(0, shown - g.from) });
    }
    return out;
  }, [groups, shown]);
  useCoverFit(`${months[0]?.start}|${density}|${scale}|${filter}|${query ? 1 : 0}`);
  // Pentru bara de timp: toate lunile, nu doar cele încărcate.
  const allMonths = useMemo(() => groups.map(g => g.start), [groups]);

  // Sare la o lună, și dacă nu e încă încărcată. Înălțimile lunilor de deasupra sunt estimate până
  // se desenează (content-visibility), așa că poziția se mai așază o dată, după desenare.
  const jumpTo = (start: number) => {
    const g = groups.find(x => x.start === start);
    if (!g) return;
    if (g.from >= shown) setShown(Math.min(list.length, g.from + PAGE));
    const land = () => document.querySelector(`[data-month="${start}"]`)?.scrollIntoView({ block: 'start' });
    requestAnimationFrame(() => { land(); requestAnimationFrame(land); });
  };
  const seenMonth = useRef<number | null>(null);
  /** Luna de pe ecran acum: de acolo se deschid lunile și anii. */
  const [focus, setFocus] = useState<number | null>(null);
  useEffect(() => {
    if (scale !== 'all') return;
    // Se ține minte la derulare, rar (o dată la 200 ms): la schimbarea scării, pozele nu mai sunt pe ecran.
    let t = 0;
    const read = () => {
      t = 0;
      let cur: number | null = null;
      for (const el of document.querySelectorAll<HTMLElement>('[data-month]')) {
        if (el.getBoundingClientRect().top > window.innerHeight / 3) break;
        cur = Number(el.dataset.month);
      }
      if (cur !== null) seenMonth.current = cur;
    };
    const off = onAnyScroll(() => { if (!t) t = window.setTimeout(read, 200); });
    return () => { off(); window.clearTimeout(t); };
  }, [scale]);
  const pickCard = (start: number) => {
    if (scale === 'years') { setFocus(start); onScale?.('months'); return; }
    seenMonth.current = start;
    onScale?.('all');
    window.setTimeout(() => jumpTo(start), 0);
  };

  // Butonul „Galerie 3D” stă lângă filtrul de dată (DaysScreen): îl deschide de acolo.
  useEffect(() => { const open = () => setTunnel(true); window.addEventListener('cherrypic-open-3d', open); return () => window.removeEventListener('cherrypic-open-3d', open); }, []);
  const asideCount = useMemo(() => photos.reduce((n, p) => n + (p.aside ? 1 : 0), 0), [photos]);
  // Numărătoarea de pe pastilele de filtru: o singură trecere peste poze, memorată.
  // Înainte erau patru filtre complete la FIECARE randare a peretelui (și la fiecare
  // pagină adusă de derulare) — la 20.000 de poze, patru liste intermediare de
  // mărimea galeriei, aruncate imediat (măsurat de agentul val2-02).
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: 0, kept: 0, waiting: 0, notToday: 0, blinks: 0, blurry: 0 };
    for (const p of photos) {
      if (p.aside) continue;
      c.all++;
      if (p.status === 'selected') c.kept++;
      else if (p.status === 'rejected') c.notToday++;
      else if (isWaiting(p.status)) c.waiting++;
    }
    return c;
  }, [photos]);
  const open = (i: number, el: HTMLElement) => openWithTransition(() => setViewer({ index: i }), list[i]?.id, el);
  // Aceeași referință pentru toate dalele: o dală se redesenează doar când se schimbă poza ei.
  const openRef = useRef(open);
  openRef.current = open;
  const plain = !query.trim() && !similar;
  const searchInput = useRef<HTMLInputElement>(null);
  const searchFocus = useLx(s => s.searchFocus);
  useEffect(() => { if (searchFocus) searchInput.current?.focus(); }, [searchFocus]);
  // Căutare vocală: „poze cu Maria la mare”, spus în loc de scris.
  const dictate = async () => {
    haptic('tick');
    const text = await voiceSearch(intlTag(locale), tr('lx.search.voicePrompt'));
    if (text) { setSimilar(null); setQuery(text); }
  };
  // Sugestii de căutare din oamenii tăi: cei mai des văzuți și perechea cea mai des împreună („Ada și mama”).
  const peopleIdeas = useMemo(() => (ideas ? [...ideas.pairs.map(p => p.join(locale === 'en' ? ' and ' : ' și ')), ...ideas.top] : []), [ideas, locale]);

  return (
    <div className="lx-wall-wrap" ref={wrap} onTouchStart={e => onTouchStart(e.nativeEvent)} onTouchMove={e => onTouchMove(e.nativeEvent)} onTouchEnd={onTouchEnd}
      style={{ ['--cols' as string]: density, ['--cell' as string]: `${cell}px`, ['--gap' as string]: `${GAP}px` }}>
      <h1 className="v38-sr">{tr('lx.nav.days')}</h1>
      <div className="lx-search-row v38-search-row">
        <label className="lx-search">
          <Icon name="search" size={20} />
          <input ref={searchInput} type="search" enterKeyHint="search" value={query} onFocus={() => warmGallerySearch(photos)} onChange={e => { setSimilar(null); setQuery(e.target.value); if (scale !== 'all') onScale?.('all'); }} placeholder={tr('lx.search.placeholder')} aria-label={tr('lx.search.placeholder')} />
          {query && <button onClick={e => { e.preventDefault(); setQuery(''); }} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>}
          {!query && canVoiceSearch() && (
            <button className="lx-mic" onClick={e => { e.preventDefault(); void dictate(); }} aria-label={tr('lx.search.voice')}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>
            </button>
          )}
        </label>
        <button className="rc-icon" onClick={() => setFiltersOpen(true)} aria-label={tr('lx.gallery.filters')}><Icon name="filter" size={20} /></button>
        {menu}
      </div>
      {toolbar}
      {plain && folder && (
        <div className="lx-chips">
          <button className="lx-chip-btn on" onClick={() => setFolder(null)}>✕ {tr(`lx.folder.${folder.id}`)} <b>{list.length}</b></button>
        </div>
      )}
      {/* Propuneri din ce există în galerie: oamenii tăi (și perechile), apoi dosarele cu destule poze. */}
      {plain && !folder && filter === 'all' && (!ideas ? photos.length > 0 : peopleIdeas.length > 0 || folderIdeas.length > 0) && (
        /* Rândul își ține locul cât se socotește, ca pozele să nu coboare sub deget. */
        <div className={ideas ? 'lx-chips lx-search-ideas v38-ideas' : 'lx-chips lx-search-ideas v38-ideas is-waiting'} role="group" aria-label={tr('v38.gal.ideas')}>
          {peopleIdeas.map(n => <button key={n} className="lx-chip-btn" onClick={() => { setSimilar(null); setQuery(n); onScale?.('all'); }}>{n}</button>)}
          {folderIdeas.map(f => <button key={f.id} className="lx-chip-btn" onClick={() => { setFolder(f); onScale?.('all'); }}>{tr(`lx.folder.${f.id}`)} <b>{folders.get(f.id)}</b></button>)}
        </div>
      )}
      {found && <Understood found={found} onQuery={setQuery} />}
      {found && list.length > 0 && (
        <p className="v40-count" role="status">
          <b>{tr(plural(found.exact.length || list.length, 'v40.cauta.photos.one', 'v40.cauta.photos'), { count: found.exact.length || list.length })}</b>
          {search.busy && <span>{tr('v40.cauta.looking')}</span>}
          {found.docs.length > 0 && (
            <button className="lx-link" onClick={() => setWithDocs(v => !v)}>
              {withDocs ? tr('lx.search.hideDocs') : tr('lx.search.showDocs', { count: found.docs.length })}
            </button>
          )}
        </p>
      )}
      {query.trim() && devUnlimitedAvailable && list.length > 0 && <SearchDiag list={list} query={query} />}
      {query.trim() && aiTerms?.q === query.trim() && aiTerms.terms.length > 0 && list.length > 0 && (
        <p className="lx-hint">{tr('lx.search.ai', { terms: aiTerms.terms.map(t => translateSceneTag(t, baseLocale(locale))).join(', ') })}</p>
      )}
      {similar && (
        <div className="lx-similar-head">
          <span>{tr('lx.similar.title', { count: list.length - 1 })}</span>
          <button className="lx-chip-btn on" onClick={() => setSimilar(null)}>✕ {tr('lx.similar.clear')}</button>
        </div>
      )}
      {/* Filtrul activ, la vedere ca o singură pastilă (restul filtrelor: foaia „Filtre”). */}
      {plain && filter !== 'all' && (
        <div className="lx-chips">
          <button className="lx-chip-btn on" onClick={() => withTransition(() => setFilter('all'))}>
            ✕ {tr(filter === 'blurry' ? 'lx.wall.blurry' : filter === 'blinks' ? 'lx.wall.blinks' : `lx.wall.${filter}`)} <b>{list.length}</b>
          </button>
        </div>
      )}
      {filtersOpen && createPortal(
        <div className="lx-sheet-wrap rc rc-sheet-wrap" onClick={() => setFiltersOpen(false)}>
          <div className="lx-sheet rc-filter-sheet" role="dialog" aria-modal="true" aria-label={tr('lx.gallery.filters')} onClick={e => e.stopPropagation()}>
            <h2>{tr('lx.gallery.filters')}</h2>
            <h3>{tr('lx.gallery.status')}</h3>
            <div className="lx-wall-seg" role="tablist">
              {(['all', 'kept', 'waiting', 'notToday'] as Filter[]).map(f => (
                <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? 'on' : ''} onClick={() => withTransition(() => setFilter(f))}>
                  {/* Același semn ca pe dale (★ păstrată, punct = „Nu păstrez”). */}
                  <span>{tr(`lx.wall.${f}`)}</span><b>{f === 'kept' && <i className="lx-seg-mark star" aria-hidden="true">★</i>}{f === 'notToday' && <i className="lx-seg-mark dot" aria-hidden="true" />}{counts[f]}</b>
                </button>
              ))}
            </div>
            {periodControl && <><h3>{tr('lx.gallery.period')}</h3>{periodControl}</>}
            {(issues.blurry > 0 || issues.blinks > 0) && <>
              <h3>{tr('lx.gallery.issues')}</h3>
              <div className="lx-chips">
                {issues.blurry > 0 && (
                  <button className={filter === 'blurry' ? 'lx-chip-btn on' : 'lx-chip-btn'} onClick={() => withTransition(() => setFilter(f => f === 'blurry' ? 'all' : 'blurry'))}>
                    {tr('lx.wall.blurry')} <b>{issues.blurry}</b>
                  </button>
                )}
                {issues.blinks > 0 && (
                  <button className={filter === 'blinks' ? 'lx-chip-btn on' : 'lx-chip-btn'} onClick={() => withTransition(() => setFilter(f => f === 'blinks' ? 'all' : 'blinks'))}>
                    {tr('lx.wall.blinks')} <b>{issues.blinks}</b>
                  </button>
                )}
              </div>
            </>}
            {SMART_FOLDERS.some(f => !f.aside && (folders.get(f.id) ?? 0) >= 3) && <>
              <h3>{tr('lx.gallery.folders')}</h3>
              <div className="lx-chips">
                {SMART_FOLDERS.filter(f => !f.aside && (folders.get(f.id) ?? 0) >= 3).map(f => (
                  <button key={f.id} className={folder?.id === f.id ? 'lx-chip-btn on' : 'lx-chip-btn'} onClick={() => { setFolder(f); setFiltersOpen(false); }}>{tr(`lx.folder.${f.id}`)} <b>{folders.get(f.id)}</b></button>
                ))}
              </div>
            </>}
            {/* Capturile și documentele puse deoparte: nu intră în „Toate”, deci se spune aici câte sunt. */}
            {asideCount > 0 && (
              <div className="rc-filter-aside">
                <button className="lx-btn ghost wide" onClick={() => { setFiltersOpen(false); useLx.getState().setGalleryView('aside'); }}>
                  {tr('lx.wall.asideBtn')} <b>{asideCount}</b> <span aria-hidden="true">›</span>
                </button>
                <small>{tr('lx.wall.asideInfo', { total: photos.length })}</small>
              </div>
            )}
            <h3>{tr('lx.wall.density')}</h3>
            <div className="lx-wall-sizes" role="group" aria-label={tr('lx.wall.density')}>
              {([2, 3, 4, 5] as Density[]).map(d => (
                <button key={d} className={density === d ? 'on' : ''} aria-pressed={density === d} onClick={e => setDensity(d, e.currentTarget)}>{d}</button>
              ))}
            </div>
            <div className="v401-foot"><button className="lx-btn primary wide" onClick={() => setFiltersOpen(false)}>{tr('lx.gallery.done')}</button></div>
          </div>
        </div>,
        document.querySelector('.lx') ?? document.body
      )}
      {/* Seriile de ordonat stau în Curățenie: aici galeria începe direct cu pozele (auditul de interfață). */}
      {filter === 'notToday' && plain && <CleanupCard photos={photos.filter(p => !p.aside)} />}
      {/* „De ales”: le alegi pe rând, cele mai grele întâi (scor aproape de mijloc) — din ele
          învață AI-ul cel mai mult. */}
      {filter === 'waiting' && plain && list.length > 0 && (
        <button className="lx-btn primary wide lx-waiting-go" onClick={() => {
          const ids = [...list].filter(p => !p.aside).sort((a, b) => Math.abs(a.aiScore - 50) - Math.abs(b.aiScore - 50)).map(p => p.id);
          useLx.getState().openSort(ids, tr('lx.wall.waitingGoTitle'));
        }}>{tr('lx.wall.waitingGo', { count: list.length })}</button>
      )}
      {list.length === 0 && <WallEmpty query={plain || !found ? '' : query.trim()} filter={filter} hasPhotos={photos.length > 0} searching={search.busy}
        nothing={<SearchNothing found={found} photos={photos} ctx={search.ctx} query={query.trim()} onQuery={setQuery} />} />}
      {scale !== 'all' && scale !== 'days' && list.length > 0
        ? <TimeOverview key={scale} list={list} scale={scale} focus={focus ?? seenMonth.current} onPick={pickCard} />
        : months.map(m => (
          <MonthSection key={m.start} month={m} covers={plain && density <= 3} density={density} cell={cell} reveal={reveal} onOpen={openRef} />
        ))}
      <SelectionBar />
      <div ref={sentinel} aria-hidden="true" style={{ height: 1 }} />
      {scale === 'all' && !found && allMonths.length > 2 && <TimeRail months={allMonths} locale={locale} onPick={jumpTo} />}
      {tunnel && <Tunnel3D list={list} onOpen={i => setViewer({ index: i })} onClose={() => setTunnel(false)} />}
      {viewer !== null && list[viewer.index] && (
        <Viewer list={list} index={viewer.index}
          onIndex={i => setViewer({ index: i })} onClose={() => (tunnel ? setViewer(null) : closeWithTransition(() => setViewer(null), list[viewer.index]?.id))} onSimilar={id => void showSimilar(id)} />
      )}
    </div>
  );
}

interface MonthGroup { start: number; items: { p: PhotoView; i: number }[]; /** Poziția primei poze în listă. */ from: number; /** La căutare, numele grupului în locul lunii. */ title?: string }

/**
 * O lună din perete: coperta mare, cu numele lunii pe ea, apoi mozaicul. Memo: la derulare se
 * redesenează doar luna care crește, iar coperta și mărimile dalelor nu se mai recalculează.
 */
const MonthSection = memo(function MonthSection({ month: m, covers, density, cell, reveal, onOpen }: {
  month: MonthGroup; covers: boolean; density: Density; cell: number;
  reveal: (el: HTMLElement | null) => void;
  onOpen: { current: (i: number, el: HTMLElement) => void };
}) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const { hero, rest, spans, kept } = useMemo(() => {
    // Coperta lunii: doar dintre pozele păstrate, cu oamenii înaintea obiectelor
    // (raportat: „cea mai bună din lună” era un fierbător, într-o lună cu 0 păstrate).
    const hero = covers ? m.items.filter(x => x.p.status === 'selected' && !x.p.aside && steady(x.p)).sort((a, b) =>
      Number((b.p.faceCount ?? 0) > 0) - Number((a.p.faceCount ?? 0) > 0) || Number(!!a.p.facesPending) - Number(!!b.p.facesPending) || byShow(a.p, b.p))[0] : undefined;
    const rest = hero ? m.items.filter(x => x !== hero) : m.items;
    return { hero, rest, spans: computeSpans(rest.map(x => x.p), density), kept: m.items.filter(x => x.p.status === 'selected').length };
  }, [m, covers, density]);
  const name = m.title ?? monthLabel(m.start, locale);
  const meta = m.title === undefined ? tr('lx.wall.monthMeta', { count: m.items.length, kept }) : tr(plural(m.items.length, 'v40.cauta.photos.one', 'v40.cauta.photos'), { count: m.items.length });
  return (
    <section className={hero ? 'lx-wall-month covered' : 'lx-wall-month'} data-month={m.start}>
      {hero ? (
        <>
          <h3 className="v38-sr">{name}</h3>
          <button className={`lx-hero-tile v38-cover${revealed.has(`h${m.start}`) ? ' in' : ''}`} data-reveal-id={`h${m.start}`} ref={reveal} onClick={e => onOpen.current(hero.i, e.currentTarget)}
            aria-label={`${tr('lx.wall.best')} · ${new Date(photoTime(hero.p)).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' })}`}>
            <span className="lx-hero-media"><Thumb id={hero.p.id} lqip={hero.p.lqip} edits={hero.p.edits} full /></span>
            <span className="lx-hero-shade" />
            <span className="v38-cover-text"><b>{name}</b><span>{meta}</span></span>
          </button>
        </>
      ) : (
        name && <h3 className="lx-wall-head"><span>{name}</span><small>{meta}</small></h3>
      )}
      <div className={`lx-bento d${density}`}>
        {rest.map(({ p, i }, k) => (
          <Tile key={p.id} p={p} index={i} span={spans[k]} delay={(k % 8) * 45}
            sharp={sizeFor(cell * (spans[k] === 'big' ? 2 : 1))} reveal={reveal} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
});

/** O dală din mozaic. Memo: la „Păstrez” se redesenează doar dala schimbată, nu toată galeria. */
const Tile = memo(function Tile({ p, index, span, delay, sharp, reveal, onOpen }: {
  p: PhotoView; index: number; span: string; delay: number; sharp: number;
  reveal: (el: HTMLElement | null) => void;
  onOpen: { current: (i: number, el: HTMLElement) => void };
}) {
  const tr = useTr();
  const picked = useSelection(s => s.ids.includes(p.id));
  const selecting = useSelection(s => s.active);
  const locale = useStore(s => s.locale);
  // Pentru cititorul de ecran: ziua și starea pozei (dala n-are niciun text, doar poza).
  const state = p.status === 'selected' ? 'kept' : p.status === 'rejected' ? 'notToday' : 'waiting';
  const label = `${new Date(photoTime(p)).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' })} · ${tr(`lx.wall.state.${state}`)}`;
  return (
    <button ref={reveal} data-reveal-id={p.id} className={`lx-tile ${p.status} ${span}${revealed.has(p.id) ? ' in' : ''}${picked ? ' picked' : ''}`}
      aria-label={label}
      style={{ ['--d' as string]: `${delay}ms` } as CSSProperties}
      aria-pressed={selecting ? picked : undefined}
      // Ții apăsat: începe selecția multiplă; apoi o atingere bifează / debifează.
      onContextMenu={e => { e.preventDefault(); haptic('tick'); if (selecting) useSelection.getState().toggle(p.id); else useSelection.getState().start(p.id); }}
      onClick={e => { if (selecting) { haptic('tick'); useSelection.getState().toggle(p.id); } else onOpen.current(index, e.currentTarget); }}>
      <Thumb id={p.id} lqip={p.lqip} edits={p.edits} sharp={sharp} />
      {selecting && <span className={`lx-tile-check${picked ? ' on' : ''}`} aria-hidden="true">{picked ? '✓' : ''}</span>}
      {p.status === 'selected' && <span className="lx-tile-star" aria-hidden="true">★</span>}
      {p.status === 'rejected' && <span className="lx-tile-dot" title={tr('lx.wall.state.notToday')} />}
    </button>
  );
});

/**
 * Bara de timp, în dreapta (ca la galeriile mari): apare când derulezi; o
 * tragi și sari la orice lună, cu numele lunii într-o bulă lângă deget.
 */
function TimeRail({ months, locale, onPick }: { months: number[]; locale: string; onPick: (start: number) => void }) {
  const [active, setActive] = useState(false);
  const [drag, setDrag] = useState<{ y: number; month: number } | null>(null);
  const rail = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const dragging = useRef(false);
  dragging.current = !!drag;
  // Poziția mânerului se scrie direct în pagină, o dată pe cadru, fără stare React: înainte,
  // fiecare cadru de derulare redesena bara (un commit pe cadru, măsurat: ~480 la 8 s de derulare).
  useEffect(() => {
    let t = 0;
    let frame = 0;
    let on = false;
    let target: Element | null = null;
    // Măsurătorile (scrollHeight & co.) se citesc o dată pe cadru, nu la fiecare eveniment:
    // citite în evenimentul de derulare, forțau o reașezare a paginii (măsurat: ~370 ms pe 8 s).
    const paint = () => {
      frame = 0;
      const el = target, r = rail.current, th = thumb.current;
      if (!el || !r || !th) return;
      if (el.scrollHeight <= el.clientHeight + 200) return; // derulări mici (rânduri de butoane), nu pagina
      if (!on) { on = true; setActive(true); }
      window.clearTimeout(t); t = window.setTimeout(() => { on = false; setActive(false); }, 1400);
      if (dragging.current) return;
      const max = el.scrollHeight - el.clientHeight;
      const frac = max > 0 ? Math.min(1, el.scrollTop / max) : 0;
      th.style.transform = `translateY(${(frac * r.clientHeight).toFixed(1)}px)`;
    };
    const off = onAnyScroll(el => {
      target = el;
      if (!frame) frame = requestAnimationFrame(paint);
    });
    return () => { off(); window.clearTimeout(t); if (frame) cancelAnimationFrame(frame); };
  }, []);
  const pick = (clientY: number) => {
    const r = rail.current?.getBoundingClientRect();
    if (!r) return;
    const f = Math.max(0, Math.min(0.999, (clientY - r.top) / r.height));
    const month = months[Math.floor(f * months.length)];
    if (thumb.current) thumb.current.style.transform = `translateY(${(clientY - r.top).toFixed(1)}px)`;
    setDrag(d => (d?.month === month ? { ...d, y: clientY - r.top } : { y: clientY - r.top, month }));
    if (drag?.month !== month) onPick(month);
  };
  return (
    <div ref={rail} className={active || drag ? 'lx-rail on' : 'lx-rail'}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); pick(e.clientY); }}
      onPointerMove={e => { if (drag) pick(e.clientY); }}
      onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}>
      {months.map((m, i) => <i key={m} style={{ top: `${(i / months.length) * 100}%` }} />)}
      <span ref={thumb} className="lx-rail-thumb" />
      {drag && <span className="lx-rail-bubble" style={{ top: drag.y }}>{monthLabel(drag.month, locale)}</span>}
    </div>
  );
}

/**
 * Poza mare, peste tot ecranul: glisezi stânga/dreapta între poze, în jos ca
 * s-o închizi. Randată în afara ecranului animat (portal) — înăuntru, poziția
 * „fixă” se calcula față de toată lista, iar poza ajungea sub bara de jos sau
 * în afara ecranului (raportat: „se vede ciudat”, „respinsa se vede negru”).
 */
/** Cât rămân comenzile pe ecran după ultima atingere. La 2 s, degetul ajungea pe un buton deja ascuns. */
export const CHROME_MS = 4000;
/** Pauza în care o a doua atingere încă înseamnă „mărește”, nu „ascunde comenzile”. */
const DOUBLE_TAP_MS = 280;

/** Lățime/înălțime din dala deja încărcată: poza are mărimea bună din primul cadru, și în zborul din grilă. */
function peekRatio(id: string): number | null {
  const img = document.querySelector<HTMLImageElement>(`img[data-photo-id="${CSS.escape(id)}"]`);
  return img && img.naturalWidth > 0 ? img.naturalWidth / img.naturalHeight : null;
}

export function Viewer({ list, index, onIndex, onClose, onSimilar }: {
  list: PhotoView[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  /** „Asemănătoare” — doar unde există o listă în care să le arătăm. */
  onSimilar?: (id: string) => void;
}) {
  // Cât te uiți la o poză, citirea galeriei așteaptă: poza clară vine imediat, nu după rând
  // (văzut într-o înregistrare: ecran gol câteva secunde la deschidere, în timpul citirii).
  useHoldAnalysis();
  const [writing, setWriting] = useState(false);
  // „Vinde”: poza produsului pe fundal alb, gata pentru Vinted/OLX (doar unde decupajul rulează pe telefon).
  const [comparing, setComparing] = useState(false);
  const tr = useTr();
  const layerRef = useLayerA11y<HTMLDivElement>();
  const why = useWhyContext();
  const locale = useStore(s => s.locale);
  const setStatus = useStore(s => s.setStatus);
  const exportSelection = useStore(s => s.exportSelection);
  const deleteRejectedPhotos = useStore(s => s.deleteRejectedPhotos);
  // Doar poza asta din magazin: viewerul nu se redesenează la orice altă schimbare.
  const id = list[index].id;
  const p = useStore(s => s.photos.find(x => x.id === id)) ?? list[index];
  // „Poza perfectă din serie”: fețe cu ochii închiși înlocuite din alt cadru al seriei.
  const [bestFix, setBestFix] = useState<BestTakeFix[]>([]);
  const [bestBusy, setBestBusy] = useState(false);
  const groupIds = useStore(s => (p.groupId && p.faceCount > 0 ? s.photos.filter(x => x.groupId === p.groupId).map(x => x.id).join(',') : ''));
  useEffect(() => {
    setBestFix([]);
    if (!groupIds) return;
    let alive = true;
    void planBestTake(id, groupIds.split(',')).then(f => { if (alive) setBestFix(f); }).catch(() => {});
    return () => { alive = false; };
  }, [id, groupIds]);
  const burstIds = useStore(s => (p.groupId ? s.photos.filter(x => x.groupId === p.groupId).sort((a, b) => (a.capturedAt ?? 0) - (b.capturedAt ?? 0)).map(x => x.id).slice(0, 6).join(',') : ''));
  /** Foaia cu detalii și unelte: rămâne deschisă de la o poză la alta, cât stai în vizualizator. */
  const [details, setDetails] = useState(false);
  const sheetY = useRef<number | null>(null);
  // Mini-film: se deschide creatorul, cu seria pozei deja pusă (omul adaugă, ordonează, alege stilul).
  const [filmOpen, setFilmOpen] = useState(false);
  const [capsuleOpen, setCapsuleOpen] = useState(false);
  const [tool, setTool] = useState<null | 'live' | 'rephoto' | 'vote'>(null);
  // Trimite: cu scutul (fețe străine estompate, fără locație) când e ceva de protejat.
  const shield = useShieldedShare(p, () => void exportSelection('apps', [p.id]).then(n => { if (n) void learnFromShare([p]); }));
  const makeBestTake = async () => {
    setBestBusy(true);
    try {
      const blob = await renderBestTake(id, bestFix);
      const ok = blob ? await saveEditedBlob(blob, 'perfecta') : false;
      useStore.getState().setNotice(tr(ok ? 'lx.bestTake.saved' : 'lx.magic.failed'));
    } finally { setBestBusy(false); }
  };
  // Doar pozele pe care AI-ul nu le-ar păstra: „mai e una aproape la fel” — și o poți vedea.
  // „Vezi poza mai reușită”: cea mai bună din aceeași serie, și când diferența e mică
  // (raportat: textul spunea că există una mai bună, dar n-o arăta).
  const twin = useStore(s => {
    if (p.status === 'selected') return null;
    const clear = betterTwin(p, s.photos);
    if (clear || !p.groupId) return clear;
    let best: PhotoView | null = null;
    for (const q of s.photos) if (q.id !== p.id && q.groupId === p.groupId && !q.aside && (!best || q.aiScore > best.aiScore)) best = q;
    return best && best.aiScore >= p.aiScore ? best : null;
  });
  // „De ce?”: propoziția și etichetele, din aceleași semnale (whyText.ts).
  const [notSo, setNotSo] = useState(false);
  const whyNow = useMemo(() => personalWhyFull(p, why, tr, twin), [p, why, tr, twin]);
  const start = useRef<{ x: number; y: number; dx: number; dy: number; at: number; axis?: 'x' | 'y' } | null>(null);
  const [dir, setDir] = useState<'next' | 'prev' | null>(null);

  // Ultra HDR: pe telefoanele care o permit, ecranul trece în modul HDR cât
  // stă deschisă o poză făcută așa, ca luminile ei să arate cum au fost.
  useEffect(() => {
    let alive = true;
    if (!hdrViewOn()) return;
    void originalUri(id).then(uri => uri ? isUltraHdr(uri) : false).then(hdr => { if (alive) setHdrMode(hdr); });
    return () => { alive = false; };
  }, [id]);
  useEffect(() => () => setHdrMode(false), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Comenzile: apar la deschidere, pleacă după 2 secunde, revin la atingere. Nu pleacă cât e
  // deschisă o foaie sau cât omul umblă cu tastatura (sau cu cititorul de ecran) prin ele.
  const [chrome, setChrome] = useState(true);
  const chromeTimer = useRef(0);
  const byKeys = useRef(false);
  const held = details || comparing || writing || filmOpen || capsuleOpen || tool !== null || !!shield.sheet;
  const heldRef = useRef(held);
  heldRef.current = held;
  const wake = useCallback(() => {
    setChrome(true);
    window.clearTimeout(chromeTimer.current);
    chromeTimer.current = window.setTimeout(() => { if (!heldRef.current && !byKeys.current) setChrome(false); }, CHROME_MS);
  }, []);
  useEffect(() => { wake(); return () => window.clearTimeout(chromeTimer.current); }, [held, wake]);
  const tapTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(tapTimer.current), []);

  const stageRef = useRef<HTMLDivElement>(null);
  // Poza ocupă cât încape din ecran, la proporția ei (și cele mici cresc până la margine).
  // Măsurată din scenă, nu din fereastră: „Text mare” mărește pagina (zoom), iar poza ieșea din ecran.
  const [screen, setScreen] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const onSize = () => { const el = stageRef.current; if (el) setScreen({ w: el.clientWidth, h: el.clientHeight }); };
    onSize();
    window.addEventListener('resize', onSize);
    return () => window.removeEventListener('resize', onSize);
  }, []);
  /** Câți pixeli de ecran are un pixel de pagină (1, sau 1,15 / 1,3 la text mare). */
  const pageZoom = () => { const el = stageRef.current; return el?.clientWidth ? el.getBoundingClientRect().width / el.clientWidth || 1 : 1; };
  const [loaded, setLoaded] = useState<{ id: string; ratio: number } | null>(null);
  const known = useMemo(() => peekRatio(id), [id]);
  const ratio = loaded?.id === id ? loaded.ratio : known;
  const fit = ratio && screen.w > 0 ? (ratio > screen.w / screen.h ? { w: screen.w, h: screen.w / ratio } : { w: screen.h * ratio, h: screen.h }) : null;

  const photoRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoomRaw] = useState<{ s: number; x: number; y: number }>({ s: 1, x: 0, y: 0 });
  /** Mărimea pozei pe ecran, nemărită — de la ea se calculează mărirea. */
  const baseRef = useRef({ w: 0, h: 0 });
  /**
   * Mărirea: poza primește lățimea și înălțimea reale (de s ori), deci se
   * desenează clar, iar mutarea e ținută în margini — nu fuge din ecran și
   * ajungi în orice colț. (Cu `zoom` din CSS rămânea prinsă în colțul din stânga sus.)
   */
  const setZoom = (next: { s: number; x: number; y: number } | ((z: { s: number; x: number; y: number }) => { s: number; x: number; y: number })) => {
    setZoomRaw(prev => {
      const z = typeof next === 'function' ? next(prev) : next;
      if (z.s <= 1) return { s: 1, x: 0, y: 0 };
      if (prev.s <= 1) {
        const r = photoRef.current?.getBoundingClientRect();
        if (fit) baseRef.current = fit;
        else if (r) baseRef.current = { w: r.width, h: r.height };
      }
      const mx = Math.max(0, (baseRef.current.w * z.s - screen.w) / 2);
      const my = Math.max(0, (baseRef.current.h * z.s - screen.h) / 2);
      return { s: z.s, x: Math.max(-mx, Math.min(mx, z.x)), y: Math.max(-my, Math.min(my, z.y)) };
    });
  };
  const lastTap = useRef(0);

  // Poza zboară din locul ei (viewTransition.ts); fără loc de unde să plece, apare cu o mică ridicare.
  // Web Animations, fără „fill”: la final rămâne starea normală din CSS, deci nimic nu rămâne blocat pe jumătate.
  useLayoutEffect(() => {
    const el = photoRef.current;
    const root = rootRef.current;
    // Cât e deschisă poza mare, galeria din spate nu se mai desenează: memoria grafică rămâne pentru
    // poza mare (altfel apărea neclară sau pe bucăți). Abia după aterizare: până atunci se vede pagina.
    const rest = () => { if (root?.isConnected) { root.removeAttribute('data-moving'); document.body.classList.add('lx-viewer-open'); } };
    const off = () => document.body.classList.remove('lx-viewer-open');
    if (!root || typeof root.animate !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { rest(); return off; }
    const landed = el && stageRef.current ? landPhoto(el, stageRef.current) : null;
    root.querySelector('.lx-viewer-bg')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: landed ? 240 : 320, easing: 'ease-out' });
    root.querySelector('.v38-vbottom')?.animate(
      [{ transform: 'translateY(24px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 300, delay: 60, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
    if (landed) { root.setAttribute('data-moving', 'open'); void landed.then(() => { if (root.getAttribute('data-moving') === 'open') rest(); }); return off; }
    rest();
    el?.animate([{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.9,.25,1)' });
    return off;
  }, []);
  useEffect(() => { setZoom({ s: 1, x: 0, y: 0 }); learnFromOpen(p); }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Pregătește din timp poza clară de dinainte și de după: glisarea nu mai așteaptă.
  useEffect(() => {
    for (const k of [index + 1, index - 1, index + 2]) if (list[k]) void sharpUrl(list[k].id, SCREEN_SIZE);
  }, [index, list]);

  /** Mută poza direct (fără redesenare React la fiecare mișcare a degetului). `at`: unde a atins, ca poza să rămână sub deget cât se strânge. */
  const peekTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(peekTimer.current), []);
  const place = (dx: number, dy: number, animate = false, at?: { x: number; y: number }) => {
    const el = photoRef.current, root = rootRef.current, bg = root?.querySelector<HTMLElement>('.lx-viewer-bg');
    if (!el || !root) return;
    const down = Math.max(0, dy), scale = 1 - Math.min(.45, down / 900), z = pageZoom();
    const px = at ? (1 - scale) * (at.x - innerWidth / 2) : 0, py = at ? (1 - scale) * (at.y - innerHeight / 2) : 0;
    el.style.transition = animate ? 'transform .28s cubic-bezier(.2,.9,.25,1)' : 'none';
    el.style.transform = dx || dy ? `translate3d(${(dx + px) / z}px, ${(down + py) / z}px, 0) scale(${scale})` : '';
    if (!bg) return;
    bg.style.transition = animate ? 'opacity .28s ease-out' : '';
    bg.style.opacity = down ? String(Math.max(.12, 1 - down / 320)) : '';
    if (down && root.getAttribute('data-moving') !== 'drag') {
      // Sub poza trasă se vede pagina de unde a plecat.
      window.clearTimeout(peekTimer.current);
      root.setAttribute('data-moving', 'drag');
      document.body.classList.remove('lx-viewer-open');
    } else if (animate && root.getAttribute('data-moving') === 'drag') {
      root.setAttribute('data-moving', 'back');
      peekTimer.current = window.setTimeout(() => { root.removeAttribute('data-moving'); document.body.classList.add('lx-viewer-open'); }, 300);
    }
  };

  const go = (step: number) => {
    const next = index + step;
    if (next < 0 || next >= list.length) return;
    setDir(step > 0 ? 'next' : 'prev');
    onIndex(next);
  };
  // Două degete: mărire liberă (1–4×).
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; s: number } | null>(null);
  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
    endFlight();
    if (pointers.current.size === 2) {
      pinch.current = { d: spread(), s: zoom.s };
      start.current = null;
      if (zoom.s <= 1) place(0, 0);
      return;
    }
    // Dublă atingere: mărește de 2,5× acolo unde ai atins (sau revine).
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      lastTap.current = 0;
      window.clearTimeout(tapTimer.current);
      setChrome(false);
      const r = photoRef.current?.getBoundingClientRect();
      if (zoom.s > 1 || !r) setZoom({ s: 1, x: 0, y: 0 });
      else { const k = 1.5 / pageZoom(); setZoom({ s: 2.5, x: (r.left + r.width / 2 - e.clientX) * k, y: (r.top + r.height / 2 - e.clientY) * k }); }
      start.current = null;
      return;
    }
    lastTap.current = now;
    start.current = { x: e.clientX, y: e.clientY, dx: 0, dy: 0, at: now };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const ratio = spread() / (pinch.current.d || 1);
      const next = Math.max(1, Math.min(5, pinch.current.s * ratio));
      setZoom(z => ({ s: next, x: z.s > 1 ? (z.x * next) / z.s : 0, y: z.s > 1 ? (z.y * next) / z.s : 0 }));
      return;
    }
    if (!start.current) return;
    if (zoom.s > 1) {
      // Mărită: tragi de poză, nu treci la alta.
      const k = pageZoom(), dx = (e.clientX - start.current.x) / k, dy = (e.clientY - start.current.y) / k;
      start.current = { ...start.current, x: e.clientX, y: e.clientY, axis: 'x' };
      if (photoRef.current) photoRef.current.style.transition = 'none'; // poza urmează degetul, fără întârziere
      setZoom(z => ({ ...z, x: z.x + dx, y: z.y + dy }));
      return;
    }
    const g = start.current;
    g.dx = e.clientX - g.x;
    g.dy = e.clientY - g.y;
    // O singură direcție pe gest: ori treci la altă poză, ori o tragi în jos ca s-o închizi.
    if (!g.axis && Math.hypot(g.dx, g.dy) > 8) g.axis = Math.abs(g.dy) > Math.abs(g.dx) ? 'y' : 'x';
    if (g.axis === 'x') place(g.dx, 0); else if (g.axis === 'y') place(g.dy > 0 ? g.dx : 0, g.dy, false, g);
  };
  const onUp = (e?: PointerEvent<HTMLDivElement>) => {
    if (e) pointers.current.delete(e.pointerId);
    if (pinch.current) {
      if (pointers.current.size < 2) {
        pinch.current = null;
        setZoom(z => (z.s < 1.08 ? { s: 1, x: 0, y: 0 } : z));
      }
      return;
    }
    const g = start.current;
    if (!g) return;
    start.current = null;
    if (!g.axis) {
      // Atingere simplă: cu foaia deschisă o închide; altfel arată sau ascunde comenzile.
      if (details) setDetails(false);
      else if (!chrome) wake();
      else tapTimer.current = window.setTimeout(() => { if (!heldRef.current) setChrome(false); }, DOUBLE_TAP_MS);
      return;
    }
    if (zoom.s > 1) return;
    if (g.axis === 'y') {
      const quick = g.dy > 60 && g.dy / Math.max(1, Date.now() - g.at) > 0.6;
      if (g.dy > 120 || quick) { onClose(); return; }
      if (g.dy < -60) setDetails(true);
      place(0, 0, true);
      return;
    }
    const step = g.dx < -60 ? 1 : g.dx > 60 ? -1 : 0;
    if (step && list[index + step]) { place(0, 0); go(step); return; }
    place(0, 0, true);
  };
  const date = new Date(photoTime(p)).toLocaleString(intlTag(locale), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

  const state = p.status === 'selected' ? 'kept' : p.status === 'rejected' ? 'notToday' : 'waiting';
  // „Cred că ai păstra-o: e clară…” → verdictul pe rândul mic, motivul pe rândul lui, întreg cât încape.
  const cut = whyNow.sentence.indexOf(': ');
  const lead = cut > 0 && cut < 40 ? whyNow.sentence.slice(0, cut) : null;
  const reason = lead ? capitalizeFirst(whyNow.sentence.slice(cut + 2)) : whyNow.sentence;
  const decide = (keep: boolean) => { haptic('tick'); noteTwin(p, keep); void setStatus(p.id, keep ? 'selected' : 'rejected'); wake(); };
  /** O unealtă din foaie, cu un rând despre ce face (raportat: „nu știu ce face fiecare funcție”). */
  const toolBtn = (icon: IconName, title: string, sub: string, run: () => void, extra?: { danger?: boolean; disabled?: boolean }) => (
    <button key={title} className={extra?.danger ? 'danger' : undefined} disabled={extra?.disabled} onClick={run}><span><Icon name={icon} /></span>{title}<small>{sub}</small></button>
  );

  return createPortal(
    <div className={`lx lx-viewer rc v38-viewer${chrome ? '' : ' bare'}`} ref={el => { (rootRef as { current: HTMLDivElement | null }).current = el; layerRef(el); }} role="dialog" aria-modal="true" aria-label={tr('lx.viewer.a11yName', { date })}
      onKeyDownCapture={() => { byKeys.current = true; wake(); }} onPointerDownCapture={() => { byKeys.current = false; }}
      onFocusCapture={e => { if (e.target !== e.currentTarget && !chrome) wake(); }}>
      {/* Fundal „ambient”: culorile pozei, din miniatura ei mică (deja în memorie, fără filtru). */}
      <div className="lx-viewer-bg" aria-hidden="true" style={p.lqip ? { backgroundImage: `linear-gradient(rgb(4 5 10 / .62), rgb(4 5 10 / .8)), url("${p.lqip}")` } : undefined} />
      <div className="lx-viewer-stage" ref={stageRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div key={p.id} ref={photoRef} className={`lx-viewer-photo ${dir ?? ''}${zoom.s > 1 ? ' zoomed' : ''}${fit ? ' fit' : ''}`}
          onLoadCapture={e => {
            const img = e.target as HTMLImageElement;
            if (img.naturalWidth > 0) { const r = img.naturalWidth / img.naturalHeight; setLoaded(v => (v?.id === id && Math.abs(v.ratio - r) < 0.004 ? v : { id, ratio: r })); }
          }}
          style={zoom.s > 1 ? {
            position: 'absolute', left: '50%', top: '50%', maxWidth: 'none', maxHeight: 'none',
            width: baseRef.current.w * zoom.s, height: baseRef.current.h * zoom.s,
            transform: `translate(calc(-50% + ${zoom.x}px), calc(-50% + ${zoom.y}px))`
          } as CSSProperties : fit ? { width: fit.w, height: fit.h } : undefined}>
          <Thumb id={p.id} lqip={p.lqip} edits={p.edits} full sharp={zoom.s >= 2 ? ZOOM_SIZE : true} />
        </div>
      </div>
      {/* Săgețile nu mai stau pe poză (glisezi). Rămân pentru tastatură, mouse și cititorul de ecran. */}
      {index > 0 && zoom.s === 1 && <button className="lx-viewer-arrow prev" onClick={() => go(-1)} aria-label={tr('lx.viewer.prev')}>‹</button>}
      {index < list.length - 1 && zoom.s === 1 && <button className="lx-viewer-arrow next" onClick={() => go(1)} aria-label={tr('lx.viewer.next')}>›</button>}

      <header className="v38-vtop">
        <button className="v38-round" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={22} /></button>
        <span className="v38-vdate">{date}<small aria-live="polite">{index + 1} / {list.length}</small></span>
        <button className="v38-round" aria-expanded={details} onClick={() => setDetails(v => !v)} aria-label={tr(details ? 'lx.viewer.lessInfo' : 'lx.viewer.moreInfo')}><Icon name="more" size={22} /></button>
      </header>

      <div className="v38-vbottom">
        {(bestFix.length > 0 || twin) && (
          <div className="v38-vlinks">
            {bestFix.length > 0 && (
              <button disabled={bestBusy} onClick={() => void makeBestTake()}><Icon name="sparkle" size={16} /> {tr('lx.bestTake.hint', { count: bestFix.length })}</button>
            )}
            {/* „Mai e una mai reușită”: și o poți vedea (raportat: textul spunea că există, dar n-o arăta). */}
            {twin && (
              <button onClick={() => setComparing(true)}>
                <span className="lx-twin-mini"><Thumb id={twin.id} lqip={twin.lqip} edits={twin.edits} /></span>{tr('lx.twin.see')}
              </button>
            )}
          </div>
        )}
        <button className="v38-vwhy" onClick={() => setDetails(true)}>
          <span className={`v38-vstate ${state}`}>{state === 'waiting' && lead ? lead : tr(`lx.wall.state.${state}`)}</span>
          <span className="v38-vreason">{reason}</span>
        </button>
        <div className="v38-vacts">
          <button aria-pressed={p.status === 'rejected'} className="drop" onClick={() => decide(false)}><span><Icon name="x" size={28} /></span>{tr('lx.notToday')}</button>
          <button className="send" onClick={shield.share}><span><Icon name="share" size={22} /></span>{tr('lx.wall.share')}</button>
          <button aria-pressed={p.status === 'selected'} className="keep" onClick={() => decide(true)}><span><Icon name="heart" size={30} /></span>{tr('lx.keep')}</button>
        </div>
      </div>

      {notSo && <NotSoSheet photo={p} sentence={whyNow.sentence} onVerdict={decide} onClose={() => setNotSo(false)} />}
      {details && (
        <section className="v38-vsheet" aria-label={tr('lx.viewer.moreInfo')}
          onPointerDown={e => { sheetY.current = e.currentTarget.scrollTop <= 0 ? e.clientY : null; }}
          onPointerUp={e => { if (sheetY.current !== null && e.clientY - sheetY.current > 48) setDetails(false); sheetY.current = null; }}>
          <button className="v38-vhandle" data-back onClick={() => setDetails(false)} aria-expanded aria-label={tr('lx.viewer.lessInfo')}><i aria-hidden="true" /></button>
          <p className="v38-vfull">{whyNow.sentence}</p>
          <button type="button" className="v40-not-open" onClick={() => setNotSo(true)}>{tr('v40.alege.not.open')}</button>
          <div className="lx-chips">
            <span className={`lx-chip ${p.status === 'selected' ? 'good' : p.status === 'rejected' ? 'bad' : 'info'}`}>{tr(`lx.wall.state.${state}`)}</span>
            {/* Scorul brut („AI 57”) nu-i spune nimic unui om nou: doar în build-urile de test. */}
            {devUnlimitedAvailable && <span className="lx-chip info">AI {p.aiScore}</span>}
            {whyNow.chips.map(c => <span key={c.label} className={`lx-chip ${c.tone}`}>{c.label}</span>)}
          </div>
          {/* Cine e în poză, cu „Nu e X” la îndemână: o greșeală de persoană se repară pe loc. */}
          {p.personNames.length > 0 && (
            <div className="lx-viewer-people">
              {[...new Set(p.personNames)].map(n => <NotPerson key={n} name={n} photoId={p.id} />)}
            </div>
          )}
          <CloudLine id={p.id} />
          {/* Ce vede AI-ul în poză (Florence-2, pe telefon). Modelul scrie în engleză. */}
          {p.aiDescription && p.aiDescription.trim().length > 8 && (() => {
            // Tradusă în limba aplicației, când motorul de traducere a apucat s-o facă.
            const local = p.aiDescriptionTr && p.aiDescriptionLang === locale.slice(0, 2) ? p.aiDescriptionTr.trim() : '';
            return (
              <p className="lx-ai-caption"><Icon name="sparkle" size={14} /> <span><small>{tr(local ? 'lx.viewer.aiSeesLocal' : 'lx.viewer.aiSees')}</small> {local || p.aiDescription.trim()}</span></p>
            );
          })()}
          <div className="lx-more-grid">
            {onSimilar && toolBtn('similar', tr('lx.viewer.similarShort'), tr('v38.gal.viewer.similar'), () => onSimilar(p.id))}
            {bestFix.length > 0 && toolBtn('sparkle', tr('lx.bestTake.button'), tr('lx.more.d.bestTake'), () => void makeBestTake(), { disabled: bestBusy })}
            {livePhotoAvailable() && !!p.mediaUri && <button onClick={() => setTool('live')}><span><Icon name="live" /></span>{tr('lx.live.title')}<small>{tr('lx.more.d.live')}</small></button>}
            {canRephoto() && p.capturedAt !== undefined && Date.now() - p.capturedAt > 90 * 86_400_000 && toolBtn('target', tr('lx.rephoto.title'), tr('lx.more.d.rephoto'), () => setTool('rephoto'))}
            {burstIds.split(',').length >= 2 && toolBtn('check', tr('lx.vote.title'), tr('lx.more.d.vote'), () => setTool('vote'))}
            {/* Trei unelte diferite aveau același lacăt (trimite protejat, capsulă, privată):
                lacătul rămâne doar la „Privată”, care chiar încuie poza. */}
            {toolBtn('faces', tr('lx.shield.title'), tr('lx.more.d.shield'), shield.open)}
            {toolBtn('clock', tr('lx.capsule.button'), tr('lx.more.d.capsule'), () => setCapsuleOpen(true))}
            {burstFilmAvailable() && toolBtn('film', tr('lx.burstFilm.button'), tr('lx.more.d.burstFilm'), () => setFilmOpen(true))}
            {p.ocrText && p.ocrText.trim().length > 8 && toolBtn('copy', tr('lx.viewer.copyText'), tr('lx.more.d.copyText'),
              () => { void navigator.clipboard?.writeText(p.ocrText!.trim()).then(() => useStore.getState().setNotice(tr('lx.viewer.textCopied')), () => {}); })}
            {cloudAvailable() && toolBtn('pen', tr('lx.caption.button'), tr('lx.more.d.caption'), () => setWriting(true))}
            {toolBtn('lock', tr('lx.private.hide'), tr('lx.more.d.private'),
              () => void hidePhotos([p.id], tr).then(done => { if (done) { if (list.length <= 1) onClose(); else onIndex(Math.min(index, list.length - 2)); } }))}
            {/* Ștergerea unei singure poze, oricare ar fi (cerut: „să poți șterge și individual”).
                Trece prin confirmarea Android și ajunge în coș; renunțat, poza rămâne neatinsă.
                Statusul nu se mai schimbă înainte: „Nu păstrez” pus doar ca să treacă la ștergere
                învăța motorul că poza nu-ți place, chiar dacă renunțai (și pierdea „hotărâtă de AI”). */}
            {p.mediaUri && toolBtn('trash', tr('lx.viewer.deleteShort'), tr('lx.more.d.delete'), () => void deleteRejectedPhotos([p.id], { includeAside: true, anyStatus: true }).then(r => {
              if (!r.deleted) return;
              if (list.length <= 1) onClose(); else onIndex(Math.min(index, list.length - 2));
              // Ai șters o captură: mai sunt altele la fel? Spus o dată, cu unde le găsești (ca Google, după ștergeri manuale).
              if (p.aside) {
                const more = useStore.getState().photos.filter(x => x.aside === p.aside && x.id !== p.id && x.mediaUri).length;
                if (more >= 3) useStore.getState().setNotice(tr('lx.viewer.moreLikeThis', { count: more }));
              }
            }), { danger: true })}
          </div>
        </section>
      )}
      {comparing && twin && <TwinCompare photo={p} twin={twin} onClose={() => setComparing(false)} />}
      {writing && <CaptionSheet photo={p} onClose={() => setWriting(false)} />}
      {tool === 'live' && <LivePhotoSheet photoId={id} onClose={() => setTool(null)} />}
      {tool === 'rephoto' && <RephotoSheet photoId={id} takenAt={p.capturedAt} onClose={() => setTool(null)} />}
      {tool === 'vote' && <FamilyVote ids={burstIds.split(',')} onClose={() => setTool(null)} />}
      {shield.sheet}
      {capsuleOpen && <CapsuleCreator initialIds={[id]} onClose={() => setCapsuleOpen(false)} />}
      {filmOpen && <FilmCreator startId={id} initialIds={burstIds ? burstIds.split(',') : [id]} onClose={() => setFilmOpen(false)} />}
    </div>,
    document.body
  );
}

/**
 * Bara selecției multiple, deasupra barei de jos: câte poze, Trimite, Colaj, Reel.
 */
function SelectionBar() {
  const tr = useTr();
  const ids = useSelection(s => s.ids);
  const active = useSelection(s => s.active);
  const clear = useSelection(s => s.clear);
  const photos = useLxPhotos();
  const [sheet, setSheet] = useState<'collage' | 'reel' | null>(null);
  const paneActive = useContext(PaneActive);
  // Altă filă: selecția nu rămâne agățată.
  useEffect(() => { if (!paneActive) clear(); }, [paneActive, clear]);
  useEffect(() => () => clear(), [clear]);
  if (!active && !sheet) return null;
  const chosen = ids.map(id => photos.find(p => p.id === id)).filter((p): p is PhotoView => !!p);
  // Învață „păstrez” doar din pozele care chiar au plecat; după trimitere, selecția se închide.
  const send = () => { void useStore.getState().exportSelection('apps', ids).then(n => { if (n) { void learnFromShare(chosen); clear(); } }); };
  return (
    <>
      {active && createPortal(
        <div className="lx lx-select-bar rc" role="toolbar" aria-label={tr('lx.select.count', { count: ids.length })}>
          <button className="lx-select-x" onClick={clear} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
          <b>{tr('lx.select.count', { count: ids.length })}</b>
          <button onClick={send}><Icon name="share" size={18} />{tr('lx.select.send')}</button>
          <button disabled={ids.length < 3} onClick={() => setSheet('collage')}><Icon name="collage" size={18} />{tr('lx.select.collage')}</button>
          <button disabled={ids.length < 2} onClick={() => setSheet('reel')}><Icon name="film" size={18} />{tr('lx.select.reel')}</button>
        </div>,
        document.body
      )}
      {sheet === 'collage' && <CollageSheet photos={chosen} title={tr('lx.collage.title')} subtitle="" onClose={() => { setSheet(null); clear(); }} />}
      {sheet === 'reel' && chosen.length > 0 && <FilmCreator startId={chosen[0].id} initialIds={chosen.map(p => p.id)} initialTransition="fade" preset="reel" onClose={() => { setSheet(null); clear(); }} />}
    </>
  );
}

/**
 * Doar în APK-ul de test (niciodată în magazin): de ce apare fiecare poză la căutare —
 * câmpul și cuvântul găsit, plus ce vede CLIP (pisică, câine, frazele de scenă).
 */
function SearchDiag({ list, query }: { list: readonly PhotoView[]; query: string }) {
  const [rows, setRows] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    void Promise.all(list.slice(0, 8).map(async (p, k) => {
      const a = await db.analyses.get(p.id).catch(() => undefined);
      const e = a?.clipEmbedding;
      let clip = 'fără CLIP';
      if (e?.length === 512) {
        const z = Object.fromEntries(zeroShot(e).map(r => [r.key, r.p]));
        clip = `pis ${z.cat.toFixed(2)} câi ${z.dog.toFixed(2)} scenă ${catOverDog(e) > 0 ? '+' : ''}${(catOverDog(e) * 100).toFixed(1)}`;
      }
      return `${k + 1}. ${matchReason(p, query) ?? 'după cum arată'} · ${clip} · [${(p.sceneTags ?? []).slice(0, 6).join(',')}]`;
    })).then(r => { if (alive) setRows(r); });
    return () => { alive = false; };
  }, [list, query]);
  return <div className="lx-hint" style={{ fontSize: 11, whiteSpace: 'pre-wrap' }}>🔧 {rows.join('\n')}</div>;
}
