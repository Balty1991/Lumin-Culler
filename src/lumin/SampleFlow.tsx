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
import { sharpUrl, TILE_SIZE } from './sharp';
import { getCachedThumbUrl } from '../core/thumbUrlCache';
import { seriesExtras } from './LumiFeed';
import { continueWithoutTraining, lastReaderBlock, lastReaderStage, readWholeGallery, startFullRead, storedSampleResult, type ReaderBlock } from './galleryReader';
import { formatBytes } from '../core/freedSpace';
import { listPhotosInRange, openAppSettings } from '../core/nativeMediaLibrary';
import { devUnlimitedAvailable } from '../core/entitlement';
import { useLxPhotos } from './useLxPhotos';
import { photoTime } from './days';
import { intlTag, t } from '../i18n';
import { translateSceneTag } from '../core/sceneTagLabels';
import { ENGINES, ESSENTIAL_ENGINES, useEngines } from './engines';
import { useModelsState } from './aiModels';
import { recordPair } from '../core/learning/pairs';
import { WhoIsThis } from './WhoIsThis';
import { openBatterySettings, readBatteryRestriction, type BatteryRestriction } from '../core/backgroundAnalysis';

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
  const setSampleResult = useLx(s => s.setSampleResult);
  const setWorkMode = useLx(s => s.setWorkMode);
  const reader = useLx(s => s.reader);
  const setTab = useLx(s => s.setTab);
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const premiumLocked = useStore(s => s.premiumLocked);
  const result = live ?? storedSampleResult();
  // Pentru toată galeria: Android să nu oprească citirea când omul iese din aplicație.
  const [battery, setBattery] = useState<BatteryRestriction>('unknown');
  useEffect(() => {
    let alive = true;
    const read = () => { void readBatteryRestriction().then(b => { if (alive) setBattery(b); }); };
    read();
    document.addEventListener('visibilitychange', read);
    return () => { alive = false; document.removeEventListener('visibilitychange', read); };
  }, []);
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
    // „Cele mai bune” înseamnă oameni: o cutie de pastile păstrată nu are ce căuta aici (raportat).
    const withPeople = kept.filter(p => (p.faceCount ?? 0) > 0);
    const best = [...(withPeople.length >= 2 ? withPeople : kept)].sort((a, b) => b.aiScore - a.aiScore);
    // Ce a fost verificat, spus pe față: perioada și din ce e făcut numărul (raportat: „acasă spune
    // 72, în galerie 76, și nu spune ce sunt cele 72, de când, de unde”).
    const times = mine.map(photoTime).filter(t => t > 0).sort((a, b) => a - b);
    return {
      ids: [...mine].sort((a, b) => photoTime(b) - photoTime(a)).map(p => p.id),
      from: times[0], to: times[times.length - 1],
      real: real.length,
      total: mine.length,
      kept: kept.length,
      series: seriesExtras(real).extras.length,
      blurry: selectBlurry(real).length,
      blinks: selectBlinks(real).length,
      // Ce ai rezolvat tu (aiDecided === false) nu mai apare: situația e rezolvată (cerut).
      seriesIds: seriesExtras(real).extras.filter(open).map(p => p.id),
      blurryIds: selectBlurry(real).filter(open).map(p => p.id),
      blinksIds: selectBlinks(real).filter(open).map(p => p.id),
      aside: mine.length - real.length,
      // Coada reală a eșantionului: pozele la care AI-ul nu s-a hotărât (Muse val 17, D3).
      waitingIds: real.filter(p => p.status === 'review' && open(p)).map(p => p.id),
      best: best.slice(0, 4)
    };
  }, [result, photos]);
  if (!result || !sum || reader) return null;
  const fmtDay = (t: number) => new Date(t).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' });
  const full = async () => {
    if (!(await batteryOkForFullRead())) return;
    setSampleResult(null);
    setWorkMode(true);
    void startFullRead();
  };
  // Fiecare cifră deschide pozele ei (cerut: „ar trebui să fie ca link, să le poți vedea”).
  const facts = ([
    [sum.series, 'lx.sample.series', sum.seriesIds],
    [sum.blurry, 'lx.sample.blurry', sum.blurryIds],
    [sum.blinks, 'lx.sample.blinks', sum.blinksIds]
  ] as const).filter(([n]) => n > 0).map(([n, key, ids]) => ({ text: tr(key, { count: n }), ids, compare: key === 'lx.sample.series' }));
  return (
    <section className="lx-card lx-sample" role="status">
      <span className="lx-eyebrow">{tr('lx.sample.eyebrow')}</span>
      <b className="lx-sample-title">{tr('lx.sample.title2', { total: sum.total })}</b>
      <span className="lx-sample-partial">
        {sum.from && sum.to ? tr('lx.sample.range', { from: fmtDay(sum.from), to: fmtDay(sum.to) }) + ' ' : ''}
        {tr('lx.sample.made', { real: sum.real, aside: sum.aside })}
      </span>
      <span className="lx-sample-kept">{tr('lx.sample.keptLine', { kept: sum.kept, real: sum.real })}</span>
      {/* Câte s-au citit dar n-au intrat (copii identice, fișiere stricate): altfel „150” la început și „56” la final nu se leagă. */}
      {(result.read ?? 0) > sum.total && <span className="lx-sample-partial">{tr('lx.sample.skippedRead', { read: result.read ?? 0, skipped: (result.read ?? 0) - sum.total })}</span>}
      {result.left > 0 && <span className="lx-sample-partial">{tr('lx.sample.partial2', { left: result.left })}</span>}
      <button className="lx-link" onClick={() => useLx.getState().openViewer(sum.ids, 0)}>{tr('lx.sample.seeThese', { total: sum.total })} ›</button>
      {facts.length > 0 && <div className="lx-sample-facts">{facts.map(f => (
        <button key={f.text} className="lx-sample-fact" onClick={() => f.compare
          // Dublurile se deschid la alegere, cu seria dedesubt și „Compară” (una lângă alta), nu ca poze simple (raportat).
          ? useLx.getState().openSort([...f.ids], f.text)
          : useLx.getState().openViewer([...f.ids], 0)}>{f.text} <b aria-hidden="true">›</b></button>
      ))}</div>}
      {sum.best.length > 0 && (
        <div className="lx-sample-best" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
          {sum.best.map((p, i) => (
            <button key={p.id} style={{ aspectRatio: '1', overflow: 'hidden', position: 'relative', padding: 0, border: 0, borderRadius: 14 }} onClick={() => useLx.getState().openViewer(sum.best.map(x => x.id), i)}>
              <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
            </button>
          ))}
        </div>
      )}
      {/* Ce te așteaptă, cu aceleași două drumuri ca pe Azi: „Decide tu” (gratuit) și mutarea în
          bloc (Pro) — beneficiul întâlnit în primele minute, pe poze reale, nu abia a doua zi
          (Muse val 17, D3). Fără cifre proiectate: doar coada eșantionului. */}
      {sum.waitingIds.length >= 5 && (
        <div className="lx-sample-waiting">
          <b>{tr('lx.sample.waiting', { count: sum.waitingIds.length })}</b>
          <div className="lx-decide-actions">
            <button className="lx-btn ghost" onClick={() => useLx.getState().openSort([...sum.waitingIds], tr('lx.sort.today'))}>{tr('lx.today.check')}</button>
            <button className="lx-btn ghost" onClick={() => void (async () => {
              const st = useStore.getState();
              if (st.premiumLocked) { st.gatePremium('acceptAll'); return; }
              const ok = await st.askConfirm(tr('lx.today.acceptAll.confirm', { count: sum.waitingIds.length }), { confirmLabel: tr('lx.today.acceptAll') });
              if (ok) await st.acceptDayPicks([...sum.waitingIds]);
            })()}>
              {tr('lx.today.acceptAll')}{premiumLocked && <b className="lx-pro">PRO</b>}
            </button>
          </div>
        </div>
      )}
      <div className="lx-sample-steps">
        {!readTasteQuizDone() && !trainingInvitedThisSession() && (
          <button className="lx-sample-step" onClick={openTasteQuiz}>
            <i aria-hidden="true">🎯</i><span><b>{tr('lx.sample.train')}</b><small>{tr('lx.sample.trainSub')}</small></span>
          </button>
        )}
        <button className="lx-sample-step" onClick={() => setTab('days')}>
          <i aria-hidden="true">🖼️</i><span><b>{tr('lx.sample.see')}</b><small>{tr('lx.sample.seeSub')}</small></span>
        </button>
      </div>
      {/* Sortarea întregii galerii, pregătită ca lumea (cerut): în fundal permis, la încărcat,
          fără să umble omul prin aplicație cât lucrează; te anunț când termin. */}
      <div className="lx-sample-prep">
        <b>{tr('lx.sample.prepTitle')}</b>
        {battery !== 'unknown' && (
          <div className="lx-sample-prep-row">
            <i aria-hidden="true">🔋</i>
            <span><b>{tr('lx.sample.bg')}</b><small>{tr('lx.sample.bgSub')}</small></span>
            {battery === 'unrestricted'
              ? <em className="lx-pill ok">✓ {tr('lx.sample.bgOk')}</em>
              : <button className="lx-btn ghost small" onClick={() => void openBatterySettings()}>{tr('lx.sample.bgAllow')}</button>}
          </div>
        )}
        <div className="lx-sample-prep-row">
          <i aria-hidden="true">🔌</i>
          <span><b>{tr('lx.sample.charge')}</b><small>{tr('lx.sample.chargeSub')}</small></span>
        </div>
      </div>
      <button className="lx-btn primary wide" onClick={() => void full()}>
        {result.left > 0 ? tr('lx.sample.full', { count: result.left }) : tr('lx.sample.fullPlain')}
      </button>
    </section>
  );
}

/** Lista goală, cu identitate stabilă: statisticile ecranului de lucru când e închis. */
const NO_PHOTOS: PhotoView[] = [];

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
  const base = useRef<Set<string> | null>(null);
  if (open && !base.current) base.current = new Set(photos.map(p => p.id));
  if (!open && base.current) base.current = null;
  const live = useMemo(() => {
    // Închis, ecranul nu calculează nimic: memoul rula filtre peste toată biblioteca la
    // fiecare schimbare a pozelor, toată sesiunea, pentru un ecran aproape mereu închis.
    if (!open) return { real: NO_PHOTOS, latest: undefined, faces: 0, series: 0, blurry: 0, blinks: 0, best: NO_PHOTOS };
    const fresh = base.current ? photos.filter(p => !base.current!.has(p.id)) : [];
    const real = fresh.filter(p => !p.aside);
    const kept = real.filter(p => p.status === 'selected');
    const withPeople = kept.filter(p => p.faceCount > 0);
    return {
      real,
      latest: real[real.length - 1] ?? fresh[fresh.length - 1],
      faces: real.reduce((a, p) => a + (p.faceCount || 0), 0),
      series: seriesExtras(real).extras.length,
      blurry: selectBlurry(real).length,
      blinks: selectBlinks(real).length,
      best: [...(withPeople.length >= 2 ? withPeople : kept)].sort((a, b) => b.aiScore - a.aiScore).slice(0, 4)
    };
  }, [photos, open]); // eslint-disable-line react-hooks/exhaustive-deps -- base se schimbă odată cu open
  // „Te-am ghicit?”: la final, 12 alegeri ale AI-ului din prima citire, jumătate păstrate,
  // jumătate scoase, puse pe rând. Omul confirmă sau corectează cu un deget; fiecare răspuns
  // intră în „copia ta” (twin.ts), deci procentul „aleg ca tine” apare din prima zi. Scopul
  // aplicației e un AI care alege ca omul, nu un raport: asta e dovada, chiar de la început.
  const guessIds = useMemo(() => pickGuessIds(live.real), [live.real]);
  // Ultimele poze citite, ca „orbită” în jurul inelului.
  // Pozele adevărate (nu capturile și documentele), cele mai noi citite.
  const orbit = useMemo(() => {
    const real = photos.filter(p => !p.aside);
    return (real.length >= 8 ? real : photos).slice(-8).reverse();
  }, [photos.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pairsFinished, setPairsFinished] = useState(false);
  // La o nouă deschidere perechile pornesc de la 1/3, deci și inelul revine la forma lor
  // (rămânea mare, iar perechea împingea butoanele sub ecran).
  useEffect(() => { if (!open) setPairsFinished(false); }, [open]);
  if (!open) return null;
  // Cât întreabă „care îți place mai mult?”, totul încape pe ecran fără derulare (raportat).
  // Perechile încep devreme (de la 6 poze, nu 12: apăreau abia la 69%) și rămân și după ce citirea
  // s-a terminat, până la cele 3 alegeri (raportat: „doar 2 selecții”, citirea se terminase).
  const pairsOn = !preparing && live.real.length >= 6 && !(finished && pairsFinished);
  // După cele 3 alegeri, inelul și orbita revin la mărimea lor (rămâneau mici, video 3 dec.).
  const pairsCompact = pairsOn && !pairsFinished;
  const done = reader?.done ?? 0;
  const total = reader?.total ?? 0;
  const pct = finished ? 100 : preparing ? prepPct : total ? Math.round((done / total) * 100) : 0;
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
  return createPortal(
    <div className={`lx lx-work rc${live.latest && !finished ? ' scanning' : ''}${pairsCompact ? ' pairs' : ''}`} role="dialog" aria-modal="true" aria-label={tr('lx.work.title')}>
      <div className="lx-work-aurora" aria-hidden="true" />
      <div className="lx-work-core">
        <div className="lx-work-ring" style={{ ['--p' as string]: `${pct}` }}>
          <div className="lx-work-orbit" aria-hidden="true">
            {orbit.map((p, i) => (
              <span key={p.id} style={{ ['--i' as string]: `${i}` }}><i><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /></i></span>
            ))}
          </div>
          {live.latest && !finished && (
            <div className="lx-work-eye" key={live.latest.id} aria-hidden="true">
              <Thumb id={live.latest.id} lqip={live.latest.lqip} edits={live.latest.edits} />
              <i className="lx-work-scan" />
            </div>
          )}
          <b className={live.latest && !finished ? 'lx-work-pct over' : 'lx-work-pct'}>{pct}%</b>
        </div>
        <h2>{finished ? tr('lx.work.done') : preparing ? tr('lx.work.prep') : tr(forSample ? 'lx.sample.eyebrow' : 'lx.work.title')}</h2>
        {/* Cât s-a descărcat, în MB: un minut la 20% părea blocat (raportat; pe date mobile, 89 MB). */}
        {preparing && prepMb && <p className="lx-work-eta">{tr('lx.work.prepMb', { done: Math.round(prepMb * prepPct / 100), total: prepMb })}</p>}
        <p>{finished ? tr(forSample ? 'lx.sample.doneSub' : 'lx.work.doneSub') : preparing ? tr('lx.work.prepSub') : total ? tr('lx.work.count', { done, total }) : block ? tr(`lx.work.block.${block}`) : tr('lx.work.starting')}</p>
        {devUnlimitedAvailable && !reader && !finished && stage && <small className="lx-hint">🔧 {stage}</small>}
        {block && !finished && (block === 'limited' || block === 'denied'
          ? <button className="lx-btn primary wide" onClick={() => void openAppSettings()}>{tr('lx.work.block.openSettings')}</button>
          : block === 'engines'
            // Alegerea de rețea pe loc, nu doar drumul spre Setări (Muse val 18, A-B2): pe date mobile,
            // cu „Doar pe Wi-Fi”, așteptarea era fără termen.
            ? <div className="lx-decide-actions">
                <button className="lx-btn primary" onClick={() => {
                  // Descărcarea anunță singură ENGINES_READY_EVENT la final, iar citirea repornește atunci.
                  void import('./dataMode').then(m => { m.setDataMode('any'); return import('./clipBackfill'); }).then(x => { void x.startClipBackfill(true); }).catch(() => undefined);
                  setBlock(null);
                }}>{tr('lx.work.block.engines.now', { mb: Math.round(essentialMb() / 10) * 10 })}</button>
                <button className="lx-btn ghost" onClick={() => { close(); useLx.getState().setTab('settings'); }}>{tr('lx.work.block.engines.cta')}</button>
              </div>
            : block === 'stopped' || block === 'slow' || block === 'failed'
              ? <button className="lx-btn primary wide" onClick={() => { setBlock(null); void readWholeGallery(true); }}>{tr('lx.work.block.start')}</button>
              : null)}
        {live.latest && !finished && (
          <div className="lx-work-chips" key={live.latest.id} aria-live="polite">
            {live.latest.faceCount > 0 && <span>👤 {tr('lx.work.chip.faces', { count: live.latest.faceCount })}</span>}
            {live.latest.bestSmile >= 0.5 && <span>😊 {tr('lx.work.chip.smile')}</span>}
            {live.latest.faceCount > 0 && !live.latest.allEyesOpen && <span>😑 {tr('lx.work.chip.eyes')}</span>}
            {(live.latest.sceneTags ?? []).filter(t => !/^(fun|leisure|event|skin|flesh)$/i.test(t)).slice(0, 2).map(t => <span key={t}>{translateSceneTag(t, locale)}</span>)}
            {/* Spus în cuvinte: „★ 92” nu se înțelegea (raportat). */}
            {live.latest.aiScore > 0 && <span>{tr('lx.work.chip.score', { score: Math.round(live.latest.aiScore) })}</span>}
          </div>
        )}
        {(live.faces + live.series + live.blurry + live.blinks > 0 || finished) && (
          <div className="lx-work-found">
            <span><b>{live.faces}</b>{tr('lx.work.found.faces')}</span>
            <span><b>{live.series}</b>{tr('lx.work.found.series')}</span>
            <span><b>{live.blurry}</b>{tr('lx.work.found.blurry')}</span>
            <span><b>{live.blinks}</b>{tr('lx.work.found.blinks')}</span>
            {wow && wow.duplicates > 0 && (
              <span className="lx-work-found-dups"><b>{wow.duplicates}</b>{tr('lx.work.found.dups', { size: formatBytes(wow.wastedBytes, locale) })}</span>
            )}
          </div>
        )}
        {/* Pauza de antrenament spusă aici, unde se uită omul, nu doar pe Azi (L1-5). */}
        {reader?.paused === 'training' && !finished && (
          <div className="lx-work-train" role="status">
            <b>{tr('lx.trainPause.title', { count: reader.done })}</b>
            <span>{tr('lx.trainPause.sub', { left: reader.total - reader.done })}</span>
            <div className="lx-decide-actions">
              <button className="lx-btn primary" onClick={() => { close(); openTasteQuiz(); }}>{tr('lx.brain.train')}</button>
              <button className="lx-btn ghost" onClick={continueWithoutTraining}>{tr('lx.trainPause.skip')}</button>
            </div>
          </div>
        )}
        {finished && live.best.length > 0 && (
          <div className="lx-work-best">
            <small>{tr('lx.work.best')}</small>
            <div>{live.best.map((p, i) => <i key={p.id} style={{ ['--i' as string]: `${i}` }}><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /></i>)}</div>
          </div>
        )}
        {pairsOn && <TastePairs pool={live.real} onDone={() => setPairsFinished(true)} />}
        {/* „Cine e ea?”: fața văzută cel mai des, numită dintr-un cuvânt. De aici totul devine
            personal: „Am păstrat-o: e Angi…”, căutarea „Angi la mare”. Pe Azi era jos, nevăzut. */}
        {finished && <div className="lx-work-who"><WhoIsThis /></div>}
        {!finished && !forSample && eta && <p className="lx-work-eta">{eta}</p>}
        {!finished && !pairsOn && <p className="lx-work-tip">{tr(forSample ? 'lx.sample.readingSub' : 'lx.work.tip')}</p>}
        {finished && guessIds.length >= 6 && (
          <button className="lx-btn primary wide lx-work-guess" onClick={() => { close(); markGuessDone(); useLx.getState().openSort(guessIds, tr('lx.work.guessTitle'), true, false); }}>
            {tr('lx.work.guess', { count: guessIds.length })}
          </button>
        )}
        <button className={finished && guessIds.length < 6 ? 'lx-btn primary wide' : 'lx-btn ghost wide'} onClick={close}>
          {finished ? tr('lx.work.see') : tr('lx.work.useApp')}
        </button>
      </div>
    </div>,
    document.body
  );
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
  if (done >= PAIRS_WANTED) return <p className="lx-work-pick-done">✓ {picks > 0 ? tr('lx.work.pickDone', { count: picks }) : tr('lx.work.pickSkipped')}</p>;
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
    <div className="lx-work-pick" key={pair[0].id + pair[1].id}>
      <small>{tr('lx.work.pick')} <span>{done + 1}/{PAIRS_WANTED}</span></small>
      <div>
        <button onClick={() => choose(pair[0], pair[1])} aria-label={tr('lx.work.pickLeft')}><Thumb id={pair[0].id} lqip={pair[0].lqip} edits={pair[0].edits} urgent /></button>
        <button onClick={() => choose(pair[1], pair[0])} aria-label={tr('lx.work.pickRight')}><Thumb id={pair[1].id} lqip={pair[1].lqip} edits={pair[1].edits} urgent /></button>
      </div>
      {/* Uneori îți plac amândouă sau niciuna (cerut): fără pereche forțată, doar trecem mai departe. */}
      <div className="lx-work-pick-alt">
        <button onClick={skip}>{tr('lx.work.pickBoth')}</button>
        <button onClick={skip}>{tr('lx.work.pickNone')}</button>
      </div>
    </div>
  );
}

/** 12 alegeri ale AI-ului: jumătate păstrate (cele mai sigure), jumătate scoase, alternate. */
export function pickGuessIds(photos: readonly PhotoView[]): string[] {
  const real = photos.filter(p => !p.aside);
  const keep = real.filter(p => p.status === 'selected').sort((a, b) => b.aiScore - a.aiScore).slice(0, 6);
  const drop = real.filter(p => p.status === 'rejected').sort((a, b) => a.aiScore - b.aiScore).slice(0, 6);
  const out: string[] = [];
  for (let i = 0; i < 6; i++) { if (keep[i]) out.push(keep[i].id); if (drop[i]) out.push(drop[i].id); }
  return out;
}
const GUESS_KEY = 'cp.guess.done';
function guessDone(): boolean { try { return localStorage.getItem(GUESS_KEY) === '1'; } catch { return true; } }
const guessListeners = new Set<() => void>();
function markGuessDone(): void {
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
    return ids.length >= 6 ? ids : [];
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
  if (ids.length === 0) return null;
  const close = markGuessDone;
  return (
    <section className="lx-card lx-guess" role="status">
      <button className="lx-auto-close" onClick={close} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
      <span className="lx-eyebrow">{tr('lx.guess.eyebrow')}</span>
      <b>{tr('lx.work.guessTitle')}</b>
      <span>{tr('lx.guess.sub', { count: ids.length })}</span>
      <button className="lx-btn primary wide" onClick={() => { close(); useLx.getState().openSort(ids, tr('lx.work.guessTitle'), true, false); }}>
        {tr('lx.guess.go')}
      </button>
    </section>
  );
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
