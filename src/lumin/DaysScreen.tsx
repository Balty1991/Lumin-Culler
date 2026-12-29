import { ConnectionsButton } from './Connections';
import { appCaption } from './shareCards';
import { GrowthButton } from './GrowthButton';
import { LookalikeSheet } from './Lookalike';
import { FirstsSheet } from './Moments';
import { Capacitor } from '@capacitor/core';
import { autoNameFaces, canEmbedFaces, embedMissingFaces, suggestFaces } from './faceIdentity';
import { PhotoRange, useLxPhotos, useTuckedPhotos } from './useLxPhotos';
import { rangeOf, WHEN, type When } from './galleryWhen';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons';
import { useStore } from '../state/store';
import { groupDays, photoTime, type Day } from './days';
import { usePeopleFaces } from './faces';
import { buildCoverage, useGalleryMonths } from './coverage';
import { monthQuestions } from './minuteBatch';
import { monthsInOrder } from './pastMonth';
import { capitalizeFirst, dayLabel, daySummary, monthLabel } from './format';
import { ageAt, formatBirthday, parseBirthday, readBirthdays, writeBirthday, type Birthday } from './birthdays';
import { useLx, type GalleryView } from './lxStore';
import { FaceCheckButton } from './FaceCheck';
import { GrowthStrip } from './GrowthStrip';
import { useLxActions, useTr } from './context';
import { Thumb } from './Thumb';
import { StoryButton } from './Story';
import { CollageButton } from './CollageSheet';
import { PERSON_GROUPS, readPersonGroups, setPersonGroup, type PersonGroup } from './personGroups';
import { bestSpread } from './momentAlbums';
import { makeLayoutCollage, shareCollage } from './collage';
import { makeJournal, shareYearBook } from './yearBook';
import { KidRow } from './KidRow';
import { learnFromShare } from './signals';
import { PeopleGrid } from './People';
import { PersonPage } from './PersonPage';
import { CleanupCard } from './Cleanup';
import { GalleryWall } from './GalleryWall';
import { canMakePhoneAlbums, copyToPhoneAlbum } from './phoneAlbums';
import { MomentsView } from './MomentsView';
import { AsideView } from './AsideView';
import { ArchiveEntry } from './ArchiveView';
import { decideRestIfAllowed, libraryUnsureIds } from './autoSort';
import { readWholeGallery } from './galleryReader';
import type { PhotoView } from '../state/store';
import { intlTag, plural } from '../i18n';
import { reasonsFor, rejectWhyKey } from './reasons';
import { beautyScore } from './beauty';
import { hiddenPeople, setPersonHidden } from './hiddenPeople';
import { usePaged } from './usePaged';
import { ScaleBar, type Scale } from './TimeOverview';
import { useSelection } from './selection';
import './v38-galerie.css';

// Ordinea filelor urmează folosirea: toate pozele, apoi pe zile (ce a ales AI-ul în fiecare),
// oamenii, momentele. Sub „⋯”, cele rare, fiecare cu un rând care spune ce arată.
// „Zile” stă în comutatorul Ani · Luni · Zile · Toate: tot pozele, văzute de la altă distanță.
const MAIN_VIEWS: GalleryView[] = ['wall', 'people', 'moments'];
const MORE_VIEWS: GalleryView[] = ['aside', 'months', 'map'];
// Harta (MapLibre) e mare: se încarcă doar când o deschizi.
const PhotoMap = lazy(() => import('./PhotoMap').then(m => ({ default: m.PhotoMap })));

/**
 * lumin/DaysScreen.tsx
 * „Galerie”: pozele tale văzute în patru feluri — pe zile (ce a ales AI-ul în
 * fiecare), pe luni (cât din galeria telefonului e sortat și ce nu — raportat:
 * „nu știi ce ai sortat și ce nu”), pe oameni (cu fața lor, și cei fără nume)
 * și ce a pus AI-ul deoparte (bonuri, capturi, documente).
 */
export function DaysScreen() {
  const [when, setWhen] = useState<When>('any');
  const range = useMemo(() => rangeOf(when), [when]);
  return <PhotoRange.Provider value={range}><DaysInner when={when} setWhen={setWhen} /></PhotoRange.Provider>;
}

function DaysInner({ when, setWhen }: { when: When; setWhen: (w: When) => void }) {
  const photos = useLxPhotos();
  const persons = useStore(s => s.persons);
  const openDay = useLx(s => s.openDay);
  const setOpenDay = useLx(s => s.setOpenDay);
  const view = useLx(s => s.galleryView);
  // Tabul ales se aduce în vedere doar când se schimbă tabul (raportat: la fiecare
  // actualizare din import, pagina sărea înapoi sus).
  useEffect(() => {
    const el = document.querySelector<HTMLElement>('.lx-days .lx-seg.scroll [aria-selected="true"], .lx-seg.scroll [aria-selected="true"]');
    const bar = el?.parentElement;
    if (el && bar) bar.scrollTo({ left: el.offsetLeft - (bar.clientWidth - el.clientWidth) / 2, behavior: 'smooth' });
  }, [view]);
  const tr = useTr();
  const { pick } = useLxActions();
  const setView = useLx(s => s.setGalleryView);
  const [scale, setScale] = useState<Scale>('all');
  const selecting = useSelection(s => s.active);
  const [person, setPerson] = useState<string | null>(null);
  // Zilele, doar unde se văd: pe perete nu le arată nimeni, iar gruparea trece prin toată galeria.
  const needDays = view !== 'wall' || openDay !== null;
  const days = useMemo(() => (needDays ? groupDays(photos) : []), [photos, needDays]);
  const faceVersion = useLx(s => s.faceVersion);
  const { people } = usePeopleFaces(persons, faceVersion);
  const aside = useMemo(() => photos.filter(p => !!p.aside), [photos]);
  const day = openDay !== null ? days.find(d => d.start === openDay) : undefined;
  // Pozele omului deschis: filtrate o dată, memorat — înainte filtrul complet
  // (toată galeria) rula la fiecare randare a ecranului cât pagina omului era deschisă.
  const personList = useMemo(() => {
    if (!person) return [];
    const face = people.find(p => p.name === person);
    const ids = new Set(face?.photoIds ?? []);
    return photos.filter(p => !p.aside && (ids.has(p.id) || p.personNames.includes(person)));
  }, [person, people, photos]);

  if (day) return <DayView day={day} onBack={() => setOpenDay(null)} />;

  if (person) {
    return <PersonPage name={person} list={personList} people={people} onBack={() => setPerson(null)} onRenamed={setPerson} />;
  }

  return (
    <div className="lx-screen">
      {/* Redesign C (etapa 1): un singur rând sus, pe toate filele — titlul, căutarea,
          filtrele (doar pe „Poze”) și „⋯” (adaugă poze, sortează tot, Galeria 3D, setări).
          Tot ce stătea înainte la vedere în 5 rânduri e în foaia „Filtre” sau în „⋯”. */}
      {view !== 'wall' && <GalleryHead pick={pick} />}
      {view === 'wall' && <GalleryWall scale={scale} onScale={setScale} menu={<GalleryMenu pick={pick} />}
        toolbar={<GalleryFilters when={when} setWhen={setWhen} />} periodControl={<WhenPill when={when} setWhen={setWhen} />} />}
      {(view === 'wall' || view === 'days') && photos.length > 0 && !selecting && (
        <ScaleBar scale={view === 'days' ? 'days' : scale} onScale={s => {
          if (s === 'days') { setView('days'); return; }
          setScale(s);
          if (view !== 'wall') setView('wall');
        }} />
      )}
      {view !== 'wall' && <GalleryFilters when={when} setWhen={setWhen} />}
      {view === 'moments' && <MomentsView />}

      {view === 'days' && (days.length === 0 ? (
        <p className="lx-empty">{tr(when === 'any' ? 'lx.days.empty' : 'lx.wall.emptyWhen')}</p>
      ) : (
        <div className="lx-days">
          <DayCards days={days} />
        </div>
      ))}

      {view === 'months' && <MonthsView days={days} />}

      {view === 'people' && <PeopleGrid onOpen={setPerson} />}
      {view === 'people' && <ConnectionsButton />}

      {view === 'map' && <Suspense fallback={<p className="lx-empty">{tr('lx.map.loading')}</p>}><PhotoMap /></Suspense>}

      {view === 'aside' && <ArchiveEntry />}
      {view === 'aside' && (aside.length === 0 ? (
        <p className="lx-empty">{tr(when === 'any' ? 'lx.days.asideEmpty' : 'lx.wall.emptyWhen')}</p>
      ) : (
        <AsideView aside={aside} />
      ))}
    </div>
  );
}

/** Luni: cât din galeria telefonului a văzut și a sortat AI-ul, cu „Sortează luna” unde lipsește. */
function GalleryFilters({ when, setWhen }: { when: When; setWhen: (w: When) => void }) {
  const tr = useTr();
  const view = useLx(s => s.galleryView);
  const setView = useLx(s => s.setGalleryView);
  // Patru file la vedere; vederile rare (Capturi, Cât e sortat, Hartă) sunt în „⋯” din antet
  // (redesign C: un singur meniu — două meniuri „⋯” se deschideau unul peste altul, filmarea lui Alin).
  // „Zile” ține de „Poze” (vezi ScaleBar).
  const inMore = MORE_VIEWS.includes(view);
  // Fila activă la vedere: „Capturi și documente” ieșea tăiată la marginea ecranului (raportat). Doar când
  // se schimbă fila: la fiecare randare, așezarea întregului perete era măsurată din nou, pe loc.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => { bar.current?.querySelector<HTMLElement>('button.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }, [view]);
  return (
    <div className="lx-gal-tabs">
      <div className="lx-seg scroll" role="tablist" ref={bar}>
        {MAIN_VIEWS.map(v => (
          <button key={v} role="tab" aria-selected={view === v || (v === 'wall' && view === 'days')} className={view === v || (v === 'wall' && view === 'days') ? 'on' : ''}
            onClick={() => setView(v)}>
            {tr(`lx.days.view.${v}`)}
          </button>
        ))}
        {/* Pe o vedere rară, ea apare ca filă activă, ca omul să știe unde e. */}
        {inMore && <button role="tab" aria-selected className="on">{tr(`lx.days.view.${view}`)}</button>}
      </div>
      {/* Filtrul pe dată: pe „Poze” stă în foaia „Filtre”; pe celelalte file rămâne o pastilă.
          Galeria 3D s-a mutat în „⋯” din antet. */}
      {view !== 'wall' && <div className="lx-gal-when-row"><WhenPill when={when} setWhen={setWhen} /></div>}
    </div>
  );
}

/** Filtrul pe dată, ca pastilă (pe file) sau în foaia „Filtre” (pe perete). */
function WhenPill({ when, setWhen }: { when: When; setWhen: (w: When) => void }) {
  const tr = useTr();
  return (
    <label className={when === 'any' ? 'lx-gal-when' : 'lx-gal-when on'}>
      <select value={when} onChange={e => setWhen(e.target.value as When)} aria-label={tr('lx.aside.when')}>
        {WHEN.map(w => <option key={w} value={w}>{tr(`lx.aside.when.${w}`)}</option>)}
      </select>
    </label>
  );
}


/** Pe celelalte file: titlu, căutare (duce la „Poze”) și „⋯”, pe un singur rând. */
function GalleryHead({ pick }: { pick: () => void }) {
  const tr = useTr();
  const goSearch = () => {
    // Căutarea trăiește pe perete: întâi trecem pe „Poze”.
    useLx.getState().setGalleryView('wall');
    window.setTimeout(() => window.dispatchEvent(new Event('cherrypic-gal-search')), 120);
  };
  return (
    <div className="rc-gal-head">
      <h1 className="rc-gal-title">{tr('lx.nav.days')}</h1>
      <div className="rc-gal-icons">
        <button className="rc-icon" onClick={goSearch} aria-label={tr('lx.search.placeholder')}><Icon name="search" size={20} /></button>
        <GalleryMenu pick={pick} />
      </div>
    </div>
  );
}

/** „⋯”: vederile rare și uneltele galeriei (redesign C: un singur meniu). */
function GalleryMenu({ pick }: { pick: () => void }) {
  const tr = useTr();
  const view = useLx(s => s.galleryView);
  const setView = useLx(s => s.setGalleryView);
  const [menu, setMenu] = useState(false);
  // Val 14 (N2-3): Escape închide meniul, iar focusul se întoarce pe „⋯”.
  const moreRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (menu) {
      wasOpen.current = true;
      const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }
    if (wasOpen.current) { wasOpen.current = false; moreRef.current?.focus(); }
  }, [menu]);
  // Galeria 3D trăiește pe perete: de pe altă filă, întâi trecem pe „Poze”.
  const onWall = (event: string) => {
    if (view !== 'wall') setView('wall');
    window.setTimeout(() => window.dispatchEvent(new Event(event)), view === 'wall' ? 0 : 120);
  };
  return (
    <div className="v38-gal-menu">
      <button ref={moreRef} className="rc-icon" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu(m => !m)} aria-label={tr('lx.wall.more')}><Icon name="more" size={22} /></button>
      {menu && <button className="rc-menu-backdrop" tabIndex={-1} aria-label={tr('lx.close')} onClick={() => setMenu(false)} />}
      {menu && (
        <div className="lx-gal-more rc-gal-menu" role="menu">
          {MORE_VIEWS.map(v => (
            <button key={v} role="menuitem" className={view === v ? 'on lx-gal-more-item' : 'lx-gal-more-item'} onClick={() => { setMenu(false); setView(v); }}>
              <span>{tr(`lx.days.view.${v}`)}</span>
              <small>{tr(`lx.days.viewSub.${v}`)}</small>
            </button>
          ))}
          <span className="rc-menu-sep" aria-hidden="true" />
          <button role="menuitem" className="lx-gal-more-item" onClick={() => { setMenu(false); pick(); }}><span>{tr('lx.addPhotos')}</span></button>
          {Capacitor.isNativePlatform() && <SortAllButton menu onDone={() => setMenu(false)} />}
          <button role="menuitem" className="lx-gal-more-item" onClick={() => { setMenu(false); onWall('cherrypic-open-3d'); }}><span>{tr('lx.tunnel.title')}</span></button>
          <button role="menuitem" className="lx-gal-more-item" onClick={() => { setMenu(false); useLx.getState().setTab('settings'); }}><span>{tr('lx.nav.settings')}</span></button>
        </div>
      )}
    </div>
  );
}

function MonthsView({ days }: { days: Day<PhotoView>[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const progress = useStore(s => s.progress);
  const importGalleryPeriod = useStore(s => s.importGalleryPeriod);
  const openSort = useLx(s => s.openSort);
  const tr = useTr();
  const busy = !!progress && progress.phase !== 'finalizat';
  const counts = useGalleryMonths(busy ? -1 : photos.length, useTuckedPhotos());
  const rows = useMemo(() => buildCoverage(counts ?? new Map(), photos), [counts, photos]);
  const order = useMemo(() => monthsInOrder(rows, photos), [rows, photos]);
  const totals = rows.reduce((a, r) => ({ gallery: a.gallery + r.inGallery, seen: a.seen + r.seen, waiting: a.waiting + r.waiting }), { gallery: 0, seen: 0, waiting: 0 });
  const percent = totals.gallery ? Math.round(((totals.seen - totals.waiting) / totals.gallery) * 100) : 0;

  if (counts === null) return <p className="lx-empty">{tr('lx.months.loading')}</p>;

  const openRow = open !== null ? rows.find(r => r.start === open) : undefined;
  if (openRow) {
    const monthDays = days.filter(d => d.start >= openRow.start && d.start < openRow.end);
    const kept = monthDays.flatMap(d => d.kept);
    const missing = Math.max(0, openRow.inGallery - openRow.seen);
    return (
      <>
        <div className="lx-head">
          <button className="lx-icon-btn" onClick={() => setOpen(null)} aria-label={tr('lx.back')}>‹</button>
          <h2 className="lx-title small">{monthLabel(openRow.start, locale)}</h2>
          <span />
        </div>
        <section className="lx-stats">
          <div><b>{openRow.inGallery}</b><span>{tr('lx.months.inGallery')}</span></div>
          <div><b className="ok">{kept.length}</b><span>{tr('lx.stat.kept')}</span></div>
          <div><b>{missing}</b><span>{tr('lx.months.untouched')}</span></div>
        </section>
        {missing > 0 && (
          <button className="lx-btn primary wide" disabled={busy} onClick={() => void importGalleryPeriod({ start: openRow.start, end: openRow.end }).then(() => decideRestIfAllowed())}>
            {tr('lx.months.sortMissing', { count: missing })}
          </button>
        )}
        {kept.length > 0 && (
          <section className="lx-section">
            <div className="lx-section-head"><h2>{tr('lx.months.best')}</h2>
              <span className="lx-links">
                {canMakePhoneAlbums() && kept.length >= 4 && (
                  <button className="lx-link" onClick={() => void copyToPhoneAlbum(tr('lx.print.album', { month: monthLabel(openRow.start, locale) }), bestSpread(kept, 20))}>{tr('lx.print.button', { count: Math.min(20, kept.length) })}</button>
                )}
                <CollageButton photos={kept} title={monthLabel(openRow.start, locale)} subtitle={tr('lx.story.daySub', { count: kept.length })} />
              </span>
            </div>
            <PhotoGrid list={kept} title={monthLabel(openRow.start, locale)} />
          </section>
        )}
        {monthDays.length > 0 ? (
          <section className="lx-section">
            <div className="lx-section-head"><h2>{tr('lx.months.days')}</h2></div>
            <DayCards days={monthDays} />
          </section>
        ) : (
          <p className="lx-empty small">{tr('lx.months.noneSeen')}</p>
        )}
      </>
    );
  }

  return (
    <>
      <section className="lx-card lx-coverage">
        <div>
          <b>{tr('lx.months.summary', { percent })}</b>
          <span>{tr('lx.months.summarySub', { sorted: totals.seen - totals.waiting, total: totals.gallery, unsorted: Math.max(0, totals.gallery - totals.seen + totals.waiting) })}</span>
          {order.count > 1 && <span>{tr('v41.past.progress', order)}</span>}
          <div className="lx-progress"><i style={{ width: `${percent}%` }} /></div>
        </div>
        {totals.gallery > totals.seen && <SortAllButton count={totals.gallery - totals.seen} />}
      </section>
      <div className="lx-months">
        {rows.map(r => {
          const missing = Math.max(0, r.inGallery - r.seen);
          const state = missing === 0 && r.waiting === 0 ? 'done' : r.seen === 0 ? 'none' : 'partial';
          const ratio = r.inGallery ? Math.round(((r.seen - r.waiting) / r.inGallery) * 100) : 100;
          return (
            <div key={r.start} className={`lx-month ${state}`} role="button" tabIndex={0}
              onClick={() => setOpen(r.start)} onKeyDown={e => { if (e.key === 'Enter') setOpen(r.start); }}>
              <div className="lx-month-text">
                <b>{monthLabel(r.start, locale)}</b>
                <span>{tr(`lx.months.state.${state}`, { seen: r.seen, total: r.inGallery, missing, waiting: r.waiting })}</span>
                <div className="lx-progress small"><i style={{ width: `${ratio}%` }} /></div>
              </div>
              {missing > 0 ? (
                <button className="lx-btn small primary" disabled={busy} onClick={e => { e.stopPropagation(); void importGalleryPeriod({ start: r.start, end: r.end }).then(() => decideRestIfAllowed()); }}>
                  {tr('lx.months.sort')}
                </button>
              ) : r.waiting > 0 ? (
                <button className="lx-btn small ghost" onClick={e => {
                  e.stopPropagation();
                  // Zece întrebări, nu toată luna: restul se închide la final (pastMonth.ts). Rămase doar hârtii: se văd toate.
                  const ask = monthQuestions(photos, r.start);
                  const ids = ask.length ? ask : photos.filter(p => !p.aside && (p.status === 'review' || p.status === 'pending' || p.status === 'candidate')
                    && (p.capturedAt ?? p.importedAt) >= r.start && (p.capturedAt ?? p.importedAt) < r.end).map(p => p.id);
                  openSort(ids, monthLabel(r.start, locale), false, true, ask.length ? r.start : null);
                }}>{tr('lx.today.check')}</button>
              ) : (
                <span className="lx-pill ok">✓</span>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

/** De ce a păstrat-o sau a scos-o, într-un cuvânt-două, sub poză (cerut: „să vezi care sunt
 *  și de ce le-a ales și respins pe celelalte”). */
function whyLabel(p: PhotoView, tr: (k: string) => string): string {
  if (p.status === 'rejected') return tr(rejectWhyKey(p));
  const good = reasonsFor(p).find(r => r.tone === 'good');
  // Fără un motiv anume, „Păstrată”: „Cea mai bună” pe fiecare poză păstrată se contrazicea.
  return good ? tr(good.key) : tr('lx.day.whyKept');
}

function PhotoGrid({ list, why }: { list: PhotoView[]; title: string; why?: boolean }) {
  const openViewer = useLx(s => s.openViewer);
  const locale = useStore(s => s.locale);
  const tr = useTr();
  return (
    <div className="lx-grid">
      {list.map(p => (
        <button key={p.id} className={`lx-grid-cell ${p.status}`} onClick={() => openViewer(list.map(x => x.id), list.indexOf(p))}
          aria-label={why ? undefined : `${new Date(photoTime(p)).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' })} · ${tr(`lx.wall.state.${p.status === 'selected' ? 'kept' : p.status === 'rejected' ? 'notToday' : 'waiting'}`)}`}>
          <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
          {why && <span className={`lx-grid-why ${p.status}`}>{whyLabel(p, tr)}</span>}
        </button>
      ))}
    </div>
  );
}

function DayView({ day, onBack }: { day: Day<PhotoView>; onBack: () => void }) {
  const locale = useStore(s => s.locale);
  const exportSelection = useStore(s => s.exportSelection);
  const openSort = useLx(s => s.openSort);
  const tr = useTr();
  const label = dayLabel(day.start, locale);
  // Coperta zilei: cea mai bună dintre păstrate, cu oamenii înaintea obiectelor.
  const cover = day.kept.reduce<PhotoView | null>((a, p) => (!a || Number(p.faceCount > 0) - Number(a.faceCount > 0) > 0
    || (p.faceCount > 0) === (a.faceCount > 0) && (!!p.facesPending === !!a.facesPending ? p.aiScore > a.aiScore : !p.facesPending) ? p : a), null);

  return (
    <div className="lx-screen">
      {cover ? (
        <header className="v38-day-cover">
          <Thumb id={cover.id} lqip={cover.lqip} edits={cover.edits} full />
          <button className="v38-round" onClick={onBack} aria-label={tr('lx.back')}>‹</button>
          <h1>{capitalizeFirst(label)}</h1>
        </header>
      ) : (
        <header className="lx-head">
          <button className="lx-icon-btn" onClick={onBack} aria-label={tr('lx.back')}>‹</button>
          <h1 className="lx-title small">{label}</h1>
          <span />
        </header>
      )}

      {/* Aceleași trei cifre ca pe Azi, care se adună la total; capturile, separat. */}
      <section className="lx-stats">
        <div><b className="ok">{day.kept.length}</b><span>{tr('lx.stat.kept')}</span></div>
        <div><b className="warm">{day.waiting.length}</b><span>{tr('lx.stat.waiting')}</span></div>
        <div><b>{day.rejected.length}</b><span>{tr('lx.stat.notToday')}</span></div>
      </section>
      <p className="lx-day-note">{tr('lx.day.totalNote', { count: day.photos.length - day.aside.length })}{day.aside.length > 0 ? ' ' + tr(plural(day.aside.length, 'lx.day.asideNote.one', 'lx.day.asideNote'), { count: day.aside.length }) : ''}</p>

      {day.waiting.length > 0 && (
        <section className="lx-card lx-decide">
          <div>
            <b>{tr('lx.day.waiting', { count: day.waiting.length })}</b>
            <span>{tr('lx.day.waitingSub')}</span>
          </div>
          <div className="lx-decide-actions">
            <button className="lx-btn primary" onClick={() => openSort(day.waiting.map(p => p.id), label)}>{tr('lx.today.check')}</button>
          </div>
        </section>
      )}

      {day.kept.length > 0 && (
        <section className="lx-section">
          <div className="lx-section-head">
            <h2>{tr('lx.day.kept')}</h2>
            <span className="lx-links">
              {canMakePhoneAlbums() && <button className="lx-link" onClick={() => void copyToPhoneAlbum(label, day.kept)}>{tr('lx.phone.toAlbum')}</button>}
              <button className="lx-link" onClick={() => void exportSelection('apps', day.kept.map(p => p.id)).then(n => { if (n) void learnFromShare(day.kept); })}>{tr('lx.day.share', { count: day.kept.length })}</button>
              <StoryButton ids={day.kept.map(p => p.id)} title={capitalizeFirst(label)} subtitle={tr('lx.story.daySub', { count: day.kept.length })} />
              <CollageButton photos={day.kept} title={capitalizeFirst(label)} subtitle={tr('lx.story.daySub', { count: day.kept.length })} />
            </span>
          </div>
          <PhotoGrid list={day.kept} title={tr('lx.day.kept')} why />
        </section>
      )}

      {/* Doar seriile în care chiar s-a ales ceva: dacă toate cadrele sunt păstrate, „cum am ales”
          nu are ce arăta și doar repetă pozele de sus (raportat cu video, de două ori). */}
      {day.series.some(s => s.photos.some(p => p.status !== 'selected')) && (
        <section className="lx-section">
          <div className="lx-section-head"><h2>{tr('lx.day.seriesTitle')}</h2></div>
          {/* Nu sunt poze în plus: aceleași poze, grupate (raportat: „5 sau 6? cea păstrată e din cele 2”). */}
          <p className="lx-hint">{tr('lx.day.seriesHint')}</p>
          <div className="lx-series-list">
            {day.series.filter(s => s.photos.some(p => p.status !== 'selected')).map(s => (
              <button key={s.id} className="lx-series" onClick={() => useLx.getState().openViewer(s.photos.map(p => p.id), s.photos.findIndex(p => p.id === s.best.id))} aria-label={tr('lx.day.seriesOne', { count: s.photos.length })}>
                {s.photos.slice(0, 6).map(p => (
                  // Rama spune starea REALĂ a fiecărei poze (raportat: sus 5 păstrate, aici a doua din
                  // pereche părea respinsă, deși o păstrase omul): verde = păstrată, estompată = „Nu păstrez”.
                  <span key={p.id} className={`lx-series-frame${p.id === s.best.id ? ' best' : ''}${p.status === 'selected' ? ' kept' : p.status === 'rejected' ? ' out' : ''}`}>
                    <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
                    {p.id === s.best.id && <b>★</b>}
                  </span>
                ))}
                {s.photos.length > 6 && <span className="lx-series-more">+{s.photos.length - 6}</span>}
              </button>
            ))}
          </div>
        </section>
      )}

      {day.rejected.length > 0 && (
        <section className="lx-section">
          <div className="lx-section-head"><h2>{tr('lx.day.notToday')}</h2></div>
          <p className="lx-day-note">{tr('lx.day.notTodayNote')}</p>
          <PhotoGrid list={day.rejected} title={tr('lx.day.notToday')} why />
          <CleanupCard photos={day.rejected} />
        </section>
      )}

      {day.aside.length > 0 && (
        <section className="lx-section">
          <div className="lx-section-head"><h2>{tr('lx.day.aside')}</h2></div>
          {/* Aceleași unelte ca în Galerie → Deoparte: dosare, selecție multiplă, ștergere. */}
          <AsideView aside={day.aside} />
        </section>
      )}
    </div>
  );
}

/** Pozele zilei: întâi păstratele, completate cu cele care așteaptă; cele scoase, doar dacă nu e altceva. */
function DayMosaic({ day }: { day: Day<PhotoView> }) {
  const pics = [...day.kept, ...day.waiting].slice(0, 3);
  const list = pics.length ? pics : day.photos.slice(0, 3);
  return (
    <div className={`lx-mosaic n${Math.max(1, list.length)}`} aria-hidden="true">
      {list.map(p => <Thumb key={p.id} id={p.id} lqip={p.lqip} edits={p.edits} />)}
    </div>
  );
}

export function DayCards({ days }: { days: Day<PhotoView>[] }) {
  const locale = useStore(s => s.locale);
  const setOpenDay = useLx(s => s.setOpenDay);
  const tr = useTr();
  // Paginat la derulare (usePaged): la galerii mari sunt peste o mie de zile, iar
  // cărțile se montau TOATE dintr-o dată, fiecare cu până la 3 miniaturi — vederea
  // „Pe zile" îngheța la deschidere pe telefoanele medii (măsurat de agentul val2-02:
  // 300 de cărți / 900 de miniaturi montate instant la doar 3.000 de poze).
  const { shown, sentinelRef } = usePaged(40);
  return (
    <div className="lx-days v38-days">
      {days.slice(0, shown).map((d, i) => (
        <button key={d.start} className="lx-daycard" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }} onClick={() => setOpenDay(d.start)}>
          <DayMosaic day={d} />
          <div className="lx-daycard-text">
            <b>{dayLabel(d.start, locale)}</b>
            <span>{daySummary(d, tr)}</span>
          </div>
          {d.waiting.length > 0 ? <span className="lx-pill warm">{tr('lx.count.waiting', { count: d.waiting.length })}</span> : <span className="lx-pill ok">✓</span>}
        </button>
      ))}
      {shown < days.length && <div ref={sentinelRef} aria-hidden="true" style={{ height: 1 }} />}
    </div>
  );
}

/**
 * „Sortează toată galeria”: aduce toate pozele din telefon pe care Lumi nu le-a
 * văzut încă și le sortează (după autonomia aleasă). Cerut: „buton de adăugare
 * și sortare întreagă galerie”.
 */
function SortAllButton({ count, menu, onDone }: { count?: number; menu?: boolean; onDone?: () => void }) {
  const tr = useTr();
  const progress = useStore(s => s.progress);
  const importing = useStore(s => s.supervisorImporting);
  const reader = useLx(s => s.reader);
  const busy = !!reader || importing || (!!progress && progress.phase !== 'finalizat');
  // Același cititor ca la pornire: pe bucăți, fără toată galeria în memorie.
  const run = () => void readWholeGallery(true).then(() => decideRestIfAllowed('library'));
  // Pasul Pro care lipsea tăcut, numit cu cifra lui (val 9, Y1-3). „Sortează tot” rămâne gratuit.
  const premiumLocked = useStore(s => s.premiumLocked);
  const photos = useStore(s => s.photos);
  const unsure = useMemo(() => (premiumLocked ? libraryUnsureIds(photos).length : 0), [premiumLocked, photos]);
  // În meniul „⋯” (val 14, N2-3): rânduri de meniu, nu un buton plin și un link înăuntru.
  if (menu) {
    return (
      <>
        <button role="menuitem" className="lx-gal-more-item lx-menu-row" disabled={busy} onClick={() => { onDone?.(); run(); }}>
          <span>{busy ? tr('lx.sortAll.busy') : tr('lx.sortAll.short')}</span>
        </button>
        {premiumLocked && unsure > 0 && (
          <button role="menuitem" className="lx-gal-more-item lx-menu-row" onClick={() => { onDone?.(); useStore.getState().gatePremium('acceptAll'); }}>
            <span>{tr('lx.twin.auto.all')}</span><small>{tr('lx.sortAll.proLine', { count: unsure })}</small>
          </button>
        )}
      </>
    );
  }
  return (
    <>
      <button className="lx-btn ghost wide" disabled={busy} onClick={run}>
        {busy ? tr('lx.sortAll.busy') : count ? tr('lx.sortAll.count', { count }) : tr('lx.sortAll.short')}
      </button>
      {premiumLocked && unsure > 0 && (
        <button type="button" className="lx-link lx-sortall-pro" onClick={() => useStore.getState().gatePremium('acceptAll')}>
          {tr('lx.sortAll.proLine', { count: unsure })}
        </button>
      )}
    </>
  );
}

