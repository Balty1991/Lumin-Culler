import { learningLine, useLearning } from './learning';
import { lazy, Suspense, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { todayMissingCount, useStore } from '../state/store';
import { startOfDay } from '../core/todayDigest';
import { readRitualDays, streakOf } from '../core/ritualStreak';
import { readTasteScore } from '../core/tasteScore';
import { readShadowState, shadowProgress } from '../core/shadowMode';
import { formatBytes } from '../core/freedSpace';
import { isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { openBatterySettings, readBatteryRestriction } from '../core/backgroundAnalysis';
import { isClipPlatform } from '../core/clip/clipEngine';
import { readLastVisit, returnVisitPrompt, writeLastVisit } from '../state/returnVisit';
import { openTasteQuiz } from '../state/tasteQuiz';
import { ProThisMonth } from '../ui/ProThisMonth';
import { plural, intlTag } from '../i18n';
import { useLx } from './lxStore';
import { useLxActions, useTr } from './context';
import { PaneActive, useLxPhotos, useTuckedPhotos } from './useLxPhotos';
import { groupDays, photoTime, type Day } from './days';
import { dayBreakdown, dayLabel, daySummary, monthInText, monthLabel } from './format';
import { reasonsFor } from './reasons';
import { minuteBatch, tomorrowText } from './minuteBatch';
import { isBeginner } from './beginner';
import { pickDayPhoto } from './dayPhoto';
import { coverFrom, heroAsksOlder, heroMode, splitQuiet, todayNumbers, MAX_QUIET, type HeroMode } from './todayPlan';
import { PhotoHero, useGlimpse, WallHero, type HeroCopy } from './TodayHero';
import { QuietList, useQuietItems } from './TodayQuiet';
import { StoryStrip, useStories } from './TodayStories';
import { useReaderYielding } from './readerYield';
import { continueOnLowBattery, continueWithoutTraining, lastReaderBlock, readerStarted, readerStopped, resumeGalleryReader, sampleOfToday, stopGalleryReader } from './galleryReader';
import { buildCoverage, useGalleryMonths } from './coverage';
import { monthsInOrder } from './pastMonth';
import { onThisDay } from './momentAlbums';
import { readTwin } from './twin';
import { buildMorningReport } from './morningReport';
import { paywallSilenced, setPaywallContext } from './paywallMoment';
import { burstFilmAvailable } from './burstFilm';
import { livePhotoAvailable } from './livePhoto';
import { ENGINES_READY_EVENT, engineReady, enginesFor, refreshEngines, useEngines, ESSENTIAL_ENGINES } from './engines';
import { useModelsState } from './aiModels';
import { dataMode, enginesWaitWaived, setDataMode, waiveEnginesWait } from './dataMode';
import { Orb } from './Orb';
import { Icon } from './icons';
import { Thumb } from './Thumb';
import { EnginesIntro } from './EnginesIntro';
import { SampleResultCard, useGuessIds } from './SampleFlow';
import { LumiFeed, seriesExtras } from './LumiFeed';
import { TrainingCard, useTraining } from './TrainingCard';
import { IsItThem, WhoIsThis } from './WhoIsThis';
import { StoryButton } from './Story';
import { pickStory } from './storyMotion';
import { MIN_STORY_PHOTOS } from './storyVideo';
import { LocalBadge } from './LocalBadge';
import { FilmCreator } from './FilmCreator';
import { RephotoSheet, canRephoto } from './Rephoto';
import { CapsuleCard } from './Capsule';
import { ForgottenCard, MissingCard } from './Insights';
import { BeenHereCard } from './Moments';
import { FamilyVote } from './FamilyVote';
import { LivePhotoSheet } from './LivePhoto';
import { YearCardSheet } from './YearCardSheet';
import type { PhotoView } from '../state/store';
import './v38-azi.css';
// Rândul „Creații” stă în „Mai multe”, strâns: codul Creațiilor (cu toate foile lor) nu mai
// intră în pornire, vine când se deschide (sau din timp, cu ecranele preîncărcate).
const StudioStrip = lazy(() => import('./Studio').then(m => ({ default: m.StudioStrip })));

/**
 * lumin/TodayScreen.tsx
 * „Azi” răspunde la o singură întrebare: ce am de făcut acum? Sus, poza zilei cu o propoziție
 * și un singur buton (todayPlan.ts alege care). Sub ea, cel mult trei rânduri liniștite. Tot
 * restul stă la „Mai multe” și se construiește abia când îl deschizi.
 *
 * UN SINGUR PAS PRINCIPAL (filmarea lui Alin, 16 dec.: șapte carduri unul sub altul, iar omul
 * nu știa ce să facă întâi): cardurile de sub erou nu au buton plin, vezi v38-azi.css.
 */
export function TodayScreen() {
  const tr = useTr();
  const { pick } = useLxActions();
  const photos = useLxPhotos();
  const progress = useStore(s => s.progress);
  const importing = useStore(s => s.supervisorImporting);
  const locale = useStore(s => s.locale);
  const importToday = useStore(s => s.importToday);
  const openSort = useLx(s => s.openSort);
  const openViewer = useLx(s => s.openViewer);
  const setTab = useLx(s => s.setTab);
  const active = useContext(PaneActive);
  const sorting = useLx(s => s.sortIds !== null) && active;
  const reader = useLx(s => s.reader);
  const readerResult = useLx(s => s.readerResult);
  // Citit după ce se închide ecranul de lucru, unde s-a aflat că telefonul n-are poze.
  const noPhotos = useLx(s => !s.workMode && lastReaderBlock() === 'empty');
  const sampling = useLx(s => s.sampling);
  const liveSample = useLx(s => s.sampleResult);
  const native = isNativeMediaLibraryAvailable();

  const todayStart = startOfDay();
  const days = useMemo(() => groupDays(photos), [photos]);
  const today = days.find(d => d.start === todayStart);
  const numbers = useMemo(() => todayNumbers(today), [today]);
  const minute = useMemo(() => minuteBatch(photos), [photos]);
  // Modul de început: doar esențialul până la primele decizii (vezi beginner.ts).
  const beginner = useMemo(() => isBeginner(photos), [photos]);
  const stories = useStories();
  const training = useTraining();
  const wait = useEnginesWait();

  // Cititorul galeriei lucrează în fundal: Azi rămâne Azi, cu o bară mică dedesubt.
  const busy = (!reader || reader.paused === 'import') && (importing || (!!progress && progress.phase !== 'finalizat'));
  const reading = !!reader && !reader.paused;
  const working = busy || (!!reader && reader.paused !== 'import' && reader.paused !== 'training');

  // A doua deschidere (Muse val 18, C1): „de la ultima vizită ai adus N poze”. Momentul vizitei
  // de dinainte se citește o dată, la montare, și se rescrie imediat.
  const [lastVisitAt] = useState(() => { const v = readLastVisit(); writeLastVisit(); return v; });
  const sinceLast = useMemo(() => {
    if (lastVisitAt === null || (today && today.waiting.length > 0)) return null;
    const ids = photos.filter(p => !p.aside && p.importedAt > lastVisitAt && (p.status === 'review' || p.status === 'pending' || p.status === 'candidate')).map(p => p.id);
    // Doar „ai adus poze noi și nehotărâte”: restanța veche o arată deja „Un minut azi”.
    return returnVisitPrompt({ now: Date.now(), lastVisitAt, importedSinceLastVisit: ids.length, undecided: 0, galleryNew: null })?.key === 'returnVisit.newImported' ? ids : null;
  }, [photos, lastVisitAt, today]);

  // Doar pozele de azi pe care aplicația chiar nu le are (vezi todayMissingCount).
  const [inGallery, setInGallery] = useState(0);
  useEffect(() => {
    if (!native || busy) return;
    let alive = true;
    void todayMissingCount().then(n => { if (alive && n !== null) setInGallery(n); }).catch(() => {});
    return () => { alive = false; };
  }, [native, busy, photos.length, todayStart]);

  // Recitit când se închide sortarea: atunci se notează ritualul. Odată cu pozele (PaneActive), nu înaintea lor.
  const ritual = useMemo(() => { void sorting; void active; const d = readRitualDays(); return { done: d.some(x => startOfDay(x) === todayStart), streak: streakOf(d) }; }, [sorting, active, todayStart]);
  const sampleShown = !reader && !!sampleOfToday(liveSample);
  const mode = heroMode({ photos, today, busy, reading: !!reader && reader.paused !== 'import' && reader.paused !== 'training', sampling, sampleShown, inGallery, ritualDone: ritual.done, training: !!training, minute: minute.cards });

  const sortToday = async () => {
    await importToday();
    const fresh = groupDays(useStore.getState().photos).find(d => d.start === todayStart);
    if (fresh?.waiting.length) openSort(fresh.waiting.map(p => p.id), tr('lx.sort.today'));
  };

  const [yearCard, setYearCard] = useState<{ blob: Blob; year: number } | null>(null);
  const openYear = (year: number) => {
    void import('./yearShare').then(m => m.buildYearCard(photos, year)).then(blob => { if (blob) setYearCard({ blob, year }); });
  };
  const { items, sheet } = useQuietItems({
    mode, stories, training, minute, todayStart, beginner, working, onYear: openYear, sinceLast
  });
  const status = <WorkStatus mode={mode} wait={wait} />;
  // Bara de lucru și rezultatul citirii țin și ele loc: sub erou rămân cel mult trei lucruri.
  const statusOn = !!wait || (!!reader && reader.paused !== 'import');
  const resultOn = !!readerResult && !reader;
  const { shown, rest } = splitQuiet(items, mode === 'sample' ? 0 : MAX_QUIET - Number(statusOn) - Number(resultOn), undefined, heroAsksOlder(mode));

  const glimpse = useGlimpse(native && !photos.length);
  const date = `${dayLabel(todayStart, locale)}${ritual.streak > 1 ? ` · ${tr('lx.streak', { count: ritual.streak })}` : ''}`;
  const newest = useMemo(() => (mode === 'reading' || mode === 'empty' ? [...photos].filter(p => !p.aside).sort((a, b) => b.importedAt - a.importedAt).slice(0, 9) : []), [mode, photos]);
  const hero = useMemo(() => heroFor(mode, { photos, today, numbers, minute: minute.ids, days, memory: stories.find(s => s.kind === 'memory') }), [mode, photos, today, numbers, minute, days, stories]);

  // Eroul e și începutul poveștii: poza mare, atinsă, crește și restul curg după ea.
  const story = useMemo(() => {
    const list = pickStory((hero.story ?? hero.strip).filter(p => p.status === 'selected'), hero.cover?.id);
    if (list.length < MIN_STORY_PHOTOS || mode === 'sample') return undefined;
    const ofToday = mode === 'choose' || mode === 'done';
    const title = hero.years ? tr(hero.years === 1 ? 'lx.onThisDay' : 'lx.onThisDay.other', { years: hero.years })
      : hero.week ? tr('lx.hero.weekBest') : dayLabel(ofToday ? todayStart : photoTime(list[0]), locale);
    return {
      label: tr(ofToday ? 'v40.wow.story.day' : 'v40.wow.story.see'),
      go: () => useLx.getState().openStory({ ids: list.map(p => p.id), title, sub: tr('lx.hero.count', { count: list.length }), first: hero.cover?.id })
    };
  }, [hero, mode, tr, todayStart, locale]);

  // Ziua gata spune și ce urmează, altfel nimic nu te aduce înapoi.
  const tomorrow = useMemo(() => (mode === 'done' || (mode === 'rest' && ritual.done) ? tomorrowText(photos, tr, undefined, !!training) : ''), [mode, ritual.done, photos, tr, training]);
  const copy: HeroCopy = (() => {
    const see = (list: readonly PhotoView[]) => () => openViewer(list.map(p => p.id), 0);
    const made = tr(plural(numbers.made, 'lx.today.from.one', 'lx.today.from'), { count: numbers.made });
    switch (mode) {
      case 'reading': {
        const p = busy && progress ? { done: progress.done, total: progress.total } : reader;
        return {
          title: tr(busy && progress?.phase === 'citire' ? 'v38.azi.read.open' : busy && progress?.phase === 'grupare' ? 'v39.om.read.compare' : 'v38.azi.read.title'),
          accent: p && p.total > 0 ? tr('lx.today.progress', { done: p.done, total: p.total }) : undefined,
          sub: tr(sampling ? 'lx.sample.readingSub' : 'v38.azi.read.sub')
        };
      }
      case 'empty':
        // Citirea a găsit telefonul fără poze: „o galerie plină de povești” ar fi fals.
        if (native && !reader && !working && noPhotos) return { title: tr('v40.test.noPhotos'), sub: tr('lx.work.block.empty'), cta: { label: tr('v38.azi.empty.cta'), go: () => void resumeGalleryReader() } };
        if (native) return {
          title: glimpse ? tr('v38.azi.empty.found', { count: glimpse.total }) : tr('v38.azi.empty.title'),
          accent: tr('v38.azi.empty.accent'),
          sub: glimpse?.year ? tr('v38.azi.empty.since', { year: glimpse.year }) : tr('v38.azi.empty.sub'),
          // Cât se descarcă motoarele, citirea pornește singură: niciun buton care nu face nimic.
          cta: wait ? undefined : { label: tr('v38.azi.empty.cta'), go: () => void resumeGalleryReader() }
        };
        return { title: tr('v38.azi.web.title'), accent: tr('v38.azi.empty.accent'), sub: tr('v38.azi.web.sub'), cta: { label: tr('lx.addPhotos'), go: pick } };
      case 'sample':
        return { title: tr('v38.azi.sample.title'), sub: tr('v38.azi.sample.accent') };
      case 'fresh':
        return { title: tr(plural(inGallery, 'lx.today.new.one', 'lx.today.new'), { count: inGallery }), sub: tr('lx.today.newSub'), cta: { label: tr('lx.today.letAi'), go: () => void sortToday() } };
      case 'choose': {
        const n = numbers.worth.length, u = numbers.unsure.length;
        const ids = (ritual.done || numbers.made < 3 ? numbers.unsure : today?.photos.filter(p => !p.aside) ?? []).map(p => p.id);
        // Un minut înseamnă un minut: la multe poze butonul spune câte sunt.
        const label = ritual.done ? tr('v38.azi.choose.rest', { count: ids.length }) : ids.length === 1 ? tr('v38.azi.choose.one') : ids.length <= 20 ? tr('v38.azi.choose.minute') : tr('v38.azi.choose.all', { count: ids.length });
        return {
          title: made,
          accent: n > 0 ? tr(n === numbers.made ? (n === 1 ? 'v38.azi.worth.single' : 'v38.azi.worth.every') : n === 1 ? 'v38.azi.worth.one' : 'v38.azi.worth', { count: n })
            : tr(numbers.looking > 0 ? 'lx.today.keptNone.busy' : numbers.made === 1 ? 'v38.azi.unsure.single' : 'v38.azi.unsure.all'),
          sub: n > 0 && u > 0 ? tr(u === 1 ? 'v38.azi.unsure.one' : 'v38.azi.unsure', { count: u }) : undefined,
          cta: { label, go: () => (ritual.done || numbers.made < 3 ? openSort(ids, tr('lx.sort.today')) : openSort(ids, tr('lx.ritual60.title'), true)) },
          paper: n >= 2 ? { title: tr('v38.azi.paper.day', { count: n }), cta: ritual.done || ids.length < 3 ? undefined : tr('v38.azi.paper.choose', { count: ids.length }) } : undefined
        };
      }
      case 'done': {
        const kept = today?.kept ?? [];
        const list = kept.length ? kept : today?.photos.filter(p => !p.aside) ?? [];
        return {
          title: made, accent: !kept.length ? tr('v38.azi.done.none')
            // „Ai păstrat” doar când omul a hotărât; altfel e alegerea AI-ului și o spunem așa.
            : kept.some(p => p.aiDecided !== false) ? tr(kept.length === 1 ? 'lx.today.kept.one' : 'lx.today.kept', { count: kept.length })
            : tr(kept.length === 1 ? 'v38.azi.done.one' : 'v38.azi.done', { count: kept.length }),
          sub: tomorrow, cta: { label: tr('v38.azi.done.cta'), go: see(list) },
          paper: kept.length >= 2 ? { title: tr('v38.azi.paper.day', { count: kept.length }) } : undefined
        };
      }
      case 'captures':
        // Azi doar capturi: „Din 27 de poze, am ales 0” părea o greșeală (raportat cu captură).
        return { title: tr('lx.today.onlyAside', { count: today?.aside.length ?? 0 }), sub: tr('v38.azi.captures.sub'), cta: { label: tr('v38.azi.captures.cta'), go: see(today?.aside ?? []) } };
      case 'train':
        return { title: tr('v38.azi.train.title'), accent: tr('v38.azi.train.accent', { count: training?.left ?? 0 }), sub: tr('v38.azi.train.sub', { total: photos.length }), cta: { label: tr('lx.train.go'), go: () => training?.start() } };
      case 'minute':
        // O lună, pe numele ei, nu grămada întreagă: „din 3.240 de poze nehotărâte” îi făcea pe oameni să renunțe.
        if (minute.month !== null) return { title: tr('v38.azi.none.title'), accent: tr('v41.past.hero', { month: monthInText(minute.month, locale) }), sub: tr('v41.past.ask', { count: minute.ids.length }), cta: { label: tr('v38.azi.minute.cta'), go: () => openSort(minute.ids, monthLabel(minute.month!, locale), true, true, minute.month) } };
        return { title: tr('v38.azi.none.title'), accent: tr('v38.azi.minute.accent', { count: minute.ids.length }), sub: minute.left > minute.ids.length ? tr('v38.azi.minute.sub', { count: minute.left }) : undefined, cta: { label: tr('v38.azi.minute.cta'), go: () => openSort(minute.ids, tr('lx.minute.title'), true) } };
      default: {
        const list = hero.cover ? [hero.cover, ...hero.strip.filter(p => p.id !== hero.cover!.id)] : hero.strip;
        const cta = list.length ? { label: tr('lx.story.see'), go: see(list) } : { label: tr(native ? 'lx.today.checkGallery' : 'lx.addPhotos'), go: () => { if (native) void sortToday(); else pick(); } };
        if (hero.years) return { title: tr(hero.years === 1 ? 'v38.azi.memory.one' : 'v38.azi.memory', { years: hero.years }), sub: tr('lx.story.count', { count: list.length }), cta };
        return { title: tr(ritual.done ? 'v38.azi.rest.done' : 'v38.azi.none.title'), sub: ritual.done ? tomorrow : !hero.cover ? tr('lx.today.emptySub') : hero.week ? tr('lx.hero.weekBest') : dayLabel(photoTime(hero.cover), locale), cta };
      }
    }
  })();

  const wall = mode === 'reading' || mode === 'empty';
  const readingNow = busy && progress ? progress : reader;
  return (
    <div className="lx-screen lx-today v38-azi" data-mode={mode}>
      {wall
        ? <WallHero copy={copy} date={date} photos={newest} urls={glimpse?.urls} progress={mode === 'reading' && readingNow ? { done: readingNow.done, total: readingNow.total } : undefined} />
        : <PhotoHero copy={copy} date={date} cover={mode === 'sample' ? null : hero.cover} strip={mode === 'sample' ? [] : hero.strip} story={story} short={mode === 'sample'}
            extra={mode === 'done' && today ? <DayExtras day={today} cover={hero.cover} hasStory={!!story} /> : undefined} />}

      <EnginesIntro />
      <div className="v38-under">
        {status}
        {resultOn && <ReaderResultCard />}
        <SampleResultCard />
        {/* La primele poze, restul zilei stă la „Mai multe”, iar întrebarea de la prima privire dispărea de tot (raportat cu filmare). */}
        {!working && (beginner || mode === 'sample') && <WhoIsThis />}
        <QuietList items={shown} />
      </div>
      {sheet}
      {yearCard && <YearCardSheet blob={yearCard.blob} year={yearCard.year} onClose={() => setYearCard(null)} />}

      {photos.length > 0 && <More>
        <QuietList items={rest} />
        {today && today.photos.length > 0 && <DayInFull day={today} />}
        {training && mode !== 'train' && <TrainingCard state={training} />}
        <MorningOffer />
        {!working && !beginner && !training && <LumiFeed />}
        {!beginner && <OnThisDay />}
        {!beginner && <StoryStrip stories={stories} />}
        <GallerySection />
        {!working && !beginner && mode !== 'sample' && <WhoIsThis />}
        {!working && !beginner && <IsItThem />}
        {!beginner && <Suspense fallback={null}><StudioStrip /></Suspense>}
        {!beginner && <><ForgottenCard /><WeekVote /><BeenHereCard /><CapsuleCard /><MissingCard /></>}
        <ProThisMonth variant="today" />
        <PastDays days={days} todayStart={todayStart} onAll={() => setTab('days')} />
      </More>}
      {/* Ce ne deosebește rămâne la vedere (cerut), dar liniștit, la capătul paginii. */}
      <div className="v38-local"><LocalBadge /></div>
    </div>
  );
}

/** Poza mare și banda pentru fiecare fel de erou. Doar poze care pot fi coperte (coverable.ts). */
function heroFor(mode: HeroMode, d: {
  photos: readonly PhotoView[]; today?: Day<PhotoView>; numbers: ReturnType<typeof todayNumbers>; minute: readonly string[];
  days: readonly Day<PhotoView>[]; memory?: { photos: PhotoView[]; cover: PhotoView; years?: number };
}): { cover: PhotoView | null; strip: PhotoView[]; /** Din ce se face povestea, când nu e chiar banda. */ story?: PhotoView[]; years?: number; week?: boolean } {
  const recent = () => {
    const week = pickDayPhoto(d.photos);
    if (week) return { cover: week.photo, strip: week.list, week: true };
    const last = d.days.find(x => x.kept.length > 0);
    return last ? { cover: coverFrom(last.kept), strip: last.kept } : { cover: coverFrom(d.photos.slice(0, 400)), strip: [] };
  };
  switch (mode) {
    case 'choose': {
      const strip = d.numbers.worth.length ? d.numbers.worth : d.numbers.unsure;
      return { cover: coverFrom(strip) ?? coverFrom(d.numbers.unsure), strip };
    }
    case 'done': {
      const strip = d.today?.kept.length ? d.today.kept : d.today?.photos.filter(p => !p.aside) ?? [];
      return { cover: coverFrom(strip), strip };
    }
    case 'minute': {
      const byId = new Map(d.photos.map(p => [p.id, p]));
      const strip = d.minute.map(id => byId.get(id)).filter((p): p is PhotoView => !!p);
      // Mare, o poză păstrată: cele nehotărâte sunt tocmai cele îndoielnice (mișcate, întunecate).
      const r = recent();
      return { cover: r.cover ?? coverFrom(strip), strip, story: r.strip, week: 'week' in r && r.week };
    }
    case 'rest':
      return d.memory ? { cover: coverFrom(d.memory.photos) ?? d.memory.cover, strip: d.memory.photos, years: d.memory.years ?? 1 } : recent();
    default:
      return { cover: recent().cover, strip: [] };
  }
}

/** Ziua gata: filmul și „Poza vie”, ca butoane mici, sub cel principal. */
function DayExtras({ day, cover, hasStory }: { day: Day<PhotoView>; cover: PhotoView | null; hasStory: boolean }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const [live, setLive] = useState(false);
  const canLive = livePhotoAvailable() && !!cover?.mediaUri;
  const ids = day.kept.map(p => p.id);
  // Povestea e deja pe poza mare: trei butoane porneau aceeași poveste.
  const showStory = !hasStory && ids.length >= 2;
  if (!canLive && !showStory) return null;
  return (
    <div className="v38-extras">
      {live && cover && <LivePhotoSheet photoId={cover.id} onClose={() => setLive(false)} />}
      {canLive && <button className="v38-glass" onClick={() => setLive(true)}>{tr('lx.live.title')}</button>}
      {showStory && <StoryButton className="v38-glass" ids={ids.slice(0, 12)} title={dayLabel(day.start, locale)} subtitle={tr('lx.hero.count', { count: ids.length })} />}
    </div>
  );
}

/** „Mai multe”: se construiește la prima deschidere, apoi rămâne. Azi pornește fără cele 15 carduri. */
function More({ children }: { children: ReactNode }) {
  const tr = useTr();
  const [seen, setSeen] = useState(false);
  return (
    <details className="lx-more v38-more" onToggle={e => { if (e.currentTarget.open) setSeen(true); }}>
      <summary><span><b>{tr('lx.today.more')}</b><small>{tr('v38.azi.more.sub')}</small></span></summary>
      {seen && <div className="v38-more-body">{children}</div>}
    </details>
  );
}

/** Din raportul de dimineață: cu multe poze rămase de ieri, ce ar face Pro. Tace după un refuz. */
function MorningOffer() {
  const tr = useTr();
  const photos = useLxPhotos();
  const premiumLocked = useStore(s => s.premiumLocked);
  const waiting = useMemo(() => buildMorningReport(photos)?.waiting.length ?? 0, [photos]);
  if (!premiumLocked || waiting < 5 || new Date().getHours() >= 12 || paywallSilenced()) return null;
  return (
    <button className="lx-link lx-trial-link" onClick={() => { setPaywallContext(tr('lx.morning.offer', { count: waiting })); useStore.getState().gatePremium('acceptAll'); }}>{tr('lx.morning.pro')}</button>
  );
}

/** Ziua, pe larg: cifrele pe nume, ce s-a pus deoparte și pozele alese, cu motivul. */
function DayInFull({ day }: { day: Day<PhotoView> }) {
  const tr = useTr();
  const setTab = useLx(s => s.setTab);
  const setOpenDay = useLx(s => s.setOpenDay);
  const open = () => { setTab('days'); setOpenDay(day.start); };
  return (
    <section className="lx-section">
      <div className="lx-section-head">
        <h2>{tr('v38.azi.day')}</h2>
        <button className="lx-link" onClick={open}>{tr('lx.seeDay')}</button>
      </div>
      {/* Cifrele zilei spuse pe nume (raportat: „scrie 15, dar în dreapta sunt 10”). */}
      {/* Fără nicio poză hotărâtă sau de hotărât, „0 păstrate, vezi care și de ce” nu ducea nicăieri (raportat). */}
      {day.kept.length + day.waiting.length + day.rejected.length > 0 && <button className="lx-today-break" onClick={open}>{dayBreakdown(day, tr)} <b>{tr('lx.today.seeAll')} ›</b></button>}
      {day.aside.length > 0 && <p className="lx-sub">{tr(plural(day.aside.length, 'lx.today.asideSep.one', 'lx.today.asideSep'), { count: day.aside.length })}</p>}
      {/* „Nu păstrez” nu înseamnă șters (raportat: „nu e clar ce se șterge”): spus pe față. */}
      {day.rejected.length > 0 && <p className="lx-sub">{tr('lx.today.outNote')}</p>}
      {day.kept.length > 0 && (
        <div className="lx-picks" role="list">
          {day.kept.map((p, i) => (
            <button key={p.id} role="listitem" className="lx-pick" onClick={() => useLx.getState().openViewer(day.kept.map(k => k.id), i)}>
              <Thumb id={p.id} lqip={p.lqip} edits={p.edits} className="lx-pick-img" />
              <span className="lx-pick-why">
                {reasonsFor(p).filter(r => r.tone === 'good').slice(0, 1).map(r => tr(r.key))[0] ?? tr('lx.day.whyKept')}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function PastDays({ days, todayStart, onAll }: { days: readonly Day<PhotoView>[]; todayStart: number; onAll: () => void }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const past = days.filter(d => d.start < todayStart).slice(0, 4);
  if (!past.length) return null;
  return (
    <section className="lx-section">
      <div className="lx-section-head">
        <h2>{tr('lx.today.past')}</h2>
        <button className="lx-link" onClick={onAll}>{tr('lx.all')}</button>
      </div>
      <div className="lx-daylist">
        {past.map(d => (
          <button key={d.start} className="lx-dayrow" onClick={() => { useLx.getState().setTab('days'); useLx.getState().setOpenDay(d.start); }}>
            <div className="lx-dayrow-thumbs" aria-hidden="true">
              {(d.kept.length ? d.kept : d.photos).slice(0, 3).map(p => <Thumb key={p.id} id={p.id} lqip={p.lqip} edits={p.edits} />)}
            </div>
            <div className="lx-dayrow-text">
              <b>{dayLabel(d.start, locale, 'short')}</b>
              <span>{daySummary(d, tr)}</span>
            </div>
            {d.waiting.length > 0 ? <span className="lx-pill warm">{d.waiting.length}</span> : <span className="lx-pill ok">✓</span>}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Ce lucrează acum Cherrypic: motoarele, pauza de antrenament sau citirea galeriei. */
function WorkStatus({ mode, wait }: { mode: HeroMode; wait: ReturnType<typeof useEnginesWait> }) {
  const tr = useTr();
  const reader = useLx(s => s.reader);
  const sampling = useLx(s => s.sampling);
  const yielding = useReaderYielding(!!reader);
  if (wait) return <EnginesWaitCard wait={wait} />;
  if (!reader || reader.paused === 'import') return null;
  if (reader.paused === 'training') return (
    <section className="lx-card lx-reader lx-train-pause" role="status">
      <span className="lx-eyebrow">{tr('lx.trainPause.eyebrow')}</span>
      <b>{tr('lx.trainPause.title', { count: reader.done })}</b>
      <span>{tr('lx.trainPause.sub', { left: reader.total - reader.done })}</span>
      <div className="lx-train-pause-actions">
        <button className="lx-btn ghost" onClick={openTasteQuiz}>{tr('lx.brain.train')}</button>
        <button className="lx-btn ghost small" onClick={continueWithoutTraining}>{tr('lx.trainPause.skip')}</button>
      </div>
    </section>
  );
  // Când progresul e chiar eroul, cardul rămâne doar cu butoanele: aceeași cifră nu se spune de două ori.
  const inHero = mode === 'reading' && !reader.paused;
  return (
    <section className="lx-card lx-reader compact" role="status">
      {/* Compact (raportat: „aici se mai poate economisi spațiu”): titlul și „Oprește” pe un rând. */}
      <div className="lx-reader-head">
        <div>
          <span className="lx-eyebrow">{tr('lx.reader.eyebrow')}</span>
          {!inHero && <b>{tr(reader.paused === 'battery' ? 'lx.reader.paused' : reader.paused === 'charging' ? 'lx.reader.waitCharge' : sampling ? 'lx.sample.reading' : 'lx.reader.title', { done: reader.done, total: reader.total })}</b>}
        </div>
        {reader.paused === 'battery' && <button className="lx-btn ghost small" onClick={continueOnLowBattery}>{tr('lx.reader.continue')}</button>}
        <button className="lx-btn ghost small" onClick={stopGalleryReader}>■ {tr('lx.reader.stop')}</button>
      </div>
      {!inHero && <div className="lx-progress small"><i style={{ width: `${reader.total ? Math.round((reader.done / reader.total) * 100) : 0}%` }} /></div>}
      {!inHero && <span>{tr(sampling ? 'lx.sample.readingSub' : yielding && !reader.paused ? 'lx.reader.pausedUser' : 'lx.reader.sub')}</span>}
      {!sampling && !reader.paused && <button className="lx-btn ghost small" onClick={() => useLx.getState().setWorkMode(true)}>{tr('lx.work.open')}</button>}
      {!reader.paused && reader.total - reader.done > 200 && <span className="lx-reader-fast">{reader.fast ? tr('lx.reader.fast') : tr('lx.reader.fastTip')}</span>}
      <BatteryHint />
    </section>
  );
}

/**
 * Finalul primei citiri: oferta Pro pe cifrele omului (câte poze în plus, cât spațiu).
 * Citirea nu deschide singură oferta (Muse val 3, T2-2, regula R2): rămâne cardul cu buton.
 */
function ReaderResultCard() {
  const tr = useTr();
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const premiumLocked = useStore(s => s.premiumLocked);
  const gatePremium = useStore(s => s.gatePremium);
  const setTab = useLx(s => s.setTab);
  const stored = useLx(s => s.readerResult);
  // Cifrele de pe card se numără acum, nu la sfârșitul citirii: analiza din fundal și omul le mai schimbă
  // (văzut: „am ales 33” pe Azi, 32 în Galerie).
  const readerResult = useMemo(() => {
    if (!stored) return null;
    return { ...stored, kept: photos.filter(p => p.status === 'selected').length, waiting: photos.filter(p => !p.aside && (p.status === 'review' || p.status === 'pending' || p.status === 'candidate')).length };
  }, [stored, photos]);
  const setReaderResult = useLx(s => s.setReaderResult);
  const readOffer = useMemo(() => {
    if (!readerResult || !premiumLocked) return null;
    const { sets, extras } = seriesExtras(photos);
    if (extras.length < 5 && readerResult.waiting < 20) return null;
    const size = extras.reduce((s, p) => s + (p.sizeBytes ?? 0), 0);
    const text = extras.length >= 5
      ? tr('lx.reader.offer', { extras: extras.length, sets, size: formatBytes(size, locale), waiting: readerResult.waiting })
      : tr('lx.reader.offerWaiting', { waiting: readerResult.waiting });
    // Înainte / după, pe pozele omului: cât are acum și cât ar rămâne după curățenie.
    const visible = photos.filter(p => !p.aside);
    const leaving = new Set([...extras.map(p => p.id), ...visible.filter(p => p.status === 'rejected').map(p => p.id)]);
    const before = visible.length;
    const after = Math.max(0, before - leaving.size);
    const sample = extras.slice(0, 5);
    return { text, before, after, sample, size, free: extras.length >= 5 };
  }, [readerResult, premiumLocked, photos, tr, locale]);
  if (!readerResult) return null;
  return (
    <section className="lx-card lx-auto-result" role="status">
      <button className="lx-auto-close" onClick={() => setReaderResult(null)} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
      <span className="lx-eyebrow">{tr('lx.work.done')}</span>
      <b>{tr('lx.reader.doneTitle', { total: readerResult.total })}</b>
      <span>{tr('lx.reader.doneSub', { kept: readerResult.kept, waiting: readerResult.waiting })}</span>
      {readOffer && <span className="lx-read-offer">{readOffer.text}</span>}
      {readOffer && readOffer.before > readOffer.after && (
        <div className="lx-ba" aria-label={tr('lx.reader.baLabel', { before: readOffer.before, after: readOffer.after })}>
          <div className="lx-ba-row"><span>{tr('lx.reader.baNow')}</span><i style={{ width: '100%' }} /><b>{readOffer.before}</b></div>
          <div className="lx-ba-row clean"><span>{tr('lx.reader.baClean')}</span><i style={{ width: `${Math.max(8, Math.round((readOffer.after / readOffer.before) * 100))}%` }} /><b>{readOffer.after}</b></div>
          {readOffer.sample.length > 0 && (
            <div className="lx-ba-strip">
              {readOffer.sample.map(p => <span key={p.id}><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /><em aria-hidden="true">✕</em></span>)}
              {readOffer.size > 0 && <small>{tr('lx.reader.baFree', { size: formatBytes(readOffer.size, locale) })}</small>}
            </div>
          )}
        </div>
      )}
      <div className="lx-decide-actions">
        <button className="lx-btn ghost" onClick={() => { setReaderResult(null); setTab('days'); }}>{tr('lx.reader.see')}</button>
        {/* Seriile sunt gratuite: butonul lor duce la Ordine, nu la ofertă. */}
        {readOffer && (readOffer.free
          ? <button className="lx-btn ghost" onClick={() => { setReaderResult(null); setTab('clean'); }}>{tr('lx.clean.title')}</button>
          : <button className="lx-btn ghost" onClick={() => { setPaywallContext(readOffer.text); gatePremium('acceptAll'); }}>{tr('lx.feed.proGo')}</button>)}
      </div>
    </section>
  );
}

/** „Galeria ta: 34% sortată” — un rând pe Azi, cu drum spre Galerie → Luni — și cardul AI-ului. Fără niciunul, nici titlul. */
function GallerySection() {
  const tr = useTr();
  const setTab = useLx(s => s.setTab);
  const guessing = useGuessIds().length > 0;
  const photos = useLxPhotos();
  const progress = useStore(s => s.progress);
  const busy = !!progress && progress.phase !== 'finalizat';
  const counts = useGalleryMonths(busy ? -1 : photos.length, useTuckedPhotos());
  const pilot = useMemo(() => ({ proposals: readShadowState().proposals.length }), [photos]); // eslint-disable-line react-hooks/exhaustive-deps -- se recitește când se schimbă galeria
  const twin = readTwin();
  const learning = useLearning();
  const score = readTasteScore();
  const hasStatus = !!counts && counts.size > 0;
  if (!hasStatus && guessing) return null;
  return (
    <section className="lx-section">
      <div className="lx-section-head"><h2>{tr('lx.today.galleryGroup')}</h2></div>
      <div className="lx-today-group">
        {hasStatus && <GalleryStatus counts={counts} />}
        {/* Cât se vede „Te-am ghicit?”, al doilea card „AI-ul tău” (cu altă chemare) doar încurca. */}
        {!guessing && (
          <button className="lx-card lx-ai-mini" onClick={() => setTab('ai')}>
            <Orb mood="learn" size={44} />
            <div>
              <b>{tr('lx.brain.title')}</b>
              {/* Pilotul vizibil pe Azi (Muse val 18, C5): propunerile de verificat întâi, apoi progresul. */}
              <span>{pilot.proposals > 0 ? tr('lx.pilot.mini.proposals', { count: pilot.proposals })
                : learning && learning.left > 0 && learning.done > 0 ? learningLine(learning, tr)
                : twin.percent !== null ? tr('lx.twin.percent', { percent: twin.percent }) : score.total > 0 ? tr('lx.brain.miniScore', { hits: score.hits, total: score.total }) : tr('lx.brain.miniTrain')}</span>
            </div>
            <span className="lx-chev" aria-hidden="true">›</span>
          </button>
        )}
      </div>
    </section>
  );
}

function GalleryStatus({ counts }: { counts: NonNullable<ReturnType<typeof useGalleryMonths>> }) {
  const tr = useTr();
  const photos = useLxPhotos();
  const setTab = useLx(s => s.setTab);
  const setView = useLx(s => s.setGalleryView);
  const rows = useMemo(() => buildCoverage(counts, photos), [counts, photos]);
  const order = useMemo(() => monthsInOrder(rows, photos), [rows, photos]);
  const gallery = rows.reduce((a, r) => a + r.inGallery, 0);
  const sorted = rows.reduce((a, r) => a + r.seen - r.waiting, 0);
  const unsorted = Math.max(0, gallery - sorted);
  const percent = gallery ? Math.round((sorted / gallery) * 100) : 0;
  return (
    <button className="lx-card lx-gallery-status" onClick={() => { setTab('days'); setView('months'); }}>
      <div>
        <b>{unsorted === 0 ? tr('lx.coverage.done') : tr('lx.coverage.title', { percent })}</b>
        <span>{unsorted === 0 ? tr('lx.coverage.doneSub', { total: gallery }) : tr(rows.some(r => r.inGallery > r.seen) ? 'v40.test.coverage.unread' : 'lx.coverage.sub', { unsorted, total: gallery })}</span>
        {order.count > 1 && <span>{tr('v41.past.progress', order)}</span>}
        <div className="lx-progress small"><i style={{ width: `${percent}%` }} /></div>
      </div>
      <span className="lx-chev" aria-hidden="true">›</span>
    </button>
  );
}

/** „Acum un an”: cele mai bune poze din aceeași zi, din anii trecuți. */
function OnThisDay() {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const photos = useLxPhotos();
  const memories = useMemo(() => onThisDay(photos), [photos]);
  // „Acum un an”, ca mini-film: creatorul se deschide cu pozele amintirii (trecere lină, muzică).
  const [filmFor, setFilmFor] = useState<string[] | null>(null);
  const [redo, setRedo] = useState<{ id: string; at?: number } | null>(null);
  if (!memories.length) return null;
  return (
    <>
      {filmFor && <FilmCreator startId={filmFor[0]} initialIds={filmFor} initialTransition="fade" onClose={() => setFilmFor(null)} />}
      {redo && <RephotoSheet photoId={redo.id} takenAt={redo.at} onClose={() => setRedo(null)} />}
      {memories.map(m => {
        const title = tr(m.years === 1 ? 'lx.onThisDay' : 'lx.onThisDay.other', { years: m.years });
        const best = m.photos[0];
        const showRedo = canRephoto() && !!best;
        return (
          <section key={m.years} className="lx-section">
            <div className="lx-section-head"><h2>{title}</h2>
              <span className="lx-memory-actions">
                {showRedo && (
                  <button className="lx-link lx-memory-film" onClick={() => setRedo({ id: best.id, at: best.capturedAt })}>
                    {tr('lx.rephoto.title')}
                  </button>
                )}
                {burstFilmAvailable() && m.photos.length >= 2 && <button className="lx-link lx-memory-film" onClick={() => setFilmFor(m.photos.map(p => p.id))}><Icon name="film" size={16} /> {tr('lx.onThisDay.film')}</button>}
              </span>
            </div>
            <div className="lx-memory">
              {m.photos.map(p => (
                <button key={p.id} onClick={() => useLx.getState().openViewer(m.photos.map(x => x.id), m.photos.indexOf(p))}
                  aria-label={`${new Date(photoTime(p)).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' })} · ${tr(`lx.wall.state.${p.status === 'selected' ? 'kept' : p.status === 'rejected' ? 'notToday' : 'waiting'}`)}`}>
                  <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

/** Cea mai mare rafală din ultimele 7 zile: votul trece telefonul din mână în mână. */
function WeekVote() {
  const tr = useTr();
  const photos = useLxPhotos();
  const [open, setOpen] = useState(false);
  const series = useMemo(() => {
    const week = Date.now() - 7 * 86_400_000;
    const groups = new Map<string, typeof photos>();
    for (const p of photos) {
      if (!p.groupId || p.aside || photoTime(p) < week) continue;
      const g = groups.get(p.groupId);
      if (g) g.push(p); else groups.set(p.groupId, [p]);
    }
    return [...groups.values()].filter(g => g.length >= 3).sort((a, b) => b.length - a.length)[0];
  }, [photos]);
  if (!series) return null;
  return (
    <>
      <button className="lx-card lx-gallery-status" onClick={() => setOpen(true)}>
        <div>
          <b>{tr('lx.vote.week')}</b>
          <span>{tr('lx.vote.weekSub', { count: series.length })}</span>
        </div>
        <span className="lx-chev" aria-hidden="true">›</span>
      </button>
      {open && <FamilyVote ids={series.map(p => p.id)} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Economia de baterie oprește analiza când ieși din aplicație: un rând care duce la setare. */
function BatteryHint() {
  const tr = useTr();
  const [restricted, setRestricted] = useState(false);
  useEffect(() => {
    let alive = true;
    void readBatteryRestriction().then(b => { if (alive) setRestricted(b === 'restricted'); });
    return () => { alive = false; };
  }, []);
  // Verificat din nou la întoarcerea din Setări: butonul dispare după „Fără restricții”.
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') void readBatteryRestriction().then(b => setRestricted(b === 'restricted')); };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, []);
  if (!restricted) return null;
  // Un buton adevărat, ca la notificări (cerut), nu un rând de text de urmat.
  return (
    <div className="lx-battery-ask">
      <button className="lx-btn ghost small wide" onClick={() => void openBatterySettings()}>{tr('lx.reader.batteryBtn')}</button>
      <small>{tr('lx.reader.batteryHow')}</small>
    </div>
  );
}

/**
 * Între alegerea din fereastra de după instalare și pornirea citirii: motoarele AI se
 * descarcă, iar Azi spune asta (altfel ecranul părea că nu face nimic câteva minute).
 * Dacă descărcarea nu reușește, omul poate reîncerca sau porni fără ele.
 */
function useEnginesWait() {
  const locale = useStore(s => s.locale);
  const reader = useLx(s => s.reader);
  const engines = useEngines();
  const models = useModelsState();
  const [, bump] = useState(0);
  useEffect(() => { void refreshEngines(); }, []);
  if (!isClipPlatform() || reader || dataMode() === null || enginesWaitWaived() || !readerStarted() || readerStopped()) return null;
  // Doar cele esențiale (descărcarea în trepte): restul vin în fundal, fără card.
  const list = enginesFor(locale).filter(e => ESSENTIAL_ENGINES.includes(e.id));
  const ready = list.filter(e => engineReady(e, engines.have)).length;
  if (!Object.keys(engines.have).length || ready >= list.length) return null;
  const stuck = !engines.busy && (models.phase === 'error' || models.phase === 'metered');
  const pct = Math.round(((ready + (engines.busy ? Math.min(1, Math.max(0, engines.progress || 0)) : 0)) / list.length) * 100);
  const retry = (any: boolean) => { if (any) setDataMode('any'); void import('./clipBackfill').then(m => m.startClipBackfill(any || undefined)); bump(n => n + 1); };
  const go = () => { waiveEnginesWait(); window.dispatchEvent(new Event(ENGINES_READY_EVENT)); bump(n => n + 1); };
  return { ready, total: list.length, pct, stuck, metered: models.phase === 'metered', retry, go };
}

function EnginesWaitCard({ wait }: { wait: NonNullable<ReturnType<typeof useEnginesWait>> }) {
  const tr = useTr();
  const { ready, total, pct, stuck, metered, retry, go } = wait;
  return (
    <section className="lx-card lx-reader compact" role="status">
      <span className="lx-eyebrow">{tr('lx.enginesWait.eyebrow')}</span>
      <b>{tr(stuck ? (metered ? 'lx.enginesWait.metered' : 'lx.enginesWait.error') : 'lx.enginesWait.title', { done: ready, total })}</b>
      <div className="lx-progress small"><i style={{ width: `${pct}%` }} /></div>
      <span>{tr('lx.enginesWait.sub')}</span>
      {stuck && (
        <div className="lx-train-pause-actions">
          <button className="lx-btn ghost small" onClick={() => retry(metered)}>{tr(metered ? 'lx.enginesWait.useData' : 'lx.enginesWait.retry')}</button>
          <button className="lx-btn ghost small" onClick={go}>{tr('lx.enginesWait.skip')}</button>
        </div>
      )}
    </section>
  );
}
