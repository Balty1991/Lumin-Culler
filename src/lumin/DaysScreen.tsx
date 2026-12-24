import { ConnectionsButton } from './Connections';
import { appCaption } from './shareCards';
import { GrowthButton } from './GrowthButton';
import { LookalikeSheet } from './Lookalike';
import { FirstsSheet } from './Moments';
import { Capacitor } from '@capacitor/core';
import { autoNameFaces, canEmbedFaces, embedMissingFaces, suggestFaces } from './faceIdentity';
import { PhotoRange, useLxPhotos } from './useLxPhotos';
import { rangeOf, WHEN, type When } from './galleryWhen';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons';
import { useStore } from '../state/store';
import { groupDays, photoTime, type Day } from './days';
import { usePeopleFaces } from './faces';
import { buildCoverage, useGalleryMonths } from './coverage';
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
  const days = useMemo(() => groupDays(photos), [photos]);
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
    return <PersonView name={person} list={personList} onBack={() => setPerson(null)} onRenamed={setPerson} />;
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

      {view === 'people' && <ConnectionsButton />}
      {view === 'people' && <PeopleGrid onOpen={setPerson} />}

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
  return (
    <div className="lx-gal-tabs">
      <div className="lx-seg scroll" role="tablist" ref={el => {
        // Fila activă la vedere: „Capturi și documente” ieșea tăiată la marginea ecranului (raportat).
        el?.querySelector<HTMLElement>('button.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      }}>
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
  const counts = useGalleryMonths(busy ? -1 : photos.length);
  const rows = useMemo(() => buildCoverage(counts ?? new Map(), photos), [counts, photos]);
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
                  <button className="lx-link" onClick={() => void copyToPhoneAlbum(tr('lx.print.album', { month: monthLabel(openRow.start, locale) }), bestSpread(kept, 20))}>🖨 {tr('lx.print.button', { count: Math.min(20, kept.length) })}</button>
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
                  const ids = photos.filter(p => !p.aside && (p.status === 'review' || p.status === 'pending' || p.status === 'candidate')
                    && (p.capturedAt ?? p.importedAt) >= r.start && (p.capturedAt ?? p.importedAt) < r.end).map(p => p.id);
                  openSort(ids, monthLabel(r.start, locale));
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

/**
 * Pozele unui om. „Corectează”: atingi pozele în care AI-ul a greșit omul,
 * apoi „Nu e …” (numele pleacă de pe fața aceea și nu mai revine singur) sau
 * „E altcineva…” (fața primește numele corect).
 */
/**
 * Pe pagina unui om: „Filmul creșterii” (câte o poză pe lună, de la cea mai
 * veche la azi — copiii crescând) și „Atunci și azi” (o poză de acum un an,
 * sau cea mai veche, lângă una de azi), gata de trimis.
 */
function PersonTimeButtons({ name, list }: { name: string; list: PhotoView[] }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const [busy, setBusy] = useState(false);
  const usable = list.filter(p => p.capturedAt !== undefined && !p.aside);
  if (usable.length < 4) return null;
  const byMonth = new Map<number, PhotoView>();
  for (const p of usable) {
    const d = new Date(p.capturedAt!);
    const key = d.getFullYear() * 12 + d.getMonth();
    const cur = byMonth.get(key);
    const score = (x: PhotoView) => (x.status === 'selected' ? 100 : 0) + x.aiScore;
    if (!cur || score(p) > score(cur)) byMonth.set(key, p);
  }
  const months = [...byMonth.entries()].sort((a, b) => a[0] - b[0]).map(([, p]) => p);
  const film = months.length > 40 ? months.filter((_, i) => i % Math.ceil(months.length / 40) === 0) : months;
  const sorted = [...usable].sort((a, b) => a.capturedAt! - b.capturedAt!);
  const now = sorted[sorted.length - 1];
  const yearAgo = sorted.filter(p => p.capturedAt! <= now.capturedAt! - 300 * 86_400_000 && p.capturedAt! >= now.capturedAt! - 460 * 86_400_000);
  const then = (yearAgo.length ? yearAgo : sorted.slice(0, Math.max(1, Math.floor(sorted.length / 10)))).sort((a, b) => b.aiScore - a.aiScore)[0];
  const span = now.capturedAt! - then.capturedAt!;
  const pair = async () => {
    setBusy(true);
    try {
      const thenLabel = yearAgo.length ? tr('lx.pair.yearAgo') : String(new Date(then.capturedAt!).getFullYear());
      const blob = await makeLayoutCollage([then.id, now.id], 'pair', name, tr('lx.pair.sub'), [thenLabel, tr('lx.pair.now')]);
      if (blob) await shareCollage(blob, `cherrypic-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-atunci-azi.jpg`, appCaption(name, tr('lx.share.cta')));
    } finally { setBusy(false); }
  };
  const journal = async () => {
    setBusy(true);
    try {
      const bday = readBirthdays()[name];
      const blob = await makeJournal(name, usable, {
        title: tr('lx.journal.title', { name }),
        month: start => capitalizeFirst(monthLabel(start, locale)),
        age: start => {
          const a = bday ? ageAt(bday, start + 15 * 86_400_000) : null;
          return a ? tr(a.years > 0 ? (a.months > 0 ? 'lx.person.ageYm' : 'lx.person.ageY') : 'lx.person.ageM', { years: a.years, months: a.months, name }) : null;
        }
      });
      if (blob) await shareYearBook(blob, `cherrypic-jurnal-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`);
      else useStore.getState().setNotice(tr('lx.recap.failed'));
    } finally { setBusy(false); }
  };
  return (
    <div className="lx-chips">
      {usable.length >= 2 && <GrowthButton name={name} list={usable} />}
      <LookButton name={name} />
      <FirstsButton name={name} />
      {months.length >= 2 && <button className="lx-btn ghost small" disabled={busy} onClick={() => void journal()}>{tr('lx.journal.button', { name })}</button>}
      {film.length >= 4 && <StoryButton className="lx-btn ghost small" ids={film.map(p => p.id)} title={tr('lx.person.film', { name })} subtitle={`${new Date(film[0].capturedAt!).toLocaleDateString(intlTag(locale), { month: 'long', year: 'numeric' })} – ${tr('lx.pair.now').toLowerCase()}`} />}
      {span > 180 * 86_400_000 && <button className="lx-btn ghost small" disabled={busy} onClick={() => void pair()}>↔ {tr('lx.pair.button')}</button>}
    </div>
  );
}

/** Grupul omului: Familie, Prieteni, Colegi (o atingere din nou îl scoate). */
function GroupRow({ name }: { name: string }) {
  const tr = useTr();
  const [g, setG] = useState<PersonGroup | null>(() => readPersonGroups()[name] ?? null);
  return (
    <div className="lx-chips">
      {PERSON_GROUPS.map(x => (
        <button key={x} className={g === x ? 'lx-chip-btn on' : 'lx-chip-btn'} onClick={() => { const next = g === x ? null : x; setPersonGroup(name, next); setG(next); }}>
          {tr(`lx.group.${x}`)}
        </button>
      ))}
    </div>
  );
}

/** „🎂 Ziua lui”: ținută minte, ca Cherrypic să propună colajul cu câteva zile înainte. */
function BirthdayRow({ name }: { name: string }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const askPrompt = useStore(s => s.askPrompt);
  const setNotice = useStore(s => s.setNotice);
  const [b, setB] = useState<Birthday | undefined>(() => readBirthdays()[name]);
  const edit = async () => {
    const raw = await askPrompt(tr('lx.birthday.ask', { name }), b ? `${b.day}.${b.month}${b.year ? `.${b.year}` : ''}` : '', { confirmLabel: tr('lx.save') });
    if (raw === null) return;
    if (!raw.trim()) { writeBirthday(name, null); setB(undefined); return; }
    const parsed = parseBirthday(raw);
    if (!parsed) { setNotice(tr('lx.birthday.invalid')); return; }
    writeBirthday(name, parsed);
    setB(parsed);
  };
  return (
    <button className="lx-row button" onClick={() => void edit()}>
      <span><b>🎂 {b ? tr('lx.birthday.is', { name, date: formatBirthday(b, locale) }) : tr('lx.birthday.add', { name })}</b>
        <small>{tr('lx.birthday.sub')}</small></span>
      <span className="lx-chev" aria-hidden="true">›</span>
    </button>
  );
}

/**
 * „Caută-l pe Ami în toată galeria”: amprentele fețelor încă necitite, acum,
 * apoi recunoașterea; ce e sigur primește numele, ce e aproape se întreabă.
 */
function FindPersonButton({ name, count }: { name: string; count: number }) {
  const tr = useTr();
  const [busy, setBusy] = useState<string | null>(null);
  if (!canEmbedFaces()) return null;
  const run = async () => {
    setBusy('…');
    try {
      await embedMissingFaces((d, t) => setBusy(`${d}/${t}`));
      await autoNameFaces().catch(() => 0);
      useLx.getState().bumpFaces();
      const ask = (await suggestFaces(new Set(), 50).catch(() => [])).filter(f => f.name === name).length;
      const now = useStore.getState().photos.filter(p => p.personNames.includes(name)).length;
      useStore.getState().setNotice(tr('lx.people.found', { name, more: Math.max(0, now - count), ask }));
    } finally { setBusy(null); }
  };
  return (
    <button className="lx-btn ghost wide" disabled={busy !== null} onClick={() => void run()}>
      {busy ? `${tr('lx.people.searching', { name })} ${busy}` : `🔍 ${tr('lx.people.findAll', { name })}`}
    </button>
  );
}

function PersonView({ name, list, onBack, onRenamed }: { name: string; list: PhotoView[]; onBack: () => void; onRenamed: (n: string | null) => void }) {
  const tr = useTr();
  const correctPersonFaces = useStore(s => s.correctPersonFaces);
  const askPrompt = useStore(s => s.askPrompt);
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // „Pe luni”: cele mai bune 5 poze din fiecare lună, cu vârsta de atunci (albumul copilului).
  const [byMonth, setByMonth] = useState(false);
  // Grila întreagă a omului, paginată la derulare: un copil cu mii de poze
  // monta toate miniaturile dintr-o dată și pagina se deschidea cu o înghețare.
  const { shown: gridShown, sentinelRef } = usePaged(120);
  const locale = useStore(s => s.locale);
  const toggle = (id: string) => setPicked(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const apply = async (other?: boolean) => {
    const newName = other ? (await askPrompt(tr('lx.people.whoInstead'), '', { confirmLabel: tr('lx.save') }))?.trim() : undefined;
    if (other && !newName) return;
    setBusy(true);
    try {
      // Și fețele puse de aplicație care seamănă cu cele respinse, nu doar cele atinse
      // (raportat: o altă fetiță blondă rămânea în albumul „Ami” după „Nu e Ami”).
      const more = newName ? [] : await import('./faceIdentity').then(m => m.photosLikeRejected(name, [...picked])).catch(() => [] as string[]);
      await correctPersonFaces(name, [...new Set([...picked, ...more])], newName);
      useLx.getState().bumpFaces();
      setPicked(new Set());
      setEditing(false);
      if (picked.size >= list.length) onRenamed(null);
    } finally { setBusy(false); }
  };
  // Albumul s-a umplut cu alți oameni: omul alege o poză sigură, restul care nu seamănă pleacă.
  const keepLike = async () => {
    const ref = [...picked][0];
    setBusy(true);
    try {
      const { photosUnlike } = await import('./faceIdentity');
      const wrong = await photosUnlike(name, ref);
      const st = useStore.getState();
      if (wrong === null) { st.setNotice(tr('lx.people.keepLikeNoFace')); return; }
      if (!wrong.length) { st.setNotice(tr('lx.people.keepLikeNone', { name })); return; }
      if (!(await st.askConfirm(tr('lx.people.keepLikeConfirm', { count: wrong.length, name }), { confirmLabel: tr('lx.people.keepLikeGo') }))) return;
      await correctPersonFaces(name, wrong);
      useLx.getState().bumpFaces();
      setPicked(new Set());
      setEditing(false);
    } finally { setBusy(false); }
  };
  return (
    <div className="lx-screen">
      <header className="lx-head">
        <button className="lx-icon-btn" onClick={onBack} aria-label={tr('lx.back')}>‹</button>
        <h1 className="lx-title small">{name}</h1>
        <button className={editing ? 'lx-btn small primary' : 'lx-btn small ghost'} onClick={() => { setEditing(!editing); setPicked(new Set()); }}>
          {tr(editing ? 'lx.people.done' : 'lx.people.correct')}
        </button>
      </header>
      {editing && <p className="lx-hint">{tr('lx.people.correctHint', { name })}</p>}
      {!editing && <BirthdayRow name={name} />}
      {!editing && <GrowthStrip name={name} list={list} />}
      {!editing && <GroupRow name={name} />}
      {/* Pagina omului, organizată (raportat de Alin cu captură: zece butoane unul sub altul,
          pozele abia după ele). Sus, ce faci CU pozele lui; uneltele de corectat și de
          ascuns stau strânse, la „Unelte”; pozele urcă imediat dedesubt. */}
      {!editing && (
        <section className="lx-person-make">
          <h3 className="lx-people-head">{tr('lx.person.makeTitle', { name })}</h3>
          <KidRow name={name} list={list} />
          <PersonTimeButtons name={name} list={list} />
          <SharePersonButton name={name} list={list} />
        </section>
      )}
      {!editing && (
        <details className="lx-person-tools">
          <summary className="lx-people-head">{tr('lx.person.tools')}</summary>
          <FaceCheckButton name={name} />
          <FindPersonButton name={name} count={list.length} />
          <HidePersonToggle name={name} />
          {canMakePhoneAlbums() && list.some(p => p.status === 'selected') && (
            <button className="lx-btn ghost wide" onClick={() => void copyToPhoneAlbum(name, list.filter(p => p.status === 'selected'))}>{tr('lx.phone.personAlbum', { name })}</button>
          )}
        </details>
      )}
      {!editing && list.length >= 8 && (
        <div className="lx-seg small" role="tablist">
          <button role="tab" aria-selected={!byMonth} className={!byMonth ? 'on' : ''} onClick={() => setByMonth(false)}>{tr('lx.person.all')}</button>
          <button role="tab" aria-selected={byMonth} className={byMonth ? 'on' : ''} onClick={() => setByMonth(true)}>{tr('lx.person.byMonth')}</button>
        </div>
      )}
      {!editing && byMonth ? (() => {
        const groups = new Map<number, PhotoView[]>();
        for (const p of list) {
          const d = new Date(p.capturedAt ?? p.importedAt);
          const k = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k)!.push(p);
        }
        const bday = readBirthdays()[name];
        return [...groups.entries()].sort((a, b) => b[0] - a[0]).map(([start, ps]) => {
          const best = [...ps].sort((a, b) => Number(b.status === 'selected') - Number(a.status === 'selected') || b.aiScore - a.aiScore).slice(0, 5);
          const age = bday ? ageAt(bday, start + 15 * 86400000) : null;
          const ids = ps.map(x => x.id);
          return (
            <section key={start} className="lx-person-month">
              <h3 className="lx-wall-head">
                <span>{monthLabel(start, locale)}</span>
                <small>{tr('lx.person.monthCount', { count: ps.length })}</small>
                {age && <small>{tr(age.years > 0 ? (age.months > 0 ? 'lx.person.ageYm' : 'lx.person.ageY') : 'lx.person.ageM', { years: age.years, months: age.months, name })}</small>}
              </h3>
              <div className="lx-grid">
                {best.map(p => (
                  <button key={p.id} className={`lx-grid-cell ${p.status}`} onClick={() => useLx.getState().openViewer(ids, ids.indexOf(p.id))}
                    aria-label={`${new Date(photoTime(p)).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' })} · ${tr(`lx.wall.state.${p.status === 'selected' ? 'kept' : p.status === 'rejected' ? 'notToday' : 'waiting'}`)}`}>
                    <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
                  </button>
                ))}
              </div>
              {ps.length > best.length && (
                <button className="lx-link" onClick={() => useLx.getState().openViewer(ids, 0)}>{tr('lx.person.seeMonth', { count: ps.length })}</button>
              )}
            </section>
          );
        });
      })() : (
      <>
      <div className="lx-grid">
        {list.slice(0, gridShown).map(p => (
          <button key={p.id} className={`lx-grid-cell ${p.status}${editing ? ' picking' : ''}${picked.has(p.id) ? ' picked' : ''}`}
            onClick={() => (editing ? toggle(p.id) : useLx.getState().openViewer(list.map(x => x.id), list.indexOf(p)))}
            aria-label={`${new Date(photoTime(p)).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' })} · ${tr(`lx.wall.state.${p.status === 'selected' ? 'kept' : p.status === 'rejected' ? 'notToday' : 'waiting'}`)}`}>
            <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
            {editing && <span className="lx-face-check" aria-hidden="true">{picked.has(p.id) ? '✓' : ''}</span>}
          </button>
        ))}
      </div>
      {gridShown < list.length && <div ref={sentinelRef} aria-hidden="true" style={{ height: 1 }} />}
      </>
      )}
      {editing && picked.size > 0 && (
        <div className="lx-pickbar" role="region" aria-live="polite">
          <span>{tr('lx.people.picked', { count: picked.size })}</span>
          {picked.size === 1 && canEmbedFaces() && (
            <button className="lx-btn ghost small" disabled={busy} onClick={() => void keepLike()}>{tr('lx.people.keepLike')}</button>
          )}
          <button className="lx-btn ghost small" disabled={busy} onClick={() => void apply(true)}>{tr('lx.people.someoneElse')}</button>
          <button className="lx-btn primary small" disabled={busy} onClick={() => void apply()}>{tr('lx.people.notHim', { name })}</button>
        </div>
      )}
    </div>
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

/** „Cu cine seamănă {name}?” pe pagina omului. */
function LookButton({ name }: { name: string }) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="lx-btn ghost small" onClick={() => setOpen(true)}><Icon name="faces" size={16} /> {tr('lx.look.button', { name })}</button>
      {open && <LookalikeSheet name={name} onClose={() => setOpen(false)} />}
    </>
  );
}

/** „Premierele lui {name}” pe pagina omului. */
function FirstsButton({ name }: { name: string }) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="lx-btn ghost small" onClick={() => setOpen(true)}>① {tr('lx.firsts.of', { name })}</button>
      {open && <FirstsSheet name={name} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * „Trimite un colaj cu Mia”: cele mai reușite poze ale omului, într-o singură imagine de
 * trimis familiei. Fără Pro, mesajul duce și spre aplicație — așa află și alții de ea.
 */
function SharePersonButton({ name, list }: { name: string; list: PhotoView[] }) {
  const tr = useTr();
  const [busy, setBusy] = useState(false);
  const best = useMemo(() => list.filter(p => p.status === 'selected' && !p.aside)
    .sort((a, b) => beautyScore(b) - beautyScore(a)).slice(0, 6), [list]);
  if (best.length < 3) return null;
  return (
    <button className="lx-btn ghost wide" disabled={busy} onClick={() => {
      setBusy(true);
      void (async () => {
        const { makeCollage, shareCollage } = await import('./collage');
        const { shareCaption } = await import('./shareCards');
        const { isPremium } = await import('../core/entitlement');
        const title = tr('lx.people.collageTitle', { name });
        const blob = await makeCollage(best.map(p => p.id), title, tr('lx.story.count', { count: best.length }));
        if (blob) await shareCollage(blob, `cherrypic-${name}.jpg`, isPremium() ? title : shareCaption(title, tr('lx.share.cta')));
        else useStore.getState().setNotice(tr('lx.recap.failed'));
      })().catch(() => undefined).finally(() => setBusy(false));
    }}>{busy ? '…' : tr('lx.people.collage', { name })}</button>
  );
}

/** „Nu-l arăta în amintiri”: pozele rămân, doar nu mai apar în povești și în filmele făcute singure. */
function HidePersonToggle({ name }: { name: string }) {
  const tr = useTr();
  const [hidden, setHidden] = useState(() => hiddenPeople().has(name));
  return (
    <button className="lx-btn ghost wide" onClick={() => { setPersonHidden(name, !hidden); setHidden(!hidden); useStore.getState().setNotice(tr(hidden ? 'lx.hidePerson.shown' : 'lx.hidePerson.hidden', { name })); }}>
      {tr(hidden ? 'lx.hidePerson.show' : 'lx.hidePerson.hide', { name })}
    </button>
  );
}
