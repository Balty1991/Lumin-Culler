import { useHoldAnalysis } from './useHoldAnalysis';
import { recordTwinDecision } from './twin';
import { SELECT_THRESHOLD, REJECT_THRESHOLD } from '../core/scoreThresholds';
import { memo, startTransition, useCallback, useContext, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { canVoiceSearch, haptic, hdrViewOn, isUltraHdr, setHdrMode, voiceSearch } from '../core/device';
import { useLx } from './lxStore';
import { WHEN, type When } from './galleryWhen';
import { closeWithTransition, openWithTransition } from './viewTransition';
import { PaneActive, PhotoRange, useLxPhotos } from './useLxPhotos';
import { flushSync } from 'react-dom';
import { createPortal } from 'react-dom';
import { useStore, type PhotoView } from '../state/store';
import { photoTime } from './days';
import { monthLabel } from './format';
import { monthStart } from './coverage';
import { reasonsFor } from './reasons';
import { personalWhyFull, useWhyContext } from './why';
import { TwinCompare, betterTwin } from './TwinCompare';
import { learnFromOpen, learnFromShare } from './signals';
import { findVisuallySimilar } from './visualSimilar';
import { folderCounts, inFolder, SMART_FOLDERS, type SmartFolder } from './smartFolders';
import { hidePhotos } from './PrivatePhotos';
import { CaptionSheet, CloudLine } from './CloudParts';
import { cloudAvailable, cloudConcepts, cloudEnabled, cloudSearchText, readVerdicts } from './cloud';
import { translateSceneTag } from '../core/sceneTagLabels';
import { useLxActions, useTr } from './context';
import { Thumb } from './Thumb';
import { isLabelQuery, isTextOnlyMatch, matchReason, searchPhotos } from './textSearch';
import { devUnlimitedAvailable } from '../core/entitlement';
import { catOverDog, zeroShot } from '../core/clip/clipEngine';
import { clipSearch } from '../core/clip/clipSearch';
import { db } from '../core/db';
import { findSimilarPhotos } from '../core/similarPhotos';
import { Icon } from './icons';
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
import { intlTag, baseLocale } from '../i18n';
import { selectBlinks, selectBlurry } from '../state/batchOps';

/**
 * Alegerea din vizualizator intră și ea în „Aleg ca tine în X%”: părerea AI-ului e luată înainte
 * (statusul pus de el sau, la cele nehotărâte, scorul față de mijloc). Doar prima decizie a omului.
 */
function noteTwin(p: { status: string; aiScore: number; aiDecided?: boolean; faceCount?: number }, keep: boolean): void {
  if (p.aiDecided === false) return;
  const aiKeep = p.status === 'selected' ? true : p.status === 'rejected' ? false : p.aiScore >= (SELECT_THRESHOLD + REJECT_THRESHOLD) / 2;
  recordTwinDecision(aiKeep, keep, { firm: p.status === 'selected' || p.status === 'rejected', people: (p.faceCount ?? 0) > 0 });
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
const GAP = 6;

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
    if (need === 0) {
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
function WallEmpty({ query, filter, hasPhotos, searching }: { query: string; filter: Filter; hasPhotos: boolean; searching?: boolean }) {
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
        <small className="lx-wall-empty-private">🔒 {tr('lx.privacy.stays')}</small>
      </div>
    );
  }
  if (query) {
    // Căutarea vizuală n-a răspuns încă: „Nimic pentru …” ar fi o minciună de o
    // secundă — exact secunda în care căutătorul renunță.
    if (searching) {
      return (
        <div className="lx-empty-card lx-wall-empty">
          <b>{tr('lx.search.looking', { query })}</b>
          <p>{tr('lx.search.lookingSub')}</p>
        </div>
      );
    }
    return (
      <div className="lx-empty-card lx-wall-empty">
        <b>{tr('lx.search.noneTitle', { query })}</b>
        <p>{tr('lx.search.noneSub')}</p>
      </div>
    );
  }
  const key = filter === 'blinks' || filter === 'blurry' ? 'lx.wall.kindEmpty'
    : filter === 'kept' ? 'lx.wall.emptyKept'
    : filter === 'waiting' ? 'lx.wall.emptyWaiting'
    : filter === 'notToday' ? 'lx.wall.emptyNotToday'
    : 'lx.wall.empty';
  return <p className="lx-empty">{tr(key)}</p>;
}

export function GalleryWall({ toolbar, onAdd, when, setWhen }: {
  toolbar?: ReactNode;
  /** „+” din antet: adaugă poze. Antetul stă pe un singur rând (redesign v4). */
  onAdd?: () => void;
  /** Perioada (filtrul de dată), pentru foaia Filtre. */
  when?: When;
  setWhen?: (w: When) => void;
}) {
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const tr = useTr();
  const [filter, setFilter] = useState<Filter>('all');
  const [shown, setShown] = useState(PAGE);
  const [viewer, setViewer] = useState<{ index: number; origin: DOMRect | null } | null>(null);
  const [tunnel, setTunnel] = useState(false);
  const [query, setQuery] = useState('');
  const [withDocs, setWithDocs] = useState(false);
  const docCount = useRef(0);
  const visualCount = useRef(0);
  useEffect(() => { setWithDocs(false); }, [query]);
  /** Dosarul inteligent deschis („Mașina”, „Mâncare”…), din etichetele pozelor. */
  const [folder, setFolder] = useState<SmartFolder | null>(null);
  /** Ce a înțeles AI-ul online din căutare, când pe telefon nu s-a găsit nimic („tort” → cake). */
  const [aiTerms, setAiTerms] = useState<{ q: string; terms: string[] } | null>(null);
  /** „Asemănătoare”: poza de plecare și cele care seamănă cu ea (după ce se vede, nu după dată). */
  const [similar, setSimilar] = useState<{ source: string; ids: string[] } | null>(null);
  /** Ce se VEDE în poze (CLIP, pe telefon), pentru cuvintele căutării: „copii la mare la apus”. */
  const [visual, setVisual] = useState<{ q: string; ids: string[] } | null>(null);
  /** Căutarea vizuală (CLIP) încă rulează pentru textul curent: starea goală nu are
   * voie să spună „Nimic” cât răspunsul ei n-a venit (450 ms pauză + inferență). */
  const [visualBusy, setVisualBusy] = useState(false);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) { setVisual(null); setVisualBusy(false); return; }
    let alive = true;
    setVisualBusy(true);
    const timer = window.setTimeout(() => {
      void clipSearch(q).then(ids => { if (alive) setVisual({ q, ids }); })
        .finally(() => { if (alive) setVisualBusy(false); });
    }, 450);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [query]);
  const [density, setDensityState] = useState<Density>(readDensity);
  const [wallMore, setWallMore] = useState(false);
  const setNotice = useStore(s => s.setNotice);
  const sentinel = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  // La revenirea în tab, încă o măsurare (lățimea era 0 cât a stat ascuns).
  const paneActive = useContext(PaneActive);
  const [cell, setCell] = useState(() => Math.max(40, (Math.min(window.innerWidth, 720) - 32 - GAP * (density - 1)) / density));

  // Căutarea rulează pe valoarea amânată: tastarea rămâne fluidă pe 1.600+ poze.
  const searchQuery = useDeferredValue(query);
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
    if (searchQuery.trim()) {
      // Și ce a văzut Lumi Cloud în poză (descriere + etichete), unde există.
      const verdicts = readVerdicts();
      const searchable = photos.map(p => (verdicts[p.id] ? { ...p, aiDescription: `${p.aiDescription ?? ''} ${cloudSearchText(p.id, verdicts)}` } : p));
      const all = searchPhotos(searchable, searchQuery);
      // Pozele întâi; documentele și potrivirile doar din textul citit, separat, la cerere.
      const docs = all.filter(p => isTextOnlyMatch(p, searchQuery));
      const found = docs.length && docs.length < all.length && !withDocs ? all.filter(p => !docs.includes(p)) : all;
      docCount.current = docs.length < all.length ? docs.length : 0;
      // Pe luni, cele mai noi întâi: galeria grupează pe luni, iar ordinea după scor
      // făcea aceeași lună să apară de două ori (auditul).
      const byText = [...found].sort((a, b) => photoTime(b) - photoTime(a));
      // Apoi ce se vede în poze, în ordinea potrivirii, fără documente și fără dubluri.
      if (visual?.q === searchQuery.trim() && visual.ids.length && !(byText.length && isLabelQuery(searchQuery))) {
        const have = new Set(byText.map(p => p.id));
        const byId = new Map(searchable.map(p => [p.id, p]));
        const seen = visual.ids.map(id => byId.get(id)).filter((p): p is PhotoView => !!p && !have.has(p.id) && (withDocs || !p.aside));
        visualCount.current = seen.length;
        // Toate după dată: altfel galeria (grupată pe luni) arăta aceeași lună de mai multe ori (raportat).
        return [...byText, ...seen].sort((a, b) => photoTime(b) - photoTime(a));
      }
      visualCount.current = 0;
      if (found.length || aiTerms?.q !== searchQuery.trim()) return byText;
      const seen = new Set<string>();
      return aiTerms.terms.flatMap(t => searchPhotos(searchable, t)).filter(p => !seen.has(p.id) && !!seen.add(p.id));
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
  }, [photos, filter, searchQuery, similar, aiTerms, folder, withDocs, visual]);
  const folders = useMemo(() => folderCounts(photos), [photos]);
  const issues = useMemo(() => {
    const base = photos.filter(p => !p.aside);
    return { blinks: selectBlinks(base).length, blurry: selectBlurry(base).length };
  }, [photos]);
  const reveal = useReveal();
  // Nimic găsit pe telefon: întreabă AI-ul online ce înseamnă căutarea, în etichetele pe care le avem.
  const nothingFound = !!query.trim() && !similar && list.length === 0;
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

  // Gruparea pe luni a părții arătate: memorată pe (listă, shown) — înainte se
  // refăcea la orice randare (și randări sunt și la o simplă deschidere de meniu),
  // peste tot ce fusese adus de derulare, mii de poze spre coada galeriei.
  const months = useMemo(() => {
    const out: { start: number; items: { p: PhotoView; i: number }[] }[] = [];
    list.slice(0, shown).forEach((p, i) => {
      const m = monthStart(photoTime(p));
      const last = out[out.length - 1];
      if (last && last.start === m) last.items.push({ p, i });
      else out.push({ start: m, items: [{ p, i }] });
    });
    return out;
  }, [list, shown]);
  // Toate lunile din listă, nu doar cele încărcate — pentru bara de timp.
  const allMonths = useMemo(() => {
    const out: number[] = [];
    for (const p of list) { const m = monthStart(photoTime(p)); if (out[out.length - 1] !== m) out.push(m); }
    return out;
  }, [list]);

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
  const open = (i: number, el: HTMLElement) => openWithTransition(() => setViewer({ index: i, origin: el.getBoundingClientRect() }));
  // Aceeași referință pentru toate dalele: o dală se redesenează doar când se schimbă poza ei.
  const openRef = useRef(open);
  openRef.current = open;
  const plain = !query.trim() && !similar;
  const [focused, setFocused] = useState(false);
  // Redesign v4: căutarea și filtrele stau în antet, ca iconițe; câmpul de
  // căutare și foaia de filtre se deschid la atingere, nu stau înșirate.
  const [searchOpen, setSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => {
    if (searchOpen) searchInput.current?.focus();
  }, [searchOpen]);
  // Mărimea grilei se alege din meniul „⋯" al filelor (DaysScreen) — același
  // tipar de eveniment ca Galeria 3D.
  useEffect(() => {
    const onDensity = (e: Event) => {
      const d = (e as CustomEvent<number>).detail;
      if (d >= 2 && d <= 5) setDensity(d as Density);
    };
    window.addEventListener('cherrypic-density', onDensity);
    return () => window.removeEventListener('cherrypic-density', onDensity);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [density]);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchFocus = useLx(s => s.searchFocus);
  useEffect(() => { if (searchFocus) searchInput.current?.focus(); }, [searchFocus]);
  // Căutare vocală: „poze cu Maria la mare”, spus în loc de scris.
  const dictate = async () => {
    haptic('tick');
    const text = await voiceSearch(intlTag(locale), tr('lx.search.voicePrompt'));
    if (text) { setSimilar(null); setQuery(text); }
  };
  // Sugestii de căutare din oamenii tăi: cei mai des văzuți și perechea cea mai des împreună („Ami și mama”).
  const peopleIdeas = useMemo(() => {
    const one = new Map<string, number>();
    const two = new Map<string, number>();
    for (const p of photos) {
      const names = [...new Set(p.personNames)].sort();
      for (const n of names) one.set(n, (one.get(n) ?? 0) + 1);
      for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
        const k = `${names[i]}\u0000${names[j]}`;
        two.set(k, (two.get(k) ?? 0) + 1);
      }
    }
    const top = [...one.entries()].filter(e => e[1] >= 2).sort((a, b) => b[1] - a[1]).slice(0, 4).map(e => e[0]);
    const pairs = [...two.entries()].filter(e => e[1] >= 2).sort((a, b) => b[1] - a[1]).slice(0, 2)
      .map(e => e[0].split('\u0000').join(locale === 'en' ? ' and ' : ' și '));
    return [...pairs, ...top];
  }, [photos, locale]);

  return (
    <div className="lx-wall-wrap" ref={wrap} onTouchStart={e => onTouchStart(e.nativeEvent)} onTouchMove={e => onTouchMove(e.nativeEvent)} onTouchEnd={onTouchEnd}
      style={{ ['--cols' as string]: density, ['--cell' as string]: `${cell}px`, ['--gap' as string]: `${GAP}px` }}>
      {/* Redesign v4 (schița r3 aprobată): antet pe un rând — titlu + căutare,
          filtre, adăugare. Câmpul de căutare apare la atingerea lupei. */}
      <div className="lx-gal-head">
        <h1 className="lx-h1">{tr('lx.nav.days')}</h1>
        <div className="lx-gal-head-actions">
          <button className="lx-icon-btn" onClick={() => setSearchOpen(o => !o)} aria-label={tr('lx.search.placeholder')} aria-expanded={searchOpen}>⌕</button>
          <button className="lx-icon-btn" onClick={() => setFiltersOpen(true)} aria-label={tr('lx.gallery.filters')}>⧩</button>
          {onAdd && <button className="lx-icon-btn" onClick={onAdd} aria-label={tr('lx.addPhotos')}>+</button>}
        </div>
      </div>
      {(searchOpen || query) && (
      <div className="lx-search-row">
      <label className="lx-search">
        <span aria-hidden="true">⌕</span>
        <input ref={searchInput} type="search" value={query} onFocus={() => setFocused(true)} onBlur={() => window.setTimeout(() => setFocused(false), 150)} onChange={e => { setSimilar(null); setQuery(e.target.value); }} placeholder={tr('lx.search.placeholder')} aria-label={tr('lx.search.placeholder')} />
        {query && <button onClick={() => setQuery('')} aria-label={tr('lx.close')}>✕</button>}
        {!query && canVoiceSearch() && (
          <button className="lx-mic" onClick={e => { e.preventDefault(); void dictate(); }} aria-label={tr('lx.search.voice')}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>
          </button>
        )}
      </label>
      </div>
      )}
      {toolbar}
      {!query.trim() && !similar && folder && (
        <div className="lx-chips">
          <button className="lx-chip-btn on" onClick={() => setFolder(null)}>✕ {folder.emoji} {tr(`lx.folder.${folder.id}`)} <b>{list.length}</b></button>
        </div>
      )}
      {focused && !query.trim() && peopleIdeas.length > 0 && (
        <div className="lx-chips lx-search-ideas">
          {peopleIdeas.map(n => <button key={n} className="lx-chip-btn" onMouseDown={e => e.preventDefault()} onClick={() => { setSimilar(null); setQuery(n); }}>{n}</button>)}
        </div>
      )}
      {query.trim() && list.length > 0 && (
        <p className="lx-hint lx-search-count">
          {tr('lx.search.results', { count: list.length })}
          {docCount.current > 0 && (
            <button className="lx-link" onClick={() => setWithDocs(v => !v)}>
              {withDocs ? tr('lx.search.hideDocs') : tr('lx.search.showDocs', { count: docCount.current })}
            </button>
          )}
        </p>
      )}
      {query.trim() && devUnlimitedAvailable && list.length > 0 && <SearchDiag list={list} query={query} />}
      {query.trim() && visualCount.current > 0 && (
        <p className="lx-hint">👁 {tr('lx.search.visual', { count: visualCount.current })}</p>
      )}
      {query.trim() && aiTerms?.q === query.trim() && aiTerms.terms.length > 0 && list.length > 0 && (
        <p className="lx-hint">☁ {tr('lx.search.ai', { terms: aiTerms.terms.map(t => translateSceneTag(t, baseLocale(locale))).join(', ') })}</p>
      )}
      {similar && (
        <div className="lx-similar-head">
          <span>{tr('lx.similar.title', { count: list.length - 1 })}</span>
          <button className="lx-chip-btn on" onClick={() => setSimilar(null)}>✕ {tr('lx.similar.clear')}</button>
        </div>
      )}
      {/* Redesign v4: în loc de rândul de stare + rândul de unelte, o singură
          linie de atenționare când sunt poze nedecise; starea și conținutul
          se aleg din foaia Filtre (antet). Filtrul activ rămâne vizibil. */}
      {plain && filter === 'all' && !folder && counts.waiting > 0 && (
        <button className="lx-notice" onClick={() => withTransition(() => setFilter('waiting'))}>
          {/* Schița r3: numărul îngroșat, restul textului simplu. */}
          {counts.waiting === 1
            ? <span>{tr('lx.gallery.undecided.one')}</span>
            : <span><b>{counts.waiting}</b> {tr('lx.gallery.undecidedText')}</span>}
          <span className="lx-notice-go">{tr('lx.gallery.sortGo')} ›</span>
        </button>
      )}
      {plain && filter !== 'all' && (
        <div className="lx-chips">
          <button className="lx-chip-btn on" onClick={() => withTransition(() => setFilter('all'))}>✕ {tr(`lx.wall.${filter}`)} <b>{list.length}</b></button>
        </div>
      )}
      {/* Foaia Filtre (redesign v4, schița r3): starea, conținutul și perioada
          într-un singur loc, cu numere — în loc de trei rânduri de cipuri. */}
      {filtersOpen && (
        <div className="lx-more-backdrop" onClick={() => setFiltersOpen(false)}>
          <div className="lx-more-panel lx-filter-sheet" role="dialog" aria-label={tr('lx.gallery.filters')} onClick={e => e.stopPropagation()}>
            {/* Mânerul foii, ca în schița r3. */}
            <span className="lx-grab" aria-hidden="true" />
            <h2 className="lx-filter-title">{tr('lx.gallery.filters')}</h2>
            <span className="lx-eyebrow">{tr('lx.gallery.state')}</span>
            {(['all', 'kept', 'waiting', 'notToday'] as Filter[]).map(f => (
              <button key={f} className="lx-filter-row" onClick={() => withTransition(() => setFilter(f))}>
                {/* Schița r3 spune „Toate pozele", nu „Toate" (cheia veche rămâne pentru cipul de filtru). */}
                <span>{tr(f === 'all' ? 'lx.gallery.allPhotos' : `lx.wall.${f}`)}</span>
                <span className="lx-filter-n">{counts[f]}</span>
                <span className={filter === f ? 'lx-radio on' : 'lx-radio'} aria-hidden="true" />
              </button>
            ))}
            <span className="lx-eyebrow">{tr('lx.gallery.content')}</span>
            {issues.blurry > 0 && (
              <button className="lx-filter-row" onClick={() => withTransition(() => setFilter(f => f === 'blurry' ? 'all' : 'blurry'))}>
                <span>{tr('lx.wall.blurry')}</span>
                <span className="lx-filter-n">{issues.blurry}</span>
                <span className={filter === 'blurry' ? 'lx-check on' : 'lx-check'} aria-hidden="true">{filter === 'blurry' ? '✓' : ''}</span>
              </button>
            )}
            {issues.blinks > 0 && (
              <button className="lx-filter-row" onClick={() => withTransition(() => setFilter(f => f === 'blinks' ? 'all' : 'blinks'))}>
                <span>{tr('lx.wall.blinks')}</span>
                <span className="lx-filter-n">{issues.blinks}</span>
                <span className={filter === 'blinks' ? 'lx-check on' : 'lx-check'} aria-hidden="true">{filter === 'blinks' ? '✓' : ''}</span>
              </button>
            )}
            {SMART_FOLDERS.filter(f => !f.aside && (folders.get(f.id) ?? 0) >= 3).map(f => (
              <button key={f.id} className="lx-filter-row" onClick={() => { setFolder(f); setFiltersOpen(false); }}>
                {/* Schița r3: „Animale de companie", nu „Animale" (doar în foaia Filtre). */}
                <span>{f.emoji} {tr(f.id === 'pets' ? 'lx.gallery.folderPets' : `lx.folder.${f.id}`)}</span>
                <span className="lx-filter-n">{folders.get(f.id)}</span>
                <span className="lx-filter-chev" aria-hidden="true">›</span>
              </button>
            ))}
            {when && setWhen && (
              <>
                <span className="lx-eyebrow">{tr('lx.gallery.period')}</span>
                {WHEN.map(w => (
                  <button key={w} className="lx-filter-row" onClick={() => setWhen(w)}>
                    <span>{tr(`lx.aside.when.${w}`)}</span>
                    <span className={when === w ? 'lx-radio on' : 'lx-radio'} aria-hidden="true" />
                  </button>
                ))}
              </>
            )}
            <button className="lx-btn primary wide" style={{ marginTop: 16 }} onClick={() => setFiltersOpen(false)}>
              {tr(list.length === 1 ? 'lx.gallery.showCount.one' : 'lx.gallery.showCount', { count: list.length })}
            </button>
          </div>
        </div>
      )}
      {/* Redesign v4: rândul „Capturi și documente" și rândul de unelte
          (neclare, ochi închiși, dosare) au plecat în foaia Filtre și în
          meniul „⋯" al filelor — în față rămân doar pozele. */}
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
      {list.length === 0 && <WallEmpty query={plain ? '' : query.trim()} filter={filter} hasPhotos={photos.length > 0} searching={visualBusy} />}
      {months.map(m => {
        // Coperta lunii: doar dintre pozele păstrate, cu oamenii înaintea obiectelor
        // (raportat: „cea mai bună din lună” era un fierbător, într-o lună cu 0 păstrate).
        const hero = m.items.filter(x => x.p.status === 'selected' && !x.p.aside).sort((a, b) =>
          Number((b.p.faceCount ?? 0) > 0) - Number((a.p.faceCount ?? 0) > 0) || b.p.aiScore - a.p.aiScore)[0];
        const rest = plain && density <= 3 ? m.items.filter(x => x !== hero) : m.items;
        const spans = computeSpans(rest.map(x => x.p), density);
        const kept = m.items.filter(x => x.p.status === 'selected').length;
        return (
          <section key={m.start} className="lx-wall-month" data-month={m.start}>
            <h3 className="lx-wall-head">
              <span>{monthLabel(m.start, locale)}</span>
              <small>{tr('lx.wall.monthMeta', { count: m.items.length, kept })}</small>
            </h3>
            {plain && density <= 3 && hero && (
              <button className={`lx-hero-tile${revealed.has(`h${m.start}`) ? ' in' : ''}`} data-reveal-id={`h${m.start}`} ref={reveal} onClick={e => open(hero.i, e.currentTarget)}>
                <span className="lx-hero-media"><Thumb id={hero.p.id} lqip={hero.p.lqip} edits={hero.p.edits} full /></span>
                <span className="lx-hero-shade" />
                <span className="lx-hero-caption">
                  {/* Redesign calm (valul 3): cip întunecat translucid + punct violet,
                      nu pastila cu gradientul mărcii (raportat din filmare: „haos"). */}
                  <span className="lx-hero-badge"><span className="lx-hero-dot" aria-hidden="true" />{tr('lx.wall.best')}</span>
                  {/* Luna e deja în titlul secțiunii; aici ziua pozei (nu același titlu de două ori). */}
                  <b>{new Date(photoTime(hero.p)).toLocaleDateString(intlTag(locale), { weekday: 'long', day: 'numeric', month: 'long' })}</b>
                  <span>{reasonsFor(hero.p).filter(r => r.tone === 'good').map(r => tr(r.key)).join(' · ') || tr('lx.reason.best')}</span>
                </span>
              </button>
            )}
            <div className={`lx-bento d${density}`}>
              {rest.map(({ p, i }, k) => (
                <Tile key={p.id} p={p} index={i} span={spans[k]} delay={(k % 8) * 45}
                  sharp={sizeFor(cell * (spans[k] === 'big' ? 2 : 1))} reveal={reveal} onOpen={openRef} />
              ))}
            </div>
          </section>
        );
      })}
      <SelectionBar />
      <div ref={sentinel} aria-hidden="true" style={{ height: 1 }} />
      {allMonths.length > 2 && <TimeRail months={allMonths} locale={locale} onPick={start => {
        // Lunile încă neîncărcate: încarcă până la ea, apoi sari.
        const need = list.findIndex(p => monthStart(photoTime(p)) === start);
        if (need >= shown) setShown(Math.min(list.length, need + PAGE));
        requestAnimationFrame(() => document.querySelector(`[data-month="${start}"]`)?.scrollIntoView({ block: 'start' }));
      }} />}
      {tunnel && <Tunnel3D list={list} onOpen={i => setViewer({ index: i, origin: null })} onClose={() => setTunnel(false)} />}
      {viewer !== null && list[viewer.index] && (
        <Viewer list={list} index={viewer.index} origin={viewer.origin}
          onIndex={i => setViewer({ index: i, origin: null })} onClose={() => (tunnel ? setViewer(null) : closeWithTransition(() => setViewer(null), list[viewer.index]?.id))} onSimilar={id => void showSimilar(id)} />
      )}
    </div>
  );
}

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
      {p.status === 'selected' && <span className="lx-tile-star">★</span>}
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
/** Panoul de sub poză: rămâne cum l-a lăsat omul, de la o poză la alta. */
let viewerDetailsOpen = false;

export function Viewer({ list, index, onIndex, onClose, onSimilar }: {
  list: PhotoView[];
  index: number;
  /** De unde vine poza (dala din grilă). Păstrat pentru apelanți; apariția nu mai scalează. */
  origin?: DOMRect | null;
  onIndex: (i: number) => void;
  onClose: () => void;
  /** „Asemănătoare” — doar unde există o listă în care să le arătăm. */
  onSimilar?: (id: string) => void;
}) {
  // Cât te uiți la o poză, citirea galeriei așteaptă: poza clară vine imediat, nu după rând
  // (văzut într-o înregistrare: ecran gol câteva secunde la deschidere, în timpul citirii).
  useHoldAnalysis();
  const [writing, setWriting] = useState(false);
  const [more, setMore] = useState(false);
  // „Vinde”: poza produsului pe fundal alb, gata pentru Vinted/OLX (doar unde decupajul rulează pe telefon).
  const [comparing, setComparing] = useState(false);
  const tr = useTr();
  const why = useWhyContext();
  const locale = useStore(s => s.locale);
  const setStatus = useStore(s => s.setStatus);
  const exportSelection = useStore(s => s.exportSelection);
  const deleteRejectedPhotos = useStore(s => s.deleteRejectedPhotos);
  // Doar poza asta din magazin: viewerul nu se redesenează la orice altă schimbare.
  const id = list[index].id;
  const p = useStore(s => s.photos.find(x => x.id === id)) ?? list[index];
  useEffect(() => { setMore(false); }, [id]);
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
  const [details, setDetails] = useState(viewerDetailsOpen);
  const sheetY = useRef<number | null>(null);
  const toggleDetails = (v: boolean) => { viewerDetailsOpen = v; setDetails(v); };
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
  const whyNow = useMemo(() => personalWhyFull(p, why, tr, twin), [p, why, tr, twin]);
  const start = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);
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

  const photoRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoomRaw] = useState<{ s: number; x: number; y: number }>({ s: 1, x: 0, y: 0 });
  const stageRef = useRef<HTMLDivElement>(null);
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
        if (r) baseRef.current = { w: r.width, h: r.height };
      }
      const st = stageRef.current?.getBoundingClientRect();
      const mx = Math.max(0, (baseRef.current.w * z.s - (st?.width ?? 0)) / 2);
      const my = Math.max(0, (baseRef.current.h * z.s - (st?.height ?? 0)) / 2);
      return { s: z.s, x: Math.max(-mx, Math.min(mx, z.x)), y: Math.max(-my, Math.min(my, z.y)) };
    });
  };
  const lastTap = useRef(0);

  // Zborul din grilă: poza pleacă din dala atinsă și crește până la locul ei.
  // Web Animations, fără „fill”: la final rămâne starea normală din CSS, deci
  // nimic nu poate rămâne blocat pe jumătate (cum rămânea pe unele telefoane).
  useLayoutEffect(() => {
    const el = photoRef.current;
    const root = rootRef.current;
    if (!root || typeof root.animate !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    root.querySelector('.lx-viewer-bg')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
    root.querySelector('.lx-viewer-info')?.animate(
      [{ transform: 'translateY(60px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 480, delay: 120, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
    // Poza apare (opacitate + o mică ridicare), FĂRĂ scalare: o animație de
    // mărire îl lăsa pe telefon desenat la mărimea mică de la început — poza
    // ieșea neclară sau pe bucăți (raportat).
    if (!el) return;
    el.animate([{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.9,.25,1)' });
  }, []);
  useEffect(() => { setZoom({ s: 1, x: 0, y: 0 }); learnFromOpen(p); }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Cât e deschisă poza mare, galeria din spate nu se mai desenează: memoria
  // grafică rămâne pentru poza mare (altfel apărea neclară sau pe bucăți).
  useEffect(() => {
    document.body.classList.add('lx-viewer-open');
    return () => document.body.classList.remove('lx-viewer-open');
  }, []);
  // Pregătește din timp poza clară de dinainte și de după: glisarea nu mai așteaptă.
  useEffect(() => {
    for (const k of [index + 1, index - 1, index + 2]) if (list[k]) void sharpUrl(list[k].id, SCREEN_SIZE);
  }, [index, list]);

  /** Mută poza direct (fără redesenare React la fiecare mișcare a degetului). */
  const place = (dx: number, dy: number, animate = false) => {
    const el = photoRef.current;
    if (!el) return;
    el.style.transition = animate ? 'transform .28s cubic-bezier(.2,.9,.25,1)' : 'none';
    const down = Math.max(0, dy);
    el.style.transform = dx || dy ? `translate3d(${dx}px, ${down}px, 0) scale(${1 - down / 1600})` : '';
    rootRef.current?.style.setProperty('--fade', `${Math.max(0.35, 1 - down / 400)}`);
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
    if (pointers.current.size === 2) {
      pinch.current = { d: spread(), s: zoom.s };
      start.current = null;
      if (zoom.s <= 1) place(0, 0);
      return;
    }
    // Dublă atingere: mărește de 2,5× acolo unde ai atins (sau revine).
    const now = Date.now();
    if (now - lastTap.current < 280) {
      lastTap.current = 0;
      const r = photoRef.current?.getBoundingClientRect();
      if (zoom.s > 1 || !r) setZoom({ s: 1, x: 0, y: 0 });
      else setZoom({ s: 2.5, x: (r.left + r.width / 2 - e.clientX) * 1.5, y: (r.top + r.height / 2 - e.clientY) * 1.5 });
      start.current = null;
      return;
    }
    lastTap.current = now;
    start.current = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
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
      const dx = e.clientX - start.current.x, dy = e.clientY - start.current.y;
      start.current = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
      if (photoRef.current) photoRef.current.style.transition = 'none'; // poza urmează degetul, fără întârziere
      setZoom(z => ({ ...z, x: z.x + dx, y: z.y + dy }));
      return;
    }
    const g = start.current;
    g.dx = e.clientX - g.x;
    g.dy = e.clientY - g.y;
    place(g.dx, g.dy);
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
    if (zoom.s > 1) return;
    if (g.dy > 120 && Math.abs(g.dy) > Math.abs(g.dx)) { onClose(); return; }
    const step = g.dx < -60 ? 1 : g.dx > 60 ? -1 : 0;
    if (step && list[index + step]) { place(0, 0); go(step); return; }
    place(0, 0, true);
  };
  const date = new Date(photoTime(p)).toLocaleString(intlTag(locale), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

  return createPortal(
    <div className="lx lx-viewer" ref={rootRef} role="dialog" aria-modal="true">
      {/* Fundal „ambient”: culorile pozei, din miniatura ei mică (deja în memorie, fără filtru). */}
      <div className="lx-viewer-bg" aria-hidden="true" style={p.lqip ? { backgroundImage: `linear-gradient(rgb(4 5 10 / .28), rgb(4 5 10 / .78)), url("${p.lqip}")` } : undefined} />
      <header className="lx-viewer-top">
        <button className="lx-icon-btn" onClick={onClose} aria-label={tr('lx.close')}>✕</button>
        <span className="lx-viewer-date">{date}</span>
        <span className="lx-viewer-count">{index + 1}/{list.length}</span>
      </header>
      <div className="lx-viewer-stage" ref={stageRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div key={p.id} ref={photoRef} className={`lx-viewer-photo ${dir ?? ''}${zoom.s > 1 ? ' zoomed' : ''}`}
          style={zoom.s > 1 ? {
            position: 'absolute', left: '50%', top: '50%', maxWidth: 'none', maxHeight: 'none',
            width: baseRef.current.w * zoom.s, height: baseRef.current.h * zoom.s,
            transform: `translate(calc(-50% + ${zoom.x}px), calc(-50% + ${zoom.y}px))`
          } as CSSProperties : undefined}>
          <Thumb id={p.id} lqip={p.lqip} edits={p.edits} full sharp={zoom.s >= 2 ? ZOOM_SIZE : true} />
        </div>
        {/* Săgețile: se vede că poți trece la poza următoare (sau glisezi). */}
        {index > 0 && zoom.s === 1 && (
          <button className="lx-viewer-arrow prev" onPointerDown={e => e.stopPropagation()} onClick={() => go(-1)} aria-label={tr('lx.viewer.prev')}>‹</button>
        )}
        {index < list.length - 1 && zoom.s === 1 && (
          <button className="lx-viewer-arrow next" onPointerDown={e => e.stopPropagation()} onClick={() => go(1)} aria-label={tr('lx.viewer.next')}>›</button>
        )}
      </div>
      <div className={details ? 'lx-viewer-info open' : 'lx-viewer-info'}
        onPointerDown={e => { sheetY.current = e.clientY; }}
        onPointerUp={e => {
          const dy = sheetY.current === null ? 0 : e.clientY - sheetY.current;
          sheetY.current = null;
          if (dy < -36) toggleDetails(true); else if (dy > 36) toggleDetails(false);
        }}>
        {/* Panoul pliabil: strâns arată doar verdictul și acțiunile (poza rămâne mare);
            tras în sus sau atins mânerul, arată și detaliile. */}
        <button className="lx-sheet-handle" onClick={() => toggleDetails(!details)} aria-expanded={details} aria-label={tr(details ? 'lx.viewer.lessInfo' : 'lx.viewer.moreInfo')}>
          <i aria-hidden="true" />
        </button>
        <p className="lx-why">{whyNow.sentence}</p>
        {bestFix.length > 0 && (
          <button className="lx-twin-link" disabled={bestBusy} onClick={() => void makeBestTake()}>
            <Icon name="sparkle" size={16} /> {tr('lx.bestTake.hint', { count: bestFix.length })}
          </button>
        )}
        {twin && (
          <button className="lx-twin-link" onClick={() => setComparing(true)}>
            <span className="lx-twin-mini"><Thumb id={twin.id} lqip={twin.lqip} edits={twin.edits} /></span>
            {tr('lx.twin.see')} ›
          </button>
        )}
        {details && <>
        <CloudLine id={p.id} />
        {/* Ce vede AI-ul în poză (Florence-2, pe telefon). Modelul scrie în engleză. */}
        {p.aiDescription && p.aiDescription.trim().length > 8 && (() => {
          // Tradusă în limba aplicației, când motorul de traducere a apucat s-o facă.
          const local = p.aiDescriptionTr && p.aiDescriptionLang === locale.slice(0, 2) ? p.aiDescriptionTr.trim() : '';
          return (
            <p className="lx-ai-caption"><Icon name="sparkle" size={14} /> <span><small>{tr(local ? 'lx.viewer.aiSeesLocal' : 'lx.viewer.aiSees')}</small> {local || p.aiDescription.trim()}</span></p>
          );
        })()}
        <div className="lx-chips">
          <span className={`lx-chip ${p.status === 'selected' ? 'good' : p.status === 'rejected' ? 'bad' : 'info'}`}>
            {tr(p.status === 'selected' ? 'lx.wall.state.kept' : p.status === 'rejected' ? 'lx.wall.state.notToday' : 'lx.wall.state.waiting')}
          </span>
          {/* Scorul brut („AI 57”) nu-i spune nimic unui om nou: doar în build-urile de test. */}
          {devUnlimitedAvailable && <span className="lx-chip info">AI {p.aiScore}</span>}
          {whyNow.chips.map(c => <span key={c.label} className={`lx-chip ${c.tone}`}>{c.label}</span>)}
        </div>
        </>}
        {/* Patru acțiuni egale, mereu încăpute (raportat: butoanele ieșeau din ecran);
            restul uneltelor stau sub „Mai mult”, grupate într-o grilă. */}
        <div className="lx-viewer-tools2">
          <button className="lx-tbtn" onClick={shield.share}><span><Icon name="share" /></span>{tr('lx.wall.share')}</button>
          {onSimilar && <button className="lx-tbtn" onClick={() => onSimilar(p.id)}><span><Icon name="similar" /></span>{tr('lx.viewer.similarShort')}</button>}
          <button className={more ? 'lx-tbtn on' : 'lx-tbtn'} aria-expanded={more} onClick={() => setMore(v => !v)}><span><Icon name="more" /></span>{tr('lx.viewer.more')}</button>
        </div>
        {more && (
          <div className="lx-more-grid">
            {/* Sub fiecare unealtă, un rând cu ce face (raportat: „nu știu ce face fiecare funcție”). */}
            {bestFix.length > 0 && <button disabled={bestBusy} onClick={() => void makeBestTake()}><span><Icon name="sparkle" /></span>{tr('lx.bestTake.button')}<small>{tr('lx.more.d.bestTake')}</small></button>}
            {livePhotoAvailable() && !!p.mediaUri && <button onClick={() => setTool('live')}><span><Icon name="sparkle" /></span>{tr('lx.live.title')}<small>{tr('lx.more.d.live')}</small></button>}
            {canRephoto() && p.capturedAt !== undefined && Date.now() - p.capturedAt > 90 * 86_400_000 && <button onClick={() => setTool('rephoto')}><span><Icon name="target" /></span>{tr('lx.rephoto.title')}<small>{tr('lx.more.d.rephoto')}</small></button>}
            {burstIds.split(',').length >= 2 && <button onClick={() => setTool('vote')}><span><Icon name="check" /></span>{tr('lx.vote.title')}<small>{tr('lx.more.d.vote')}</small></button>}
            {/* Trei unelte diferite aveau același lacăt (trimite protejat, capsulă, privată):
                lacătul rămâne doar la „Privată”, care chiar încuie poza. */}
            <button onClick={shield.open}><span><Icon name="faces" /></span>{tr('lx.shield.title')}<small>{tr('lx.more.d.shield')}</small></button>
            <button onClick={() => setCapsuleOpen(true)}><span><Icon name="clock" /></span>{tr('lx.capsule.button')}<small>{tr('lx.more.d.capsule')}</small></button>
            {burstFilmAvailable() && <button onClick={() => setFilmOpen(true)}><span><Icon name="film" /></span>{tr('lx.burstFilm.button')}<small>{tr('lx.more.d.burstFilm')}</small></button>}
            {p.ocrText && p.ocrText.trim().length > 8 && (
              <button onClick={() => { void navigator.clipboard?.writeText(p.ocrText!.trim()).then(() => useStore.getState().setNotice(tr('lx.viewer.textCopied')), () => {}); }}>
                <span><Icon name="copy" /></span>{tr('lx.viewer.copyText')}<small>{tr('lx.more.d.copyText')}</small>
              </button>
            )}
            {cloudAvailable() && <button onClick={() => setWriting(true)}><span><Icon name="pen" /></span>{tr('lx.caption.button')}<small>{tr('lx.more.d.caption')}</small></button>}
            <button onClick={() => void hidePhotos([p.id], tr).then(done => { if (done) { if (list.length <= 1) onClose(); else onIndex(Math.min(index, list.length - 2)); } })}><span><Icon name="lock" /></span>{tr('lx.private.hide')}<small>{tr('lx.more.d.private')}</small></button>
            {/* Ștergerea unei singure poze, oricare ar fi (cerut: „să poți șterge și individual”).
                Trece prin confirmarea Android și ajunge în coș; renunțat, poza rămâne neatinsă.
                Statusul nu se mai schimbă înainte: „Nu păstrez” pus doar ca să treacă la ștergere
                învăța motorul că poza nu-ți place, chiar dacă renunțai (și pierdea „hotărâtă de AI”). */}
            {p.mediaUri && (
              <button className="danger" onClick={() => void deleteRejectedPhotos([p.id], { includeAside: true, anyStatus: true }).then(r => {
                if (!r.deleted) return;
                if (list.length <= 1) onClose(); else onIndex(Math.min(index, list.length - 2));
                // Ai șters o captură: mai sunt altele la fel? Spus o dată, cu unde le găsești (ca Google, după ștergeri manuale).
                if (p.aside) {
                  const more = useStore.getState().photos.filter(x => x.aside === p.aside && x.id !== p.id && x.mediaUri).length;
                  if (more >= 3) useStore.getState().setNotice(tr('lx.viewer.moreLikeThis', { count: more }));
                }
              })}><span><Icon name="trash" /></span>{tr('lx.viewer.deleteShort')}<small>{tr('lx.more.d.delete')}</small></button>
            )}
          </div>
        )}
        <div className="lx-viewer-decide">
          <button className={p.status === 'rejected' ? 'lx-dbtn drop on' : 'lx-dbtn drop'} onClick={() => { noteTwin(p, false); void setStatus(p.id, 'rejected'); }}>
            <span><Icon name="x" /></span>{tr('lx.notToday')}
          </button>
          <button className={p.status === 'selected' ? 'lx-dbtn keep on' : 'lx-dbtn keep'} onClick={() => { noteTwin(p, true); void setStatus(p.id, 'selected'); }}>
            <span><Icon name="check" /></span>{tr('lx.keep')}
          </button>
        </div>
      </div>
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
        <div className="lx lx-select-bar" role="toolbar" aria-label={tr('lx.select.count', { count: ids.length })}>
          <button className="lx-select-x" onClick={clear} aria-label={tr('lx.close')}>✕</button>
          <b>{tr('lx.select.count', { count: ids.length })}</b>
          <button onClick={send}><Icon name="share" size={18} />{tr('lx.select.send')}</button>
          <button disabled={ids.length < 3} onClick={() => setSheet('collage')}>🧩 {tr('lx.select.collage')}</button>
          <button disabled={ids.length < 2} onClick={() => setSheet('reel')}>🎬 {tr('lx.select.reel')}</button>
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
