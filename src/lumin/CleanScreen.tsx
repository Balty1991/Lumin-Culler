import { useEffect, useMemo, useRef, useState } from 'react';
import { plural } from '../i18n';
import { sampleOnlyLibrary, useStore, type PhotoView } from '../state/store';
import { readTheRest } from './SampleFlow';
import { useLxPhotos, useTuckedPhotos } from './useLxPhotos';
import { useLxActions, useTr } from './context';
import { Icon } from './icons';
import { BulkCleanButton } from './BulkClean';
import { VideoCleanup } from './VideoCleanup';
import { FreedCard } from './TwinParts';
import { WeeklyClean } from './WeeklyClean';
import { RecentlyTrashed } from './RecentlyTrashed';
import { FolderClean } from './FolderClean';
import { TrustReport } from './TrustReport';
import { useLx } from './lxStore';
import { readerStarted } from './galleryReader';
import { canTrash, isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { Backdrop, CleanPath, pickBackdrop, useCleanPath, type PathNow } from './CleanPath';
import { monthStart, useGalleryMonths } from './coverage';
import { photoTime } from './days';
import { monthInText } from './format';
import { orderStep, useGalleryOrder, type GalleryOrder, type OrderStep } from './galleryOrder';
import { KeptByAi, OrderMap, sortMonth } from './OrderMap';
import { postponedToday } from './postponed';
import './v38-galerie.css';
import './v40-viteza.css';

/**
 * lumin/CleanScreen.tsx
 * Fila „Ordine”: sus, cât din galerie e în ordine și un singur lucru de făcut acum (galleryOrder.ts); dedesubt
 * ce ține AI-ul în ordine singur, harta lunilor (OrderMap.tsx) și pozele în plus, pe categorii (CleanPath.tsx).
 * Uneltele pe care le cauți rar (ziua și săptămâna, criterii, dosare) stau într-un sertar, iar coșul, istoricul
 * și siguranța, în altul. Nimic nu se șterge de aici fără confirmarea omului; totul trece prin coșul galeriei.
 */
export function CleanScreen() {
  const tr = useTr();
  const photos = useLxPhotos();
  const native = isNativeMediaLibraryAvailable();
  const path = useCleanPath(photos);
  // Fără cele amânate azi cu „Revin mâine”: altfel aici ieșeau 7, iar pe Azi 6.
  const later = useMemo(() => { void photos; return postponedToday(); }, [photos]);
  const waiting = useMemo(() => photos.filter(p => !p.aside && (p.status === 'review' || p.status === 'pending' || p.status === 'candidate') && !later.has(p.id)).map(p => p.id), [photos, later]);
  const reader = useLx(s => s.reader);
  const setTab = useLx(s => s.setTab);
  const { pick } = useLxActions();
  const importing = useStore(s => !!s.progress && s.progress.phase !== 'finalizat');
  const importLeft = useStore(s => (s.progress && s.progress.phase !== 'finalizat' ? Math.max(0, s.progress.total - s.progress.done) : 0));
  const [noTrash, setNoTrash] = useState(false);
  useEffect(() => { let alive = true; void canTrash().then(ok => { if (alive) setNoTrash(!ok); }); return () => { alive = false; }; }, []);
  const sampleOnly = native && sampleOnlyLibrary();
  // Câteva poze noi sau puse înapoi din coș, într-o galerie deja citită: cifrele rămân bune.
  const mostlyRead = photos.length > 0 && (reader ? photos.length >= reader.total * 0.8 : photos.length >= importLeft * 4);
  const reading = native && (!!reader || importing) && !mostlyRead;
  const counts = useGalleryMonths(importing ? -1 : photos.length, useTuckedPhotos());
  // Pe telefon, o numărătoare goală înseamnă că n-a mers: nu se poate spune nimic despre luni.
  const order = useGalleryOrder(photos, native && !counts?.size ? null : counts, later);
  const step = (some: boolean) => order && orderStep(order, { reading, sampleOnly, path: some, waiting: waiting.length > 0 });
  const safety = useRef<HTMLDetailsElement>(null);
  const seeTrashed = () => {
    const el = safety.current;
    if (!el) return;
    el.open = true;
    window.setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };
  // Galeria necitită: „totul e în ordine” ar fi o minciună, n-am căutat încă (Muse val 2, S5-1).
  const notRead = native && (reading || !readerStarted());

  return (
    <div className={photos.length ? 'lx-screen lx-clean v38-clean over' : 'lx-screen lx-clean v38-clean'}>
      <header className="lx-head"><h1 className="lx-title">{tr('lx.clean.title')}</h1></header>
      {!photos.length && (
        <section className="v38-clean-calm">
          <b>{tr(notRead ? 'lx.clean.notRead' : 'v41.order.empty')}</b>
          <p>{tr(notRead ? 'lx.clean.notReadSub' : 'v41.order.emptySub')}</p>
          <button type="button" className="rc-pill v38-main" onClick={notRead ? () => setTab('today') : pick}>{tr(notRead ? 'lx.clean.seeReading' : 'lx.addPhotos')}</button>
        </section>
      )}
      <CleanPath photos={photos} path={path} onSeeTrashed={seeTrashed} listed={step(true) !== 'path'}
        top={photos.length ? now => (
          <>
            {/* O clipă, la galeriile mari: locul stă liber, ca nimic să nu sară când vine cifra. */}
            {order ? <OrderHero photos={photos} order={order} step={step(now.open.length > 0)!} now={now} waiting={waiting} noTrash={noTrash} /> : <div className="v41o-wait" />}
            <KeptByAi photos={photos} />
            {order && <OrderMap order={order} photos={photos} />}
          </>
        ) : undefined} />

      {/* Clipurile rămân la vedere: de obicei ele ocupă cel mai mult loc. */}
      <VideoCleanup />
      <details className="lx-section lx-folders-box lx-clean-more" data-clean-tools>
        <summary className="lx-folders-sum">
          <b>{tr('v38.gal.clean.otherTitle')}</b>
          <span>{tr('v38.gal.clean.otherSub')}</span>
        </summary>
        <div className="v40v-tools">
          <WeeklyClean daily />
          <WeeklyClean />
          <div className="v40v-list">
            <BulkCleanButton />
            <FolderClean />
          </div>
        </div>
      </details>
      <details ref={safety} className="lx-section lx-folders-box lx-clean-more">
        <summary className="lx-folders-sum">
          <b>{tr('lx.clean.moreTitle')}</b>
          <span>{tr('lx.clean.moreSub')}</span>
        </summary>
        <div className="v40v-tools">
        <RecentlyTrashed />
        <div className="v40v-list">
        <FreedCard />
        {/* Dovezile, lângă „Cum se șterge”: ce a făcut AI-ul și cum te-a protejat (trustReport.ts). */}
        <TrustReport />
        {/* Cum se șterge, spus o dată, simplu (cerut: „ce se întâmplă cu pozele copiilor?”). */}
        <details className="v40v-disclose">
          <summary><Icon name="trash" size={20} /><span className="v40v-text"><b>{tr('lx.clean.how.title')}</b></span></summary>
          <ol>
            <li>{tr('lx.clean.how.step1')}</li>
            <li>{tr('lx.clean.how.step2')}</li>
            <li>{tr('lx.clean.how.step3')}</li>
          </ol>
        </details>
        </div>
        </div>
      </details>
    </div>
  );
}

/** Sus: starea galeriei, ce urmează și un singur buton. Fără o stare sigură, titlul spune chiar ce urmează. */
function OrderHero({ photos, order, step, now, waiting, noTrash }: {
  photos: readonly PhotoView[]; order: GalleryOrder; step: OrderStep; now: PathNow; waiting: readonly string[]; noTrash: boolean;
}) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const { done, count, total, unread, next } = order;
  const pics = useMemo(() => {
    if (step === 'path') return now.pics;
    // Luna care urmează, cu pozele ei; altfel, lunile cele mai noi, fiecare cu poza ei.
    const own = step === 'month' && next ? pickBackdrop([photos.filter(p => !p.aside && monthStart(photoTime(p)) === next.start)], 3) : [];
    return own.length ? own : pickBackdrop(order.years.flatMap(y => [...y.months].reverse()).slice(0, 12).map(m => (m.cover ? [m.cover] : [])), 3);
  }, [step, now.pics, next, photos, order]);

  const read = unread > total * 0.02 ? tr('v41.order.read', { done: total - unread, total }) : null;
  const state = read ?? (!order.sure ? null : done === count ? tr('v41.order.all', { count }) : done === 0 ? tr('v41.order.zero', { count }) : tr(plural(done, 'v41.order.some.one', 'v41.order.some'), { done, count }));
  const month = next ? monthInText(next.start, locale) : '';
  /** Titlul când nu e o stare de spus, rândul de sub starea spusă, rândul de sub titlu, butonul. */
  const say = ((): { title: string; line: string; sub: string; cta?: string; go?: () => void } => {
    switch (step) {
      case 'reading': return { title: tr('v41.order.reading'), line: tr('v41.order.readWhy'), sub: tr('v41.order.readWhy'), cta: tr('lx.clean.seeReading'), go: () => useLx.getState().setTab('today') };
      case 'read': return { title: tr('v41.order.sample'), line: tr('v41.order.readWhy'), sub: tr('v41.order.readWhy'), cta: tr('lx.sample.fullPlain'), go: () => void readTheRest() };
      case 'month': return {
        title: tr('v41.past.hero', { month }), line: tr('v41.order.next', { month, count: next!.ask }), sub: tr('v41.order.ask', { count: next!.ask }),
        cta: tr('v41.order.go', { month: month.replace(/\s*\d{4}$/, '') }), go: () => sortMonth(photos, next!.start, locale)
      };
      case 'path': return now.count > 0
        ? { title: tr(plural(now.count, 'v401.clean.count.one', 'v401.clean.count'), { count: now.count }), line: tr(plural(now.count, 'v41.order.path.one', 'v41.order.path'), { count: now.count }), sub: tr('v401.clean.sub.none'), cta: tr('lx.clean.start'), go: now.begin }
        : { title: tr(plural(now.moments, 'v38.gal.clean.seriesOnly.one', 'v38.gal.clean.seriesOnly'), { count: now.moments }), line: tr('v41.order.series', { count: now.moments }), sub: tr('v38.gal.clean.seriesOnlySub'), cta: tr('lx.story.series.cta'), go: now.begin };
      case 'waiting': return { title: tr('lx.story.waiting.title', { count: waiting.length }), line: tr('v41.order.waiting', { count: waiting.length }), sub: tr('lx.story.waiting.sub'), cta: tr('lx.story.waiting.cta'), go: () => useLx.getState().openSort([...waiting], tr('lx.story.waiting.badge')) };
      default: return { title: tr('v41.order.none'), line: tr('v41.order.noneLine'), sub: tr('v41.order.noneSub') };
    }
  })();
  return (
    <section className="v38-clean-hero">
      <Backdrop photos={pics} />
      <div className="v38-clean-shade" aria-hidden="true" />
      <div className="v38-clean-ov">
        <h2 className="v38-big">{state ?? say.title}</h2>
        <p className="v38-lead">{state ? say.line : say.sub}</p>
        {noTrash && <span className="v38-lead" role="note">{tr('v40.test.noTrash')}</span>}
        {say.cta && <button type="button" className="rc-pill v38-main" onClick={say.go}>{say.cta}</button>}
      </div>
    </section>
  );
}
