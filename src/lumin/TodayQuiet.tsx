import { byShow } from './beauty';
import { spanTitle } from './monthAlbumText';
import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { useStore, type PhotoView } from '../state/store';
import { useLx } from './lxStore';
import { useTr } from './context';
import { useLxPhotos } from './useLxPhotos';
import { Icon, type IconName } from './icons';
import { Thumb } from './Thumb';
import { formatBytes } from '../core/freedSpace';
import { dismissPremiumLost, premiumLostAt } from '../core/entitlement';
import { SUBSCRIPTIONS_URL } from '../core/storeListing';
import { paywallSilenced, setPaywallContext, trialDaysLeft } from './paywallMoment';
import { trialEndSub } from './trialReminder';
import { isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { photoTime } from './days';
import { capitalizeFirst, monthInText, monthLabel } from './format';
import { intlTag, plural } from '../i18n';
import { pilotHead } from './dailyAssistant';
import { markPilotRuleTold, pilotRuleTold, pilotToday } from '../core/pilot';
import { startOfDay } from '../core/todayDigest';
import { libraryUnsureIds } from './autoSort';
import { usePilotUi } from './pilotUi';
import { readAutonomy } from './twin';
import { buildMorningReport, markMorningSeen, morningSeen } from './morningReport';
import { nextBirthday, readBirthdays } from './birthdays';
import { hiddenPeople, withoutHidden } from './hiddenPeople';
import { weekPicks } from './reelPicks';
import { seriesExtras } from './LumiFeed';
import { markGuessDone, readTheRest, useGuessIds } from './SampleFlow';
import { readerStarted, readerStopped, resumeGalleryReader, storedSampleResult } from './galleryReader';
import { AutonomyOfferCard, autonomyOfferNow } from './TwinParts';
import { FirstMinuteCard } from './FirstMinuteCard';
import { firstWeekSummary, markFirstWeekSeen } from './firstWeek';
import { LESSON_SIZE, openMistakes } from '../core/learning/mistakes';
import { BLIND_MIN, BLIND_SIZE, blindPool, blindRowHidden, hideBlindRow, readBlind } from './blindTest';
import { learningNow } from './learning';
import { hideLikesRow, likesRowHidden, readLikes } from '../core/likes';
import { EventCard, useEventOffer } from './EventCard';
import { MINUTE_MIN, type Minute } from './minuteBatch';
import { weekOrder, weekOrderShown, weekOrderText } from './weekOrder';
import type { Story } from './stories';
import type { Training } from './TrainingCard';
import { coverFrom, heroAsksOlder, type HeroMode, type QuietAsk, type QuietKind } from './todayPlan';

// Colajul vine cu codul Creațiilor, la atingere: pornirea rămâne ușoară.
const CollageCreator = lazy(() => import('./CollageCreator').then(m => ({ default: m.CollageCreator })));

/**
 * lumin/TodayQuiet.tsx
 * Rândurile liniștite de sub poza zilei: o miniatură, un titlu, o frază, toate de atins.
 * Aceleași surse ca vechile carduri; ce apare și în ce ordine hotărăște todayPlan.ts.
 */
export interface QuietItem {
  kind: QuietKind;
  /** Card întreg (are propriile butoane); altfel, un rând. */
  node?: ReactNode;
  photo?: PhotoView;
  icon?: IconName;
  title?: string;
  sub?: string;
  go?: () => void;
  href?: string;
  dismiss?: () => void;
  /** Ce îi cere omului; la vedere, cel mult un rând din fiecare fel (todayPlan.ts splitQuiet). */
  asks?: QuietAsk;
}

const DAY = 86_400_000;
/** Sub atât, „spațiu de eliberat” nu merită un rând pe Azi. */
const SPACE_MIN_BYTES = 50 * 1024 * 1024;

/** „2026-12” → „Decembrie”. */
function albumMonthName(id: string, locale: string): string {
  const [y, m] = id.split('-').map(Number);
  return capitalizeFirst(new Date(y, m - 1, 1).toLocaleDateString(intlTag(locale), { month: 'long' }));
}

export function QuietRow({ item }: { item: QuietItem }) {
  const tr = useTr();
  const body = (
    <>
      <span className="v38-row-pic" aria-hidden="true">
        {item.photo ? <Thumb id={item.photo.id} lqip={item.photo.lqip} edits={item.photo.edits} /> : <Icon name={item.icon ?? 'sparkle'} size={24} />}
      </span>
      <span className="v38-row-text">
        <b>{item.title}</b>
        {item.sub && <span>{item.sub}</span>}
      </span>
      {!item.dismiss && <span className="v38-row-chev" aria-hidden="true">›</span>}
    </>
  );
  return (
    <div className="v38-row" data-kind={item.kind}>
      {item.href
        ? <a className="v38-row-main" href={item.href} target="_blank" rel="noreferrer">{body}</a>
        : <button className="v38-row-main" onClick={item.go}>{body}</button>}
      {item.dismiss && <button className="v38-row-x" onClick={item.dismiss} aria-label={tr('lx.close')}><Icon name="x" size={18} /></button>}
    </div>
  );
}

export function QuietList({ items }: { items: readonly QuietItem[] }) {
  if (!items.length) return null;
  return (
    <div className="v38-quiet">
      {items.map(i => i.node ? <div key={i.kind} className="v38-quiet-card">{i.node}</div> : <QuietRow key={i.kind} item={i} />)}
    </div>
  );
}

export interface QuietInput {
  mode: HeroMode;
  stories: readonly Story[];
  training: Training | null;
  minute: Minute;
  sinceLast: string[] | null;
  todayStart: number;
  beginner: boolean;
  /** Analiza lucrează: întrebările așteaptă, ca omul să nu răspundă pe cifre care se schimbă. */
  working: boolean;
  /** Cardul anului, arătat întâi în previzualizare. */
  onYear: (year: number) => void;
}

/** Tot ce ar putea sta sub erou acum. `sheet` = foaia deschisă dintr-un rând (colajul săptămânii). */
export function useQuietItems(i: QuietInput): { items: QuietItem[]; sheet: ReactNode } {
  const tr = useTr();
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const premium = useStore(s => s.premium);
  const premiumLocked = useStore(s => s.premiumLocked);
  const autoResult = useLx(s => s.autoResult);
  const reader = useLx(s => s.reader);
  const wow = useLx(s => s.wow);
  const guess = useGuessIds();
  const readyAlbum = useLx(s => s.readyAlbum);
  // Albumul lunii trecute: doar pozele care mai există și nu arată pe cineva ascuns între timp.
  const albumPics = useMemo(() => {
    if (!readyAlbum || readyAlbum.seen) return [];
    const at = new Map(readyAlbum.pages.flatMap(p => p.photoIds).map((id, i) => [id, i]));
    return withoutHidden(photos).filter(p => at.has(p.id) && !p.aside && p.status !== 'rejected').sort((a, b) => at.get(a.id)! - at.get(b.id)!);
  }, [readyAlbum, photos]);
  const [collage, setCollage] = useState<{ ids: string[]; title: string } | null>(null);
  const [trialHidden, setTrialHidden] = useState(false);
  const [weekSeen, setWeekSeen] = useState(false);
  const [version, bump] = useState(0);
  const { mode, stories, training, minute, sinceLast, todayStart, beginner, working, onYear } = i;

  // Partea grea (toată galeria), o singură dată la fiecare schimbare a pozelor.
  const facts = useMemo(() => {
    const series = seriesExtras(photos);
    const shots = photos.filter(p => p.aside === 'screenshot' && p.status !== 'selected' && p.mediaUri && photoTime(p) < Date.now() - 30 * DAY);
    const bytes = [...series.extras, ...shots].reduce((s, p) => s + (p.sizeBytes ?? 0), 0);
    const ids = weekPicks(photos);
    const byId = new Map(ids.map(id => [id, undefined as PhotoView | undefined]));
    for (const p of photos) if (byId.has(p.id)) byId.set(p.id, p);
    const week = ids.map(id => byId.get(id)).filter((p): p is PhotoView => !!p);
    // O zi de naștere în următoarele 3 zile, cu destule poze ale omului (aceeași regulă ca LumiFeed).
    const hidden = hiddenPeople();
    let birthday: { name: string; days: number; pics: PhotoView[] } | null = null;
    for (const [name, b] of Object.entries(readBirthdays())) {
      const { days } = nextBirthday(b);
      if (days > 3 || hidden.has(name) || (birthday && birthday.days <= days)) continue;
      const pics = photos.filter(p => p.personNames.includes(name) && !p.aside && p.status !== 'rejected' && photoTime(p) >= Date.now() - 366 * DAY)
        .sort((a, c) => Number(c.status === 'selected') - Number(a.status === 'selected') || byShow(a, c));
      if (pics.length >= 3) birthday = { name, days, pics: pics.slice(0, 12) };
    }
    return { queue: libraryUnsureIds(photos).length, askToday: photos.filter(p => !p.aside && p.status === 'review' && startOfDay(photoTime(p)) === todayStart).length, extras: series.extras.length, shots: shots.length, bytes, week, birthday, morning: buildMorningReport(photos), firstWeek: firstWeekSummary(photos) };
  }, [photos, todayStart]);
  const byId = useMemo(() => {
    const want = new Set([minute.ids[0], sinceLast?.[0], guess[0]].filter(Boolean));
    return new Map(photos.filter(p => want.has(p.id)).map(p => [p.id, p]));
  }, [photos, minute, sinceLast, guess]);

  // „Cât ai lipsit”, cu cifrele de acum: ce ai ales între timp cu butonul mare nu se mai cere încă o dată.
  const away = useMemo(() => {
    if (!autoResult?.ids || autoResult.day !== todayStart) return null;
    const set = new Set(autoResult.ids), mine = photos.filter(p => set.has(p.id));
    // Cele de azi le cere deja butonul mare.
    const waiting = new Set(mine.filter(p => p.status !== 'selected' && p.status !== 'rejected' && (mode !== 'choose' || photoTime(p) < todayStart)).map(p => p.id));
    return { added: autoResult.added, show: autoResult.waiting ? [] : autoResult.ids, waiting: autoResult.ids.filter(id => waiting.has(id)), kept: autoResult.waiting ? autoResult.kept + mine.filter(p => p.status === 'selected').length : autoResult.kept };
  }, [autoResult, photos, todayStart, mode]);

  // Un eveniment gata de pus în album, cel mult unul pe zi; doar când pozele stau pe loc.
  const event = useEventOffer(photos, mode !== 'sample' && mode !== 'reading' && mode !== 'empty' && !working && !beginner && !reader);

  // Săptămâna, greșelile ei și proba oarbă trec prin toată galeria: doar la poze noi sau când s-a închis un
  // ecran de unde se schimbă răspunsul (lecția, proba), nu la fiecare redesenare.
  const layer = usePilotUi(s => s.open);
  const ended = !working && !beginner && weekOrderShown();
  const mayTest = !working && !beginner && !readBlind().length && !blindRowHidden() && learningNow()?.goal === 'done';
  const own = useMemo(() => {
    void layer;
    const order = ended && mode !== 'choose' ? weekOrder(photos) : null;
    const wrong = ended ? openMistakes(photos, todayStart - 7 * DAY) : [];
    return {
      order, orderPic: order ? photos.find(p => p.id === order.ask[0]) : undefined,
      wrong, wrongPic: wrong.length ? photos.find(p => p.id === wrong[0].id) : undefined,
      blind: mayTest ? blindPool(photos).length : 0
    };
  }, [photos, layer, ended, mode, mayTest, todayStart]);

  const items: QuietItem[] = [];
  const lx = useLx.getState();
  const refresh = () => bump(version + 1);

  // Contul: abonamentul oprit (audit 11 dec.) și sfârșitul probei, spuse pe față.
  if (premiumLostAt() !== null) items.push({ kind: 'payIssue', icon: 'lock', title: tr('lx.payIssue.title'), sub: tr('v38.azi.pay.sub'), href: SUBSCRIPTIONS_URL, dismiss: () => { dismissPremiumLost(); refresh(); } });
  const left = trialDaysLeft();
  if (premium && !trialHidden && left !== null && left <= 2) items.push({ kind: 'trialEnd', icon: 'clock', title: tr(left === 1 ? 'lx.trialEnd.one' : 'lx.trialEnd.title', { count: left }), sub: trialEndSub(tr, locale), href: SUBSCRIPTIONS_URL, dismiss: () => setTrialHidden(true) });

  // Pilotul Pro: ce a hotărât azi, cu motiv, și (o singură dată) regula nouă, pentru cine îl avea deja pornit.
  if (!premiumLocked && !reader) {
    const made = pilotToday();
    if (made > 0) items.push({
      kind: 'pilot', icon: 'target', title: pilotHead(made, facts.askToday, tr),
      sub: tr('v39.pro.row.sub'), go: () => usePilotUi.getState().show('report')
    });
    if (readAutonomy() === 'all' && !pilotRuleTold()) items.push({
      kind: 'pilotRule', icon: 'target', title: tr('v39.pro.rule.title'), sub: tr('v39.pro.rule.sub'),
      go: () => usePilotUi.getState().show('check'), dismiss: () => { markPilotRuleTold(); refresh(); }
    });
  }
  if (reader && wow && wow.duplicates > 0) items.push({ kind: 'wow', node: <FirstMinuteCard /> });
  if (isNativeMediaLibraryAvailable() && !reader && readerStopped() && readerStarted() && mode !== 'empty') items.push({ kind: 'stopped', icon: 'clock', title: tr('v38.azi.stopped.title'), sub: tr('v38.azi.stopped.sub'), go: () => { void resumeGalleryReader(); refresh(); } });

  const older = heroAsksOlder(mode);
  const sortedText = (n: number) => tr('v41.week.sorted', { sorted: n === 1 ? tr('v41.week.one') : n });
  // Cât stă rezultatul primei priviri, el e singurul pas (raportat: „ecranul de acasă e prea încărcat”).
  const calm = mode !== 'sample' && mode !== 'reading' && mode !== 'empty';
  if (calm) {
    const bday = facts.birthday;
    if (bday) items.push({ kind: 'birthday', photo: bday.pics[0], title: tr('v38.azi.bday.title', { name: bday.name, when: bday.days === 0 ? tr('v38.azi.bday.today') : bday.days === 1 ? tr('lx.birthday.tomorrow') : tr('lx.birthday.inDays', { days: bday.days }) }), sub: tr('v38.azi.bday.sub', { count: bday.pics.length }), go: () => setCollage({ ids: bday.pics.map(p => p.id), title: tr('lx.birthday.collageTitle', { name: bday.name }) }) });
    if (readyAlbum && albumPics.length && new Date().getDate() <= 7) items.push({
      kind: 'album', photo: albumPics[0], title: readyAlbum.from ? spanTitle(readyAlbum.id, readyAlbum.from, locale) : tr('v39.album.ready', { month: albumMonthName(readyAlbum.id, locale) }), sub: tr('v39.album.today.sub', { count: albumPics.length }),
      go: () => lx.openMonthAlbum(readyAlbum.id), dismiss: () => { void import('./monthAlbumStore').then(m => m.markAlbumSeen(readyAlbum.id)); }
    });
    if (event.offer) items.push({ kind: 'event', asks: 'answer', node: <EventCard key={event.offer.id} offer={event.offer} onDone={event.clear} /> });
    const memory = stories.find(s => s.kind === 'memory');
    // Pe eroul „rest”, amintirea e chiar poza mare.
    if (memory && mode !== 'rest') items.push({
      kind: 'memory', photo: memory.cover,
      title: tr(memory.years === 1 ? 'lx.onThisDay' : 'lx.onThisDay.other', { years: memory.years ?? 1 }),
      sub: `${capitalizeFirst(new Date(photoTime(memory.cover)).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long', year: 'numeric' }))} · ${tr('lx.story.count', { count: memory.photos.length })}`,
      go: () => lx.openViewer(memory.photos.map(p => p.id), 0)
    });
    // Fără rândul acesta cât azi se cere deja alegerea zilei cu butonul mare: un singur pas.
    const { order, wrong } = own;
    const orderText = order && weekOrderText(order, tr);
    // Sub butonul care cere deja pozele mai vechi, săptămâna spune doar ce e gata.
    const weekAsks = !!order?.ask.length && !older;
    if (order && orderText) items.push({
      kind: 'weekOrder', asks: weekAsks ? 'choose' : undefined, photo: own.orderPic, icon: 'check', title: orderText.title,
      sub: order.ask.length && !weekAsks ? sortedText(order.sorted) : orderText.body,
      go: () => { if (weekAsks) lx.openSort(order.ask, tr('v41.week.sort')); else lx.setTab('days'); }
    });
    // Lecția din greșeli, tot la sfârșitul săptămânii: cele mai mari trei din ultimele 8 zile.
    if (wrong.length >= 2) items.push({
      kind: 'lesson', asks: 'answer', photo: own.wrongPic, title: tr('v41.lesson.today'), sub: tr('v41.lesson.rowSub'),
      go: () => usePilotUi.getState().show('lesson', null, wrong.slice(0, LESSON_SIZE).map(m => m.id))
    });
    if (own.blind >= BLIND_MIN) items.push({
      kind: 'blind', asks: 'answer', icon: 'target', title: tr('v41.blind.title'), sub: tr('v41.proof.sub', { count: Math.min(BLIND_SIZE, own.blind) }), go: () => usePilotUi.getState().show('blind'),
      dismiss: () => { hideBlindRow(); refresh(); }
    });
    // „Ce păstrezi de obicei?”: doar cât mai are de învățat și doar până răspunde sau sare peste.
    if (!working && !reader && learningNow()?.goal === 'sort' && !likesRowHidden() && !readLikes()) items.push({
      kind: 'likes', asks: 'answer', icon: 'heart', title: tr('v41.like.title'), sub: tr('v41.like.row'), go: () => usePilotUi.getState().show('likes'),
      dismiss: () => { hideLikesRow(); refresh(); }
    });
    if (facts.week.length) items.push({ kind: 'week', photo: coverFrom(facts.week) ?? facts.week[0], title: tr('v38.azi.week.title', { count: facts.week.length }), sub: tr('v38.azi.week.sub'), go: () => setCollage({ ids: facts.week.map(p => p.id), title: tr('lx.studio.week.collageTitle') }) });
    if (facts.bytes >= SPACE_MIN_BYTES) items.push({
      kind: 'space', icon: 'broom', title: tr('v38.azi.space.title'),
      sub: [facts.extras ? tr('v38.azi.space.extras', { count: facts.extras }) : '', facts.shots ? tr('v38.azi.space.shots', { count: facts.shots }) : '', formatBytes(facts.bytes, locale)].filter(Boolean).join(' · '),
      go: () => lx.setTab('clean')
    });
    if (!working) {
      const m = facts.morning;
      if (m && new Date().getHours() < 12 && !morningSeen(m.day) && (m.kept.length || m.waiting.length)) items.push({
        kind: 'morning', asks: m.waiting.length ? 'choose' : undefined, photo: m.kept[0] ?? m.waiting[0], title: tr('lx.morning.title', { kept: m.kept.length, total: m.total }),
        sub: m.waiting.length ? tr('lx.morning.waiting', { count: m.waiting.length }) : tr('lx.morning.allDone'),
        go: () => { markMorningSeen(m.day); refresh(); if (m.waiting.length) lx.openSort(m.waiting.map(p => p.id), tr('lx.morning.eyebrow')); else lx.openViewer(m.kept.map(p => p.id), 0); },
        dismiss: () => { markMorningSeen(m.day); refresh(); }
      });
      const fw = weekSeen ? null : facts.firstWeek;
      if (fw) {
        const done = () => { markFirstWeekSeen(); setWeekSeen(true); };
        items.push({ kind: 'firstWeek', icon: 'heart', title: tr('lx.firstWeek.title'),
          sub: [fw.byYou > 0 ? tr('lx.firstWeek.decided', { you: fw.byYou, ai: fw.byAi }) : tr('v38.azi.firstWeek.ai', { count: fw.byAi }), fw.freed > 0 ? tr('lx.firstWeek.freed', { size: formatBytes(fw.freed, locale) }) : ''].filter(Boolean).join(' '),
          go: () => { done(); lx.setTab('clean'); }, dismiss: done });
      }
      // Cu „Cât ai lipsit” pe ecran, „N poze noi” ar fi aceleași poze, cu altă cifră.
      if (sinceLast && !away) items.push({ kind: 'return', asks: 'choose', photo: byId.get(sinceLast[0]), title: tr('v38.azi.return.title', { count: sinceLast.length }), sub: tr('v38.azi.return.sub'), go: () => lx.openSort(sinceLast, tr('lx.sort.title')) });
      // Prima privire a trecut, iar restul galeriei n-a fost cerut: un rând liniștit, nu ecranul de ieri.
      const rest = !reader && !readerStopped() ? storedSampleResult()?.left ?? 0 : 0;
      if (rest > 0) items.push({ kind: 'restGallery', icon: 'folder', title: tr('v41.rest.title', { count: rest }), sub: tr('v41.rest.sub'), go: () => void readTheRest() });
      if (guess.length) items.push({ kind: 'guess', asks: 'choose', photo: byId.get(guess[0]), title: tr('lx.work.guessTitle'), sub: tr('v38.azi.guess.sub', { count: guess.length }), go: () => { markGuessDone(); lx.openSort(guess, tr('lx.work.guessTitle'), true, false); }, dismiss: markGuessDone });
      // Același lucru cerut o singură dată: antrenamentul sau minutul, nu amândouă (Muse val 5).
      if (training && mode !== 'train') items.push({ kind: 'training', asks: 'choose', icon: 'target', title: tr('v38.azi.train.row', { count: training.left }), sub: tr('v38.azi.train.rowSub'), go: training.start });
      else if (!training && mode !== 'minute' && mode !== 'choose' && minute.cards >= MINUTE_MIN) items.push(minute.month !== null ? {
        kind: 'minute', asks: 'choose', photo: byId.get(minute.ids[0]), title: tr('v41.past.hero', { month: monthInText(minute.month, locale) }), sub: tr('v41.past.ask', { count: minute.ids.length }),
        go: () => lx.openSort(minute.ids, monthLabel(minute.month!, locale), true, true, minute.month)
      } : { kind: 'minute', asks: 'choose', photo: byId.get(minute.ids[0]), title: tr('lx.minute.title'), sub: tr(minute.left > minute.ids.length ? 'lx.minute.sub' : 'v39.om.minute.all', { count: minute.ids.length, left: minute.left }), go: () => lx.openSort(minute.ids, tr('lx.minute.title'), true) });
      // Un singur rând despre Pro, doar cu o coadă adevărată și cât omul n-a refuzat de curând. Nu lângă
      // oferta de autonomie și nu în primele zile.
      if (!training && premiumLocked && !beginner && facts.queue >= 30 && !paywallSilenced() && !autonomyOfferNow(premiumLocked)) items.push({
        kind: 'pro', icon: 'sparkle', title: tr('v38.azi.pro.title', { count: facts.queue }), sub: tr('v38.azi.pro.sub'),
        go: () => { setPaywallContext(tr('v38.azi.pro.title', { count: facts.queue })); useStore.getState().gatePremium('acceptAll'); }
      });
      if (autonomyOfferNow(premiumLocked)) items.push({ kind: 'autonomy', node: <AutonomyOfferCard /> });
      // „Am sortat N poze noi” repeta titlul zilei: doar când azi nu are pozele ei sus.
      if (away) {
        const asks = away.waiting.length > 0 && !older;
        items.push({
          kind: 'away', asks: asks ? 'choose' : undefined, icon: 'sparkle', title: tr(plural(away.added, 'v41.away.title.one', 'v41.away.title'), { kept: away.kept, count: away.added }),
          sub: !away.waiting.length ? (mode !== 'choose' && away.kept < away.added ? tr('lx.auto.done') : undefined) : asks ? tr('lx.auto.waiting', { count: away.waiting.length }) : away.waiting.length < away.added ? sortedText(away.added - away.waiting.length) : undefined,
          go: () => {
            lx.setAutoResult(null);
            if (asks) lx.openSort(away.waiting, tr('v41.away.sort')); else if (away.show.length) lx.openViewer(away.show, 0); else lx.setTab('days');
          }, dismiss: () => lx.setAutoResult(null)
        });
      } else if (autoResult && autoResult.day === todayStart && !autoResult.ids && mode !== 'choose' && mode !== 'done') items.push({
        kind: 'auto', asks: autoResult.waiting ? 'choose' : undefined, icon: 'sparkle', title: tr('lx.auto.title', { kept: autoResult.kept, added: autoResult.added }), sub: tr(autoResult.waiting ? 'lx.auto.waiting' : 'lx.auto.done', { count: autoResult.waiting }),
        go: () => { lx.setAutoResult(null); lx.setTab('days'); lx.setOpenDay(todayStart); }, dismiss: () => lx.setAutoResult(null)
      });
    }
    const year = stories.find(s => s.kind === 'year');
    if (year && !beginner) items.push({ kind: 'year', photo: year.cover, title: tr('lx.year.story', { year: year.year ?? '' }), sub: tr('v38.azi.year.sub'), go: () => onYear(year.year ?? new Date().getFullYear()) });
  }

  const sheet = collage
    ? <Suspense fallback={null}><CollageCreator onClose={() => setCollage(null)} initialIds={collage.ids} initialTitle={collage.title} sendAllLabel /></Suspense>
    : null;
  return { items, sheet };
}
