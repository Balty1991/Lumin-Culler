import { asleepProven, cryingSeen, smileProven } from '../core/evidence';
import { seenChips } from './seenChips';
import { essentialMb } from './engines';
import { noteTrainingInvite, trainingInvitedThisSession } from './trainInvite';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons';
import { createPortal } from 'react-dom';
import { useStore, type PhotoView } from '../state/store';
import { selectBlinks, selectBlurry } from '../state/batchOps';
import { openTasteQuiz, readTasteQuizDone } from '../state/tasteQuiz';
import { analysisPool } from '../core/workerPool';
import { useLx } from './lxStore';
import { useTr } from './context';
import { Thumb } from './Thumb';
import { usePeopleFaces } from './faces';
import { sharpUrl, TILE_SIZE } from './sharp';
import { getCachedThumbUrl } from '../core/thumbUrlCache';
import { seriesExtras } from './LumiFeed';
import { continueWithoutTraining, galleryReadEstimate, lastReaderBlock, lastReaderStage, readWholeGallery, sampleOfToday, startFullRead, type ReaderBlock } from './galleryReader';
import { formatBytes } from '../core/freedSpace';
import { getPhotosAccess, listPhotosInRange, openAppSettings } from '../core/nativeMediaLibrary';
import { devUnlimitedAvailable } from '../core/entitlement';
import { useLxPhotos } from './useLxPhotos';
import { photoTime } from './days';
import { intlTag, plural, t } from '../i18n';
import { ENGINES, ESSENTIAL_ENGINES, useEngines } from './engines';
import { useModelsState } from './aiModels';
import { recordPair } from '../core/learning/pairs';
import { FirstLook, ProHintLink, SeeBig, SeriesStrip, useLook, useLookReason } from './FirstLook';
import { GUESS_MIN, guessOutcome, pickGuessIds, rememberGuess } from './lookData';
import { readPct } from './readFindings';
import { FacePhoto } from './FacePhoto';
import { offScreen, showable } from './coverable';
import { likesRowHidden, readLikes } from '../core/likes';
import { usePilotUi } from './pilotUi';
import { openBatterySettings, readBatteryRestriction, type BatteryRestriction } from '../core/backgroundAnalysis';

/** Lista goală, cu identitate stabilă: altfel memourile s-ar recalcula la fiecare randare. */
const NO_PHOTOS: PhotoView[] = [];

/**
 * lumin/SampleFlow.tsx
 * Drumul unui om nou, după motoarele AI:
 *  1. „Prima privire”: cele mai noi ~150 de poze, citite în 2–3 minute (galleryReader).
 *  2. Rezultatul, pe Azi: câte a ales, serii, neclare, ochi închiși, cele mai bune poze, și
 *     trei pași: antrenează AI-ul, încearcă editorul, analizează toată galeria.
 *  3. „Lucrez la galeria ta”: ecran opțional, cu progres și viteză maximă; se poate închide
 *     oricând (aplicația rămâne folosibilă: citirea stă cât omul atinge ecranul).
 */
export function SampleResultCard() {
  const tr = useTr();
  const live = useLx(s => s.sampleResult);
  const reader = useLx(s => s.reader);
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const premiumLocked = useStore(s => s.premiumLocked);
  const result = sampleOfToday(live);
  const sum = useMemo(() => {
    if (!result) return null;
    const ids = new Set(result.ids);
    const mine = photos.filter(p => ids.has(p.id));
    if (!mine.length) return null;
    const real = mine.filter(p => !p.aside);
    // O serie e rezolvată când ai hotărât tu la oricare poză din ea (ai ales cadrul păstrat).
    const decidedGroups = new Set(real.filter(p => p.aiDecided === false && p.groupId).map(p => p.groupId));
    const open = (p: PhotoView) => p.aiDecided !== false && !(p.groupId && decidedGroups.has(p.groupId));
    const kept = real.filter(p => p.status === 'selected');
    // Ce a fost verificat, spus pe față: perioada și din ce e făcut numărul (raportat: „acasă spune
    // 72, în galerie 76, și nu spune ce sunt cele 72, de când, de unde”).
    const times = mine.map(photoTime).filter(t => t > 0).sort((a, b) => a - b);
    return {
      ids: [...mine].sort((a, b) => photoTime(b) - photoTime(a)).map(p => p.id),
      from: times[0], to: times[times.length - 1],
      real: real.length,
      total: mine.length,
      kept: kept.length,
      photos: real.some(p => !p.poster) ? real.filter(p => !p.poster) : real,
      // Ce ai rezolvat tu (aiDecided === false) nu mai apare: situația e rezolvată (cerut).
      seriesIds: seriesExtras(real).extras.filter(open).map(p => p.id),
      blurryIds: selectBlurry(real).filter(open).map(p => p.id),
      blinksIds: selectBlinks(real).filter(open).map(p => p.id),
      aside: mine.length - real.length,
      // Coada reală a eșantionului: pozele la care AI-ul nu s-a hotărât (Muse val 17, D3).
      waitingIds: real.filter(p => p.status === 'review' && open(p)).map(p => p.id)
    };
  }, [result, photos]);
  const fmtDay = (t: number) => new Date(t).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' });
  usePilotUi(s => s.open); // se recitește după ce se închide foaia
  const answered = !!readLikes() || likesRowHidden();
  const { unknown } = usePeopleFaces(useStore(s => s.persons), useLx(s => s.faceVersion));
  const unnamed = unknown.filter(c => new Set(c.members.map(m => m.photoId)).size >= 2).length;
  const look = useLook(sum?.photos ?? NO_PHOTOS);
  const { keep, verdict, reason } = useLookReason(look.shown, look.series);
  const guessIds = useMemo(() => pickGuessIds(sum?.photos ?? NO_PHOTOS), [sum]);
  const outcome = useMemo(() => (sum ? guessOutcome(sum.photos) : null), [sum]);
  // Cât ar dura restul galeriei: spus aici, unde omul hotărăște, nu într-un mesaj trecător.
  const [eta, setEta] = useState('');
  const left = result?.left ?? 0;
  useEffect(() => {
    if (!left) return;
    let alive = true;
    void galleryReadEstimate().then(e => {
      if (alive && e) setEta(e.minutes < 60 ? tr('fr.estimate.minutes', { minutes: e.minutes }) : tr('fr.estimate.hours', { hours: Math.round(e.minutes / 6) / 10 }));
    });
    return () => { alive = false; };
  }, [left, locale]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!result || !sum || !look.shown || reader) return null;
  const checkGuesses = () => {
    rememberGuess(sum.photos, guessIds);
    markGuessDone();
    useLx.getState().openSort(guessIds, tr('lx.work.guessTitle'), true, false);
  };
  // Cele câteva alegeri vin întâi; după ele, singurul pas mare e restul galeriei.
  const guessFirst = !outcome && guessIds.length >= GUESS_MIN;
  // Fiecare cifră deschide pozele ei (cerut: „ar trebui să fie ca link, să le poți vedea”).
  const facts: { icon: string; text: string; count: number; run: () => void }[] = [
    // Dublurile se deschid la alegere, cu seria dedesubt și „Compară”, nu ca poze simple (raportat).
    ...(sum.seriesIds.length ? [{ icon: 'copy', text: tr('v39.fix.row.dups'), count: sum.seriesIds.length, run: () => useLx.getState().openSort([...sum.seriesIds], tr('lx.sample.series', { count: sum.seriesIds.length })) }] : []),
    // Capturile și documentele, cu numărul lor la vedere: la multe galerii sunt mai multe decât pozele, iar lista le tăcea.
    ...(sum.aside ? [{ icon: 'text', text: tr('v41.row.shots'), count: sum.aside, run: () => { useLx.getState().setTab('days'); useLx.getState().setGalleryView('aside'); } }] : []),
    ...(sum.blurryIds.length ? [{ icon: 'zoom', text: tr('v39.fix.row.blurry'), count: sum.blurryIds.length, run: () => useLx.getState().openViewer([...sum.blurryIds], 0) }] : []),
    ...(sum.blinksIds.length ? [{ icon: 'smile', text: tr('v39.fix.row.blinks'), count: sum.blinksIds.length, run: () => useLx.getState().openViewer([...sum.blinksIds], 0) }] : []),
    // Coada eșantionului, cu „Decide tu” (gratuit), întâlnită în primele minute (Muse val 17, D3).
    ...(sum.waitingIds.length >= 5 ? [{ icon: 'heart', text: tr('v39.fix.row.waiting'), count: sum.waitingIds.length, run: () => useLx.getState().openSort([...sum.waitingIds], tr('lx.sort.today')) }] : []),
    ...(unnamed ? [{ icon: 'faces', text: tr('v403.row.people'), count: unnamed, run: () => { useLx.getState().setTab('days'); useLx.getState().setGalleryView('people'); } }] : []),
    { icon: 'square', text: tr('v39.fix.row.all'), count: sum.total, run: () => useLx.getState().openViewer(sum.ids, 0) }
  ];
  return (
    <section className="v38p-card" role="status">
      <div className="v38p-card-hero">
        <FacePhoto key={look.shown.id} photo={look.shown} usable={.8} className="v38p-fade" />
        <span className="v38p-shade" aria-hidden="true" />
        <SeeBig ids={(look.series ? [look.series.best, ...look.series.others] : look.data.best).map(p => p.id)} id={look.shown.id} />
        <div className="v38p-over">
          <div className="v38p-verdict-row">
            <span className={keep ? 'v38p-verdict' : 'v38p-verdict out'}>{verdict}</span>
            {look.data.series.length > 1 && (
              <button className="v38p-glass" onClick={look.next}>{tr('v38.pro.look.next', { index: look.index + 1, total: look.data.series.length })} <span aria-hidden="true">›</span></button>
            )}
          </div>
          <h2 className="v38p-h1 small">{outcome
            ? tr('v38.pro.card.guessed', { hits: outcome.hits, count: outcome.total })
            : tr('v38.pro.card.title', { kept: sum.kept, count: sum.real })}</h2>
          <p className="v38p-sub">{outcome
            ? tr(outcome.hits === outcome.total ? 'v38.pro.card.guessedAll' : 'v38.pro.card.guessedSome')
            : reason}</p>
          {look.series && <SeriesStrip series={look.series} shownId={look.shown.id} onShow={look.show} />}
        </div>
      </div>
      <div className="v38p-card-body">
        {/* O listă aliniată, nu pastile de lățimi diferite (cerut: „ar merge o ordonare mai frumoasă”). */}
        <div className="v38p-list">{facts.map(f => (
          <button key={f.text} onClick={f.run}>
            <Icon name={f.icon as 'copy'} size={20} /><span>{f.text}</span><b>{f.count.toLocaleString(intlTag(locale))}</b><i aria-hidden="true">›</i>
          </button>
        ))}</div>
        {/* Ce a fost verificat, spus pe față: perioada, din ce e făcut numărul și ce n-a intrat (raportat:
            „acasă spune 72, în galerie 76”; „a scris 150, a terminat 56”). */}
        <details className="v38p-details"><summary>{tr('v38.pro.card.read')}</summary><p className="v38p-small">
          {sum.from && sum.to ? tr('lx.sample.range', { from: fmtDay(sum.from), to: fmtDay(sum.to) }) + ' ' : ''}
          {tr('lx.sample.made', { real: sum.real, aside: sum.aside })}
          {(result.read ?? 0) > sum.total ? ' ' + tr('lx.sample.skippedRead', { read: result.read ?? 0, skipped: (result.read ?? 0) - sum.total }) : ''}
        </p></details>
        {guessFirst && <button className="v38p-cta" onClick={checkGuesses}>{tr('v38.pro.look.guess', { count: guessIds.length })}</button>}
        <button className={guessFirst ? 'v38p-second' : 'v38p-cta'} onClick={() => void readTheRest()}>
          {left > 0 ? tr('lx.sample.full', { count: left }) : tr('lx.sample.fullPlain')}
        </button>
        {!guessFirst && <p className="v38p-small center">{eta ? `${tr('v38.pro.card.eta', { time: eta })} ` : ''}{tr('v38.pro.card.charge')}</p>}
        {/* Un singur rând discret: întâi ce păstrează de obicei, apoi, după verificare, testul. */}
        {!answered ? <button className="v38p-link dark" onClick={() => usePilotUi.getState().show('likes')}>{tr('v41.like.link')}</button>
          : outcome && !readTasteQuizDone() && !trainingInvitedThisSession() && <button className="v38p-link dark" onClick={openTasteQuiz}>{tr('v38.pro.card.train')}</button>}
        {premiumLocked && <ProHintLink />}
      </div>
    </section>
  );
}

/** Ecranul „Lucrez la galeria ta”: opțional, cu viteză maximă cât e deschis. */
export function WorkModeOverlay() {
  const tr = useTr();
  const open = useLx(s => s.workMode);
  const setWorkMode = useLx(s => s.setWorkMode);
  const reader = useLx(s => s.reader);
  const photos = useStore(s => s.photos);
  // Copiile identice găsite până acum: cifra cu cea mai mare șansă să conteze, arătată chiar aici,
  // nu doar pe Azi, sub acest ecran (Muse val 12, L1-4).
  const wow = useLx(s => s.wow);
  // Ritmul din ultimele poze (cel mult ~40), nu de la început: primele poze mergeau repede și
  // estimarea sărea de la „~6 min” la „~2 h” (raportat cu capturi).
  const samples = useRef<{ at: number; done: number }[]>([]);
  const shownEta = useRef<number | null>(null);
  const started = useRef<{ at: number; done: number } | null>(null);
  const [finished, setFinished] = useState(false);
  // Prima privire (1–3 min) se arată singură pe acest ecran, pe viteză maximă, ca omul să nu
  // umble prin aplicație cât lucrează (cerut). „Folosesc aplicația între timp” o închide.
  const sampling = useLx(s => s.sampling);
  const sampleRun = useRef(false);
  useEffect(() => {
    if (sampling && !sampleRun.current) { sampleRun.current = true; setWorkMode(true); }
  }, [sampling, setWorkMode]);
  const forSample = sampleRun.current;
  const close = () => {
    setWorkMode(false);
    if (forSample && finished) useLx.getState().setTab('today');
    sampleRun.current = sampling;
  };
  useEffect(() => {
    if (!open) { started.current = null; samples.current = []; shownEta.current = null; setFinished(false); return; }
    // Accesul la poze se cere acum, la deschidere, nu la jumătatea descărcării motorului AI
    // (raportat: dialogul apărea peste bara de progres și o lua de la capăt). O listă goală
    // cere doar permisiunea; fără voie de la om (mayTouchGallery) nu face nimic.
    if (!useLx.getState().reader) void listPhotosInRange(Date.now(), Date.now() + 1).catch(() => undefined);
    // Cât e deschis, nimeni nu atinge aplicația: analiza merge plin.
    analysisPool.setGentle(false);
    analysisPool.setBackground(false);
    analysisPool.setFocus(true);
    return () => {
      analysisPool.setFocus(false);
      if (useLx.getState().reader) { analysisPool.setGentle(true); analysisPool.setBackground(true); }
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    if (reader && !started.current) started.current = { at: Date.now(), done: reader.done };
    if (reader) {
      const list = samples.current;
      if (!list.length || list[list.length - 1].done !== reader.done) list.push({ at: Date.now(), done: reader.done });
      while (list.length > 2 && list[list.length - 1].done - list[1].done >= 40) list.shift();
    }
    if (!reader && started.current) setFinished(true);
  }, [open, reader]);
  // Ce s-a citit de când e deschis ecranul: scanerul arată ultima poză, cu ce a văzut AI-ul
  // în ea, iar descoperirile (fețe, serii, neclare, ochi închiși) cresc pe loc. Primele minute
  // decid dacă omul rămâne: să vadă AI-ul lucrând pe pozele LUI, nu doar un procent.
  const locale = useStore(s => s.locale);
  // Înainte de citire: descărcarea motoarelor AI, pe același ecran (un singur drum, nu o fereastră
  // și apoi un card mic pe Azi).
  const eng = useEngines();
  const models = useModelsState();
  // Doar motorul esențial ține ecranul la „Pregătesc”: restul (filme, descrieri) vin în fundal, după.
  const preparing = !reader && ((!!eng.busy && ESSENTIAL_ENGINES.includes(eng.busy)) || models.phase === 'downloading');
  const prepPct = Math.round(100 * (eng.busy ? eng.progress : models.progress));
  const prepMb = eng.busy ? ENGINES.find(e => e.id === eng.busy)?.mb : undefined;
  // Citirea n-a pornit deloc (motoare lipsă, acces parțial, nimic nou…): spus pe față, cu ce poți
  // face, nu „Pornesc… 0%” la nesfârșit (raportat cu înregistrare).
  const [block, setBlock] = useState<ReaderBlock | 'slow'>(null);
  const [stage, setStage] = useState('');
  useEffect(() => {
    if (!open || reader || preparing || finished) { setBlock(null); return; }
    const since = Date.now();
    const id = window.setInterval(() => {
      setStage(lastReaderStage());
      // Niciun motiv și niciun progres după 15 s: un pas s-a agățat. „Încearcă din nou”, nu așteptare fără capăt.
      setBlock(lastReaderBlock() ?? (Date.now() - since > 15_000 ? 'slow' : null));
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, reader, preparing, finished]);
  const found = useLx(s => s.found);
  // Omul a dat accesul din setările telefonului și s-a întors: citirea pornește singură. Înainte
  // rămânea pe „Nu am acces la poze”, cu un singur buton, înapoi spre setări.
  useEffect(() => {
    if (!open || (block !== 'denied' && block !== 'limited')) return;
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      void getPhotosAccess().then(a => { if (a === 'full') { setBlock(null); void readWholeGallery(true); } }).catch(() => undefined);
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [open, block]);
  const base = useRef<Set<string> | null>(null);
  if (open && !base.current) base.current = new Set(photos.map(p => p.id));
  if (!open && base.current) base.current = null;
  const live = useMemo(() => {
    // Închis, ecranul nu calculează nimic: memoul rula filtre peste toată biblioteca la
    // fiecare schimbare a pozelor, toată sesiunea, pentru un ecran aproape mereu închis.
    if (!open) return { real: NO_PHOTOS };
    const fresh = base.current ? photos.filter(p => !base.current!.has(p.id) || (sampling && found.ids.has(p.id))) : [];
    return { real: fresh.filter(p => !p.aside) };
  }, [photos, open, found]); // eslint-disable-line react-hooks/exhaustive-deps -- base se schimbă odată cu open
  // „Te-am ghicit?”: la final, 6 alegeri ale AI-ului din prima citire, jumătate păstrate,
  // jumătate scoase, puse pe rând. Omul confirmă sau corectează cu un deget; fiecare răspuns
  // intră în „copia ta” (twin.ts), deci procentul „aleg ca tine” apare din prima zi. Scopul
  // aplicației e un AI care alege ca omul, nu un raport: asta e dovada, chiar de la început.
  // Rezultatul se fotografiază o dată, când apare: completările din fundal nu mai schimbă un verdict sub
  // ochii omului. Doar pozele cu verdictul final; celelalte se văd pe Azi, când sunt gata.
  const frozen = useRef<readonly PhotoView[] | null>(null);
  if (!open || !finished) frozen.current = null;
  const result = frozen.current ?? live.real;
  const guessIds = useMemo(() => pickGuessIds(result), [result]);
  // Poza de pe fundal stă destul cât să fie privită, nu clipește la fiecare poză citită.
  // Fără capturi, documente sau jocuri: e primul ecran pe care îl vede omul (raportat cu filmare).
  // Întâi una pe care AI-ul n-o scoate: un buzunar fotografiat din greșeală nu e o primă impresie.
  const good = useMemo(() => live.real.filter(showable), [live]);
  const held = useHeld(good[good.length - 1], HOLD_PHOTO_MS);
  // Poza ținută pe ecran se judecă din nou la fiecare veste: clasată între timp drept captură, pleacă pe loc.
  const shown = held && good.find(p => p.id === held.id);
  // Primele secunde: rame goale care se umplu cu primele poze bune, nu un ecran negru care pare blocat. De la a treia, poza ia tot ecranul.
  const full = good.length >= FRAMES ? shown : undefined;
  const pairPool = useMemo(() => live.real.filter(offScreen), [live]);
  const [pairsFinished, setPairsFinished] = useState(false);
  // La o nouă deschidere perechile pornesc de la 1/3.
  useEffect(() => { if (!open) setPairsFinished(false); }, [open]);
  if (!open) return null;
  // Cât întreabă „care îți place mai mult?”, totul încape pe ecran fără derulare (raportat).
  // Perechile încep devreme (de la 6 poze, nu 12: apăreau abia la 69%) și rămân și după ce citirea
  // s-a terminat, până la cele 3 alegeri (raportat: „doar 2 selecții”, citirea se terminase).
  const pairsOn = !preparing && pairPool.length >= 6 && !(finished && pairsFinished);
  const choosing = pairsOn && !pairsFinished;
  const done = reader?.done ?? 0;
  const total = reader?.total ?? 0;
  const pct = finished ? 100 : preparing ? prepPct : reader ? readPct(reader) : 0;
  let eta = '';
  // Media de la deschiderea ecranului (nu doar ultimele poze: pachetele vin în rafale, iar
  // capturile cu text merg mai încet, așa că estimarea sărea între 9 min și 2 h — raportat).
  // Afișată abia după 30 de poze și un minut, și schimbată doar când diferă cu peste 30%.
  const s0 = started.current;
  if (reader && s0 && done - s0.done >= 30 && Date.now() - s0.at >= 60_000) {
    const rate = (done - s0.done) / ((Date.now() - s0.at) / 60000);
    const raw = Math.max(1, Math.round((total - done) / Math.max(rate, 0.5)));
    const prev = shownEta.current;
    const min = prev && Math.abs(raw - prev) / prev < 0.3 ? Math.min(prev, raw) : raw;
    shownEta.current = min;
    // Rotunjit cum vorbește un om: minute până la o oră și jumătate, apoi ore întregi.
    eta = min >= 90 ? tr('lx.work.etaH', { hours: Math.round(min / 60) }) : tr('lx.work.etaMin', { minutes: min < 10 ? min : Math.round(min / 5) * 5 });
  } else if (reader && !finished) {
    eta = tr('lx.work.etaWait');
  }
  const guess = () => {
    rememberGuess(result, guessIds);
    markGuessDone();
    close();
    useLx.getState().openSort(guessIds, tr('lx.work.guessTitle'), true, false);
  };
  // Gata: direct pe pozele lui, cu ce s-a găsit. La fel pentru o galerie mică, citită toată dintr-o dată.
  if (finished && !choosing && live.real.length > 0) {
    if (!frozen.current) {
      const sure = live.real.filter(p => found.ids.has(p.id));
      const all = sure.length ? sure : live.real;
      // Un afiș sau o reclamă salvată în galerie nu e „prima poză bună” (raportat cu filmare).
      const own = all.filter(p => !p.poster);
      frozen.current = own.length ? own : all;
    }
    const mine = frozen.current;
    const count = pickGuessIds(mine).length;
    return createPortal(
      <div className="lx rc v38p-screen" role="dialog" aria-modal="true" aria-label={tr('lx.sample.eyebrow')}>
        <FirstLook photos={mine} sampling={forSample} guessCount={count >= GUESS_MIN ? count : 0} onGuess={guess} onClose={close} />
      </div>,
      document.body
    );
  }
  const facts: [number, string][] = [
    [found.faces, 'lx.work.found.faces'], [found.series, 'lx.work.found.series'],
    [found.blurry, 'lx.work.found.blurry'], [found.blinks, 'lx.work.found.blinks']
  ];
  return createPortal(
    <div className="lx rc v38p-screen" role="dialog" aria-modal="true" aria-label={tr('lx.work.title')}>
      {full && <FacePhoto key={full.id} photo={full} usable={.6} className="v38p-fade" />}
      {!full && !choosing && (
        <div className="v401-prints" aria-hidden="true">
          {[1, 2, 0].map(i => <span key={i}>{good[i] ? <Thumb key={good[i].id} id={good[i].id} lqip={good[i].lqip} edits={good[i].edits} /> : <Icon name={i === 0 ? 'heart' : i === 1 ? 'clock' : 'smile'} size={26} />}</span>)}
        </div>
      )}
      <span className={choosing ? 'v38p-shade deep' : 'v38p-shade'} aria-hidden="true" />
      <div className="v38p-work">
        <div className="v38p-work-top">
          <div className="v38p-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={tr('lx.work.title')}><i style={{ transform: `scaleX(${pct / 100})` }} /></div>
          <div className="v38p-work-count">
            <span>{preparing && prepMb
              // Cât s-a descărcat, în MB: un minut la 20% părea blocat (raportat; pe date mobile, 89 MB).
              ? tr('v38.pro.work.mb', { done: Math.round(prepMb * prepPct / 100), total: prepMb })
              : total && !preparing ? tr('lx.work.count', { done, total }) : ''}</span>
            {!block && <b>{pct}%</b>}
          </div>
        </div>
        <div className="v38p-over">
          {!choosing && full && shown && !finished && (
            <div className="v38p-seen" key={shown.id} aria-live="polite">
              {shown.faceCount > 0 && <span>{tr(plural(shown.faceCount, 'v38.pro.work.faces.one', 'v38.pro.work.faces.other'), { count: shown.faceCount })}</span>}
              {shown.reading && smileProven(shown) && <span>{tr('lx.work.chip.smile')}</span>}
              {shown.faceCount > 0 && !shown.allEyesOpen && !asleepProven(shown) && !cryingSeen(shown) && <span>{tr('lx.work.chip.eyes')}</span>}
              {seenChips(shown, locale, [tr('lx.work.chip.smile')]).map(t => <span key={t}>{t}</span>)}
            </div>
          )}
          <h2 className={choosing ? 'v38p-h1 small' : 'v38p-h1'}>{choosing ? tr('v38.pro.work.pick')
            : finished ? tr('lx.work.done') : preparing ? tr('v38.pro.work.prep') : block === 'denied' ? tr('v40.test.noAccess') : block === 'empty' ? tr('v40.test.noPhotos') : block === 'nothingNew' ? tr('lx.work.done') : total > 0 && done >= total ? tr('v39.om.read.compare') : tr(forSample ? 'v38.pro.work.sample' : 'lx.work.title')}</h2>
          {!choosing && <p className="v38p-sub">{finished ? tr('lx.work.doneSub')
            : preparing ? tr('lx.work.prepSub')
              : block ? tr(`lx.work.block.${block}`)
                : !total ? tr('lx.work.starting')
                  : forSample ? tr('v38.pro.work.sampleSub') : `${eta ? `${eta}. ` : ''}${tr('lx.work.tip')}`}</p>}
          {devUnlimitedAvailable && !reader && !finished && stage && <small className="v38p-small light">{stage}</small>}
          {block && !finished && (block === 'limited' || block === 'denied'
            ? <button className="v38p-cta" onClick={() => void openAppSettings()}>{tr('lx.work.block.openSettings')}</button>
            : block === 'engines'
              // Alegerea de rețea pe loc, nu doar drumul spre Setări (Muse val 18, A-B2): pe date mobile,
              // cu „Doar pe Wi-Fi”, așteptarea era fără termen.
              ? <>
                  <button className="v38p-cta" onClick={() => {
                    // Descărcarea anunță singură ENGINES_READY_EVENT la final, iar citirea repornește atunci.
                    void import('./dataMode').then(m => { m.setDataMode('any'); return import('./clipBackfill'); }).then(x => { void x.startClipBackfill(true); }).catch(() => undefined);
                    setBlock(null);
                  }}>{tr('lx.work.block.engines.now', { mb: Math.round(essentialMb() / 10) * 10 })}</button>
                  <button className="v38p-link" onClick={() => { close(); useLx.getState().setTab('settings'); }}>{tr('lx.work.block.engines.cta')}</button>
                </>
              : block === 'stopped' || block === 'slow' || block === 'failed'
                ? <button className="v38p-cta" onClick={() => { setBlock(null); void readWholeGallery(true); }}>{tr('lx.work.block.start')}</button>
                : null)}
          {!choosing && found.faces + found.series + found.blurry + found.blinks > 0 && (
            <div className="v38p-found">
              {facts.filter(([n]) => n > 0).map(([n, key]) => <span key={key}><b>{n.toLocaleString(intlTag(locale))}</b>{tr(key)}</span>)}
            </div>
          )}
          {!choosing && wow && wow.duplicates > 0 && (
            <p className="v38p-fact">{tr(plural(wow.duplicates, 'v39.fix.copies.one', 'v39.fix.copies'), { count: wow.duplicates, size: formatBytes(wow.wastedBytes, locale) })}</p>
          )}
          {/* Pauza de antrenament spusă aici, unde se uită omul, nu doar pe Azi (L1-5). */}
          {reader?.paused === 'training' && !finished && (
            <div className="v38p-pause" role="status">
              <b>{tr('lx.trainPause.title', { count: reader.done })}</b>
              <span>{tr('lx.trainPause.sub', { left: reader.total - reader.done })}</span>
              <button className="v38p-cta" onClick={() => { close(); openTasteQuiz(); }}>{tr('lx.brain.train')}</button>
              <button className="v38p-link" onClick={continueWithoutTraining}>{tr('lx.trainPause.skip')}</button>
            </div>
          )}
          {pairsOn && <TastePairs pool={pairPool} onDone={() => setPairsFinished(true)} />}
          <button data-back className={finished && !choosing ? 'v38p-cta' : 'v38p-link'} onClick={() => (finished && choosing ? setPairsFinished(true) : close())}>{finished ? tr('lx.work.see') : tr('lx.work.useApp')}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Cât stă o poză pe fundal în timpul citirii. */
const HOLD_PHOTO_MS = 2600;
const FRAMES = 3;
/** Ultima valoare, schimbată cel mult o dată la `ms`: citirea aduce câteva poze pe secundă. */
function useHeld<T extends { id: string }>(value: T | undefined, ms: number): T | undefined {
  const [held, setHeld] = useState(value);
  const at = useRef(0);
  useEffect(() => {
    if (value?.id === held?.id) return;
    const wait = !held || !value ? 0 : Math.max(0, at.current + ms - Date.now());
    const id = window.setTimeout(() => { at.current = Date.now(); setHeld(value); }, wait);
    return () => window.clearTimeout(id);
  }, [value, held, ms]);
  return held;
}

/**
 * Cât citesc pozele: „care îți place mai mult?”, de 3 ori, între două poze ale omului
 * (din aceeași serie când se poate, altfel două cu oameni, apropiate în timp). Fiecare
 * alegere e o pereche pentru modelul de gust (core/learning/pairs): AI-ul pornește deja
 * personalizat, iar așteptarea devine joc, nu timp pierdut.
 */
const PAIRS_WANTED = 3;
function pickPair(pool: readonly PhotoView[], used: ReadonlySet<string>): [PhotoView, PhotoView] | null {
  const free = pool.filter(p => !used.has(p.id));
  const groups = new Map<string, PhotoView[]>();
  for (const p of free) if (p.groupId) groups.set(p.groupId, [...(groups.get(p.groupId) ?? []), p]);
  for (const g of groups.values()) if (g.length >= 2) return [g[0], g[1]];
  const people = free.filter(p => p.faceCount > 0);
  const list = people.length >= 2 ? people : free;
  return list.length >= 2 ? [list[list.length - 2], list[list.length - 1]] : null;
}
export function TastePairs({ pool, onDone }: { pool: readonly PhotoView[]; onDone?: () => void }) {
  const tr = useTr();
  const [used, setUsed] = useState<Set<string>>(() => new Set());
  const [done, setDone] = useState(0);
  /** Doar alegerile reale (nu „Amândouă”/„Niciuna”): mesajul de final număra și săririle
   *  drept „am învățat din N alegeri”, deși nu se notase nicio pereche. */
  const [picks, setPicks] = useState(0);
  // Perechea rămâne pe loc până alege omul (nu sare când vin poze noi).
  const [pair, setPair] = useState<[PhotoView, PhotoView] | null>(null);
  useEffect(() => { noteTrainingInvite(); }, []);
  // Perechea apare doar cu ambele miniaturi gata: altfel se vedea întâi ștearsă (video 3 dec.).
  const [ready, setReady] = useState<string>('');
  useEffect(() => { if (!pair && done < PAIRS_WANTED) setPair(pickPair(pool, used)); }, [pool, used, pair, done]);
  useEffect(() => {
    if (!pair) return;
    let alive = true;
    const key = pair[0].id + pair[1].id;
    const wait = Promise.all(pair.map(p => getCachedThumbUrl(p.id).catch(() => null)));
    void Promise.race([wait, new Promise(r => setTimeout(r, 2500))]).then(() => { if (alive) setReady(key); });
    return () => { alive = false; };
  }, [pair]);
  useEffect(() => { if (done >= PAIRS_WANTED) onDone?.(); }, [done, onDone]);
  // Perechea următoare se pregătește clară cât omul se uită la cea de acum.
  useEffect(() => {
    if (!pair || done + 1 >= PAIRS_WANTED) return;
    const next = pickPair(pool, new Set([...used, pair[0].id, pair[1].id]));
    if (next) for (const p of next) { void getCachedThumbUrl(p.id).catch(() => null); void sharpUrl(p.id, TILE_SIZE, true); }
  }, [pair]); // eslint-disable-line react-hooks/exhaustive-deps
  if (done >= PAIRS_WANTED) return <p className="v38p-sub" role="status">{picks > 0 ? tr('lx.work.pickDone', { count: picks }) : tr('lx.work.pickSkipped')}</p>;
  if (!pair || ready !== pair[0].id + pair[1].id) return null;
  const skip = () => {
    setUsed(u => new Set([...u, pair[0].id, pair[1].id]));
    setDone(d => d + 1);
    setPair(null);
  };
  const choose = (w: PhotoView, l: PhotoView) => {
    recordPair(w.id, l.id);
    setPicks(p => p + 1);
    setUsed(u => new Set([...u, w.id, l.id]));
    setDone(d => d + 1);
    setPair(null);
  };
  return (
    <div className="v38p-pairs" key={pair[0].id + pair[1].id}>
      <small>{done + 1}/{PAIRS_WANTED}</small>
      <div className="v38p-pair">
        <button onClick={() => choose(pair[0], pair[1])} aria-label={tr('lx.work.pickLeft')}><Thumb id={pair[0].id} lqip={pair[0].lqip} edits={pair[0].edits} urgent /></button>
        <button onClick={() => choose(pair[1], pair[0])} aria-label={tr('lx.work.pickRight')}><Thumb id={pair[1].id} lqip={pair[1].lqip} edits={pair[1].edits} urgent /></button>
      </div>
      {/* Uneori îți plac amândouă sau niciuna (cerut): fără pereche forțată, doar trecem mai departe. */}
      <div className="v38p-pair-alt">
        <button onClick={skip}>{tr('lx.work.pickBoth')}</button>
        <button onClick={skip}>{tr('lx.work.pickNone')}</button>
      </div>
    </div>
  );
}

const GUESS_KEY = 'cp.guess.done';
function guessDone(): boolean { try { return localStorage.getItem(GUESS_KEY) === '1'; } catch { return true; } }
const guessListeners = new Set<() => void>();
export function markGuessDone(): void {
  try { localStorage.setItem(GUESS_KEY, '1'); } catch { /* fără stocare */ }
  for (const f of guessListeners) f();
}

/**
 * Alegerile de verificat pentru „Te-am ghicit?” (gol cât cardul nu are ce arăta). Azi îl
 * folosește și ca să nu pună dedesubt încă un card „AI-ul tău” cu altă chemare.
 */
export function useGuessIds(): string[] {
  const photos = useLxPhotos();
  const [hidden, setHidden] = useState(guessDone);
  useEffect(() => {
    const f = () => setHidden(true);
    guessListeners.add(f);
    return () => { guessListeners.delete(f); };
  }, []);
  return useMemo(() => {
    if (hidden) return [];
    const mine = photos.filter(p => p.aiDecided && !p.aside).sort((a, b) => b.importedAt - a.importedAt).slice(0, 300);
    const ids = pickGuessIds(mine);
    return ids.length >= GUESS_MIN ? ids : [];
  }, [photos, hidden]);
}

/**
 * „Te-am ghicit?” rămâne pe Azi până omul face verificarea sau o închide (raportat: apărea doar
 * o dată, la finalul primei citiri; închisă acolo, nu se mai găsea). Alegerile AI-ului din
 * ultimele poze decise de el.
 */
export function GuessCard() {
  const tr = useTr();
  const ids = useGuessIds();
  const photos = useLxPhotos();
  const sample = useLx(s => s.sampleResult);
  // Cardul „Prima privire” cere deja aceleași alegeri: un singur loc odată.
  if (ids.length === 0 || sampleOfToday(sample)) return null;
  const close = markGuessDone;
  return (
    <section className="lx-card lx-guess" role="status">
      <button className="lx-auto-close" onClick={close} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
      <span className="lx-eyebrow">{tr('lx.guess.eyebrow')}</span>
      <b>{tr('lx.work.guessTitle')}</b>
      <span>{tr('lx.guess.sub', { count: ids.length })}</span>
      <button className="lx-btn primary wide" onClick={() => { rememberGuess(photos, ids); close(); useLx.getState().openSort(ids, tr('lx.work.guessTitle'), true, false); }}>
        {tr('lx.guess.go')}
      </button>
    </section>
  );
}

/** „Analizează toată galeria”: același drum de pe cardul primei priviri și din rândul de pe Azi. */
export async function readTheRest(): Promise<void> {
  if (!(await batteryOkForFullRead())) return;
  useLx.getState().setSampleResult(null);
  useLx.getState().setWorkMode(true);
  void startFullRead();
}

/**
 * Bateria restricționată oprește citirea în fundal: întrebat chiar la apăsare, pe ORICE drum spre
 * citirea întreagă (Muse val 17, D6; val 18, B4 — drumul din Curățenie o sărea). `false` = omul a
 * ales setările (citirea nu pornește acum); `true` = pornește.
 */
export async function batteryOkForFullRead(): Promise<boolean> {
  const now = await readBatteryRestriction().catch(() => 'unknown' as BatteryRestriction);
  if (now === 'unknown' || now === 'unrestricted') return true;
  const st = useStore.getState();
  const allow = await st.askConfirm(t(st.locale, 'lx.sample.bgAsk'), { confirmLabel: t(st.locale, 'lx.sample.bgAllow'), cancelLabel: t(st.locale, 'lx.sample.bgAnyway') });
  if (allow) { void openBatterySettings(); return false; }
  return true;
}
