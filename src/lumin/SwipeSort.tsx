import { NotSoSheet } from './NotSoSheet';
import { leanOf } from './notSoFix';
import { framesOf } from './seriesIndex';
import { cryingSeen } from '../core/evidence';
import { learningNow } from './learning';
import { markPostponed, unmarkPostponed } from './postponed';
import { useLayerA11y } from '../ui/useLayerA11y';
import { usePacedPhotos } from './useLxPhotos';
import { devUnlimitedAvailable } from '../core/entitlement';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { seriesLeader, useStore, type PhotoView } from '../state/store';
import { RitualDone } from '../ui/RitualDone';
import { recordDailyGuess } from '../core/tasteScore';
import { recordPersonDecision } from '../core/personTaste';
import { readTwin, recordTwinDecision } from './twin';
import { notePilotCheck } from './autoSort';
import { forgetPilotVerdict } from '../core/pilot';
import { SELECT_THRESHOLD, REJECT_THRESHOLD } from '../core/importPipeline';
import { personalWhy, useWhyContext } from './why';
import { edgeText } from './lookData';
import { reasonOnly } from './whyText';
import { sortCount } from './sortCount';
import { CloudLine } from './CloudParts';
import { useLx } from './lxStore';
import { useTr } from './context';
import { Thumb } from './Thumb';
import { photoTime } from './days';
import { haptic } from '../core/device';
import { claimPaywall, markActivation, setPaywallContext, sortEarnedOffer } from './paywallMoment';
import { clearSortSession, matchSortSession, readSortSession, remainingOf, writeSortSession, type SortSession } from './sortSession';
import { plural, t } from '../i18n';
import { useHoldAnalysis } from './useHoldAnalysis';
import { renderDayCard, shareCard } from './shareCards';
import { getDisplayUrl } from '../core/previewUrlCache';
import { Icon } from './icons';
import { intlTag } from '../i18n';
import { readRitualDays } from '../core/ritualStreak';
import { startOfDay } from '../core/todayDigest';
import { beautyScore } from './beauty';
import { recordPair } from '../core/learning/pairs';
import { lockedFromAutoDecision } from '../core/aiDecision';
import { markAsked } from '../core/learning/mistakes';
import { activeRules, featuresOf, forgetReason, reasonsFor, recordReason, type CorrectionReason, type ReasonFeatures } from '../core/learning/reasons';
import { db } from '../core/db';
import { SortCard, paintDrag, clearDrag, type StageSize } from './SortCard';
import { fitPhoto, loadGeo, peekGeo } from './sortFit';
import { canSharpen, SCREEN_SIZE, sharpUrl } from './sharp';
import { KeptCollage } from './KeptCollage';
import { seriesMoment } from './seriesMoment';
import './v38-sort.css';

type Verdict = 'keep' | 'drop' | 'unsure';
/** Cât trebuie tras cardul ca să conteze ca decizie. */
const COMMIT_PX = 96;
/** Sub atât, degetul a atins, nu a tras. */
const TAP_PX = 9;
/** Până la atâtea poze, progresul e pe segmente; peste, segmentele ar fi fire de păr. */
const MAX_SEGMENTS = 12;
const FLY_MS = 220;
/** În primele sortări butoanele au și text; apoi rămân doar semnele (numele rămâne pentru TalkBack). */
const LABEL_OPENS = 5;
const OPENS_KEY = 'cp.sortOpens';
function countOpen(): number {
  try {
    const n = (Number(localStorage.getItem(OPENS_KEY)) || 0) + 1;
    if (n <= LABEL_OPENS + 1) localStorage.setItem(OPENS_KEY, String(n));
    return n;
  } catch { return 1; }
}
/** Unde ar trage linia un AI generic între „păstrez” și „nu”. */
const MIDPOINT = (SELECT_THRESHOLD + REJECT_THRESHOLD) / 2;

/**
 * lumin/SwipeSort.tsx
 * Sortarea: un pachet de carduri. Dreapta = Păstrez, stânga = Nu azi.
 * Pe fiecare card, ce crede AI-ul (cu motivul) ÎNAINTE să decizi; după
 * decizie, dacă nu ați fost de acord, AI-ul spune că a notat lecția.
 * Swipe-ul doar marchează: la final, un singur buton mută „Nu azi” în coș.
 */
export function SwipeSort() {
  useHoldAnalysis();
  const ids = useLx(s => s.sortIds);
  const title = useLx(s => s.sortTitle);
  const close = useLx(s => s.closeSort);
  const ritual = useLx(s => s.sortRitual);
  const month = useLx(s => s.sortMonth);
  const [whyOpen, setWhyOpen] = useState(false);
  /** „Nu e așa?” deschisă pentru poza asta. */
  const [notSo, setNotSo] = useState<string | null>(null);
  const showTimer = useLx(s => s.sortTimer);
  // Cronometrul ritualului: 60 s, fără presiune — după minut doar spune că a trecut.
  const [elapsed, setElapsed] = useState(0);
  const [took, setTook] = useState<number | null>(null);
  /** De câte ori a ales AI-ul la fel ca omul în sesiunea asta (dovada „copiei tale”). */
  const [guessed, setGuessed] = useState(0);
  const startedAt = useRef(Date.now());
  const photos = usePacedPhotos();
  const setStatus = useStore(s => s.setStatus);
  const restoreDecisions = useStore(s => s.restoreDecisions);
  const tr = useTr();
  const layerRef = useLayerA11y<HTMLDivElement>();
  const why = useWhyContext();

  const [index, setIndex] = useState(0);
  /** Unde e cardul tras acum. Ținut în afara React: o mișcare de deget nu mai redesenează
   *  tot ecranul (raportat: „cam sacadează” la tras; fiecare mișcare refăcea seria, motivul
   *  și pozele, pe toată galeria). Se scrie direct pe card, o dată pe cadru. */
  const off = useRef({ dx: 0, dy: 0 });
  const cardRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  /** Mărimea scenei: hotărăște dacă o poză umple ecranul sau se arată întreagă. */
  const [stage, setStage] = useState<StageSize>({ w: window.innerWidth, h: window.innerHeight });
  /** Alegerea omului pentru poza de acum (atingere = umplut/întreg); alta nouă pornește de la zero. */
  const [want, setWant] = useState<{ id: string; mode: 'fill' | 'whole' } | null>(null);
  /** Crește când se află dimensiunile și fețele unei poze (sortFit le ține minte). */
  const [, setGeoTick] = useState(0);
  const [labels, setLabels] = useState(true);
  const [intentState, setIntentState] = useState<'keep' | 'drop' | 'later' | null>(null);
  const [dragging, setDragging] = useState(false);
  const [flying, setFlying] = useState<'left' | 'right' | 'up' | null>(null);
  /** Comparare: două cadre din aceeași serie, unul lângă altul. */
  const [comparing, setComparing] = useState<[string, string] | null>(null);
  const [pickingSeries, setPickingSeries] = useState<string[] | null>(null);
  /** Poze hotărâte din comparare: pachetul trece peste ele. */
  const doneIds = useRef(new Set<string>());
  /** Reluarea sortării: sesiunea salvată care se potrivește cu lotul deschis (oferta
   *  arătată înainte de pachet), cea acceptată de om și pozele deja trecute — din
   *  vizita asta plus, la continuare, cele din sesiunea salvată. */
  const [offer, setOffer] = useState<SortSession | null>(null);
  const [resumed, setResumed] = useState<SortSession | null>(null);
  /** Câte rămăseseră la reluare: rândul „Începe de la capăt”, doar pe primul card. */
  const [resumeRow, setResumeRow] = useState(0);
  /** ✕ la jumătate, cu decizii luate: foaia de ieșire cu coșul pentru cele văzute (C-4). */
  const [exitSheet, setExitSheet] = useState(false);
  /** O atingere din timpul zborului cardului se ține minte și se aplică la aterizare (C-3). */
  const queuedRef = useRef<'keep' | 'drop' | 'later' | null>(null);
  const actRef = useRef<{ decide: (keep: boolean) => void; later: () => void } | null>(null);
  const passed = useRef(new Set<string>());
  const choiceRef = useRef<'none' | 'resumed' | 'new'>('none');
  const [decisions, setDecisions] = useState(0);
  const [lesson, setLesson] = useState<string | null>(null);
  /** „De ce?” după o corectură: pentru poza tocmai trecută, fără să oprească pachetul. */
  const [ask, setAsk] = useState<{ id: string; kept: boolean; names: string[]; f: ReasonFeatures; age?: number } | null>(null);
  /** Poza rămâne pe ecran cât întrebăm „De ce?” (cerut): plecăm după motiv, „Treci mai departe” sau ~8 s. */
  const [pending, setPending] = useState<boolean | null>(null);
  const pendingRef = useRef<boolean | null>(null);
  pendingRef.current = pending;
  const afterAskRef = useRef<(() => void) | null>(null);
  /** Alt cadru din aceeași rafală, adus în față fără să schimbe rândul pachetului. */
  const [peek, setPeek] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number; id: number; moved: boolean } | null>(null);
  /** Când s-a terminat ultima tragere: click-ul de după ea nu deschide motivul. */
  const draggedAt = useRef(0);
  /** Pozele cu motiv spus în sesiunea asta: „Înapoi” le ia și motivul. */
  const told = useRef(new Set<string>());
  /**
   * Ce a schimbat fiecare pas, cu starea de dinainte (status + cine îl pusese), ca „Înapoi” să
   * desfacă exact pasul acela. Înainte „Înapoi” chema anularea globală: dacă ultima alegere nu
   * schimbase nimic (păstrezi o poză deja păstrată), se anula alegerea de la cardul de dinainte, iar
   * după o comparare rămânea pus câștigătorul (găsit la QA).
   */
  const steps = useRef<{ index: number; counted?: boolean; hit?: boolean; before: { id: string; status: PhotoView['status']; aiDecided?: boolean }[] }[]>([]);
  const remember = (index: number, ids: string[], meta?: { counted?: boolean; hit?: boolean }) => {
    const byIdNow = new Map(useStore.getState().photos.map(p => [p.id, p]));
    steps.current.push({ index, counted: meta?.counted, hit: meta?.hit, before: ids.flatMap(id => { const p = byIdNow.get(id); return p ? [{ id, status: p.status, aiDecided: p.aiDecided }] : []; }) });
  };

  // Ce credea AI-ul la deschidere: decizia ta de acum nu-i schimbă părerea de atunci.
  const [aiView, setAiView] = useState<Map<string, Verdict>>(new Map());
  useEffect(() => {
    if (!ids) return;
    setLabels(countOpen() <= LABEL_OPENS);
    const byId = new Map(useStore.getState().photos.map(p => [p.id, p]));
    setAiView(new Map(ids.map(id => {
      const p = byId.get(id);
      // O poză hotărâtă deja de om (aiDecided === false) nu are un verdict al AI-ului de
      // arătat: statusul ei e verdictul OMULUI. Îl prezentam drept „AI: aș păstra-o”, iar
      // când omul își schimba propria alegere, număram o „corectură” a AI-ului și o lecție
      // învățată din nimic (la redeschiderea unei sortări întrerupte, jumătate de pachet
      // putea fi așa). Cinstit: „nu sunt sigur”, iar înclinația vine din scor, ca la orice
      // poză nesigură.
      const s = p?.aiDecided === false ? undefined : p?.status;
      return [id, s === 'selected' ? (p?.facesPending ? 'unsure' : 'keep') : s === 'rejected' ? 'drop' : 'unsure'] as [string, Verdict];
    })));
    setIndex(0);
    off.current = { dx: 0, dy: 0 }; setIntentState(null);
    doneIds.current = new Set();
    passed.current = new Set();
    choiceRef.current = 'none';
    setOffer(null);
    setResumed(null);
    setResumeRow(0);
    setExitSheet(false);
    queuedRef.current = null;
    steps.current = [];
    setComparing(null);
    setDecisions(0);
    startedAt.current = Date.now(); setElapsed(0); setTook(null);
    setLesson(null);
    setAsk(null);
    setPeek(null);
  }, [ids]);

  const byId = useMemo(() => new Map(photos.map(p => [p.id, p])), [photos]);
  // Fără dubluri: aceeași poză de două ori în pachet ar fi judecată de două ori (și învățată de două ori).
  // O serie se ia cadru cu cadru, de la primul la ultimul (cerut: „ia pe fiecare în parte, începe cu
  // prima”): oriunde apare în pachet un cadru dintr-o serie, intră toate cadrele ei, în ordinea în care
  // au fost făcute. Banda de sub poză arată unde ești și bifa arată cadrul ales de AI.
  const baseQueue = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const id of ids ?? []) {
      const p = byId.get(id);
      if (!p || seen.has(id)) continue;
      const frames = p.groupId && !p.aside ? framesOf(photos, p.groupId) : [];
      for (const f of frames.length > 1 ? frames.map(x => x.id) : [id]) if (!seen.has(f)) { seen.add(f); out.push(f); }
    }
    return out;
  }, [ids, byId]); // eslint-disable-line react-hooks/exhaustive-deps
  // La continuare, pachetul e exact ce n-a fost întrebat: hotărâtele sesiunii salvate
  // nu se mai întreabă, în ordinea lotului.
  const queue = useMemo(() => {
    if (!resumed) return baseQueue;
    const done = new Set(resumed.decided);
    return baseQueue.filter(id => resumed.ids.includes(id) && !done.has(id));
  }, [baseQueue, resumed]);
  const current = index < queue.length ? byId.get(queue[index]) : undefined;
  const next = index + 1 < queue.length ? byId.get(queue[index + 1]) : undefined;
  const shown = (peek && byId.get(peek)) || current;
  // Oferta de reluare: o sesiune salvată care se potrivește cu lotul deschis se arată
  // înainte de pachet, o singură dată pe deschidere și doar dacă omul n-a apucat
  // încă să hotărască ceva în vizita asta.
  const baseKey = baseQueue.join(',');
  useEffect(() => {
    if (!ids || choiceRef.current !== 'none' || decisions > 0 || passed.current.size > 0) return;
    const found = matchSortSession(readSortSession(), baseQueue);
    // Reluarea nu mai costă un ecran (Muse val 19, C-7): pachetul se deschide direct la pozele rămase,
    // iar „Începe de la capăt” e un rând mic deasupra primului card.
    if (found) {
      choiceRef.current = 'resumed';
      passed.current = new Set(found.decided);
      setDecisions(found.decisions);
      setGuessed(found.guessed);
      setResumed(found);
      setResumeRow(sortCount(ids, remainingOf(found), 0).total);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, baseKey]);
  // Starea lotului se scrie pe măsură ce omul hotărăște (nu doar la închidere: o
  // închidere bruscă a aplicației n-ar mai apuca să salveze). Lot terminat —
  // toate pozele trecute — înseamnă stare ștearsă: data viitoare lotul e nou.
  useEffect(() => {
    if (!ids || offer) return;
    const batch = resumed ? resumed.ids : baseQueue;
    if (!batch.length) return;
    if (queue.length > 0 && queue.every(id => passed.current.has(id))) { clearSortSession(); return; }
    if (!passed.current.size) return;
    if (choiceRef.current === 'none') choiceRef.current = 'new';
    writeSortSession({ ids: batch, decided: [...passed.current], decisions, guessed });
  }, [ids, offer, resumed, baseQueue, queue, decisions, guessed, index, peek]);
  useEffect(() => {
    if (!ritual) return;
    if (!current) { setTook(t => t ?? Math.max(1, Math.round((Date.now() - startedAt.current) / 1000))); return; }
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt.current) / 1000)), 250);
    return () => window.clearInterval(timer);
  }, [ritual, !current]);
  // Oferta de după sortare vine la „Gata”, nu peste ecranul de final (Muse val 19, C-2): întâi
  // coșul, pentru care omul a sortat, apoi, dacă e cazul, oferta. Condițiile rămân aceleași.
  const offerAfterSort = () => {
    const st = useStore.getState();
    if (decisions < 7 || !st.premiumLocked) return;
    // Oferta vine după valoare, nu după vechime (Muse val 3, T2-1): o sortare cu AI-ul
    // ghicit des (≥70%) sau lungă (≥15 decizii), și pentru omul nou.
    const percent = readTwin().percent;
    if (!sortEarnedOffer(decisions, percent) || !claimPaywall()) return;
    setPaywallContext(percent === null || (learningNow()?.left ?? 0) > 0
      ? t(st.locale, 'lx.paywall.afterSortPlain', { count: decisions })
      : t(st.locale, 'lx.paywall.afterSort', { percent }));
    useStore.setState({ premiumOpen: true, premiumReason: 'acceptAll' });
  };

  useEffect(() => {
    if (!lesson) return;
    const t = window.setTimeout(() => setLesson(null), 1800);
    return () => window.clearTimeout(t);
  }, [lesson]);
  // „De ce?” așteaptă cât vrei: pleacă doar la un motiv ales sau la „Treci mai departe”
  // (raportat: „stă câteva secunde și trece la poza următoare dacă nu selectez ceva”).
  useEffect(() => {
    const go = () => afterAskRef.current?.();
    window.addEventListener('cp-sort-after-ask', go);
    return () => window.removeEventListener('cp-sort-after-ask', go);
  }, []);

  // Seria, cea mai bună din ea și motivul AI-ului: o dată pe poză, nu la fiecare mișcare.
  const seriesInfo = useMemo(() => {
    if (!shown?.groupId) return { series: [] as typeof photos, seriesBest: null as (typeof photos)[number] | null, compareMate: null as (typeof photos)[number] | null };
    const series = framesOf(photos, shown.groupId);
    const ranked = [...series].sort((a, b) => b.aiScore - a.aiScore);
    const seriesBest = series.length > 1 ? seriesLeader(series) : null;
    const compareMate = seriesBest ? (seriesBest.id !== shown.id ? seriesBest : ranked.find(p => p.id !== shown.id) ?? null) : null;
    return { series, seriesBest, compareMate };
  }, [shown?.id, shown?.groupId, photos]); // eslint-disable-line react-hooks/exhaustive-deps
  // Motivul se strânge iar la un rând la fiecare poză nouă.
  useEffect(() => { setWhyOpen(false); }, [shown?.id]);
  // Atingerea ținută minte în zbor se aplică pe cardul care tocmai a aterizat (C-3).
  useEffect(() => {
    if (flying || !queuedRef.current || !actRef.current) return;
    const q = queuedRef.current;
    queuedRef.current = null;
    if (q === 'later') actRef.current.later(); else actRef.current.decide(q === 'keep');
  }, [flying, index]);
  // Rândul de reluare stă doar pe primul card al lotului reluat.
  useEffect(() => { if (resumeRow && decisions > (resumed?.decisions ?? 0)) setResumeRow(0); }, [decisions]); // eslint-disable-line react-hooks/exhaustive-deps
  // Dimensiunile și fețele pozei de acum și ale următoarelor două, plus varianta clară a celei de
  // peste una: cardul de dedesubt e deja încărcat când ajunge deasupra.
  const afterNext = index + 2 < queue.length ? byId.get(queue[index + 2]) : undefined;
  useEffect(() => {
    let alive = true;
    for (const p of [shown, next, afterNext]) if (p && !peekGeo(p.id)) void loadGeo(p.id, p.edits).then(() => { if (alive) setGeoTick(n => n + 1); });
    const timer = window.setTimeout(() => {
      if (!afterNext) return;
      if (canSharpen()) void sharpUrl(afterNext.id, SCREEN_SIZE); else void getDisplayUrl(afterNext.id).catch(() => null);
    }, 350);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [shown?.id, next?.id, afterNext?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const deckOpen = !!current && !exitSheet;
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => { if (el.clientWidth > 0) setStage(cur => (cur.w === el.clientWidth && cur.h === el.clientHeight ? cur : { w: el.clientWidth, h: el.clientHeight })); };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [deckOpen]);
  // Două cadre cu aceeași notă ieșeau amândouă „cea mai reușită”, iar sub al doilea scria „am una mai bună”.
  const lead = seriesInfo.seriesBest;
  const tiedLoser = !!lead && !!shown && lead.id !== shown.id && shown.aiScore >= lead.aiScore;
  const whyText = useMemo(() => {
    if (!shown) return '';
    const doubt = (aiView.get(shown.id) ?? 'unsure') === 'unsure';
    // Un cadru la fel de bun ca vecinul lui: „nu știu dacă păstrezi poze ca asta” era fals, l-aș păstra pe celălalt.
    if (tiedLoser && !cryingSeen(shown)) return tr(doubt ? 'v40.test.tied' : 'v40.alege.tiedDrop');
    // Alesul seriei: rândul de sub text spune deja că e cel mai reușit. Aici, ce îl deosebește, dacă s-a măsurat.
    const isLead = !!lead && lead.id === shown.id;
    const text = reasonOnly(personalWhy(shown, tiedLoser || isLead ? { ...why, groupBest: undefined } : why, tr), tr, doubt);
    const only = isLead ? edgeText(shown, seriesInfo.series.filter(p => p.id !== shown.id), tr) : '';
    return only ? (doubt ? only : `${only} ${text}`) : text;
  }, [shown, why, tr, aiView, tiedLoser, lead, seriesInfo]);

  const reasonBand = ask ? (
    <div className="v38s-reason" role="group" aria-label={tr('lx.sort.reason.ask')}>
      {ask.id !== shown?.id && (() => {
        const was = photos.find(p => p.id === ask.id);
        return was ? <Thumb id={was.id} lqip={was.lqip} edits={was.edits} className="v38s-reason-thumb" /> : null;
      })()}
      <div className="v38s-reason-row">
        <span>{tr('lx.sort.reason.ask')}</span>
        {reasonsFor(ask.kept).map(r => (
          <button key={r} type="button" className="v38s-chip" onClick={() => giveReason(r)}>{tr(`lx.sort.reason.${r}`)}</button>
        ))}
      </div>
      <button type="button" className="v38s-reason-skip" onClick={() => setAsk(null)} aria-label={tr('lx.sort.reason.skip')}><Icon name="x" size={18} /></button>
    </div>
  ) : null;
  if (!ids) return null;

  const resetCard = () => {
    off.current = { dx: 0, dy: 0 };
    const el = cardRef.current;
    if (el) el.style.transform = 'translate(0px, 0px) rotate(0deg)';
    clearDrag(stageRef.current);
    setIntentState(null);
  };
  /** După „De ce?”: poza pleacă abia acum, în direcția aleasă. */
  const afterAsk = () => {
    const keep = pendingRef.current;
    if (keep === null) return;
    setPending(null);
    setAsk(null);
    clearDrag(stageRef.current); setFlying(keep ? 'right' : 'left');
    window.setTimeout(() => { setFlying(null); resetCard(); setPeek(null); advance(); }, FLY_MS);
  };
  afterAskRef.current = afterAsk;
  const decide = (keep: boolean) => {
    if (pending !== null) { afterAsk(); return; }
    if (flying) { queuedRef.current = keep ? 'keep' : 'drop'; return; }
    if (!shown) return;
    markActivation('first_sort');
    haptic(keep ? 'confirm' : 'reject');
    if (!peek && index + 1 === queue.length) window.setTimeout(() => haptic('success'), 260);
    const ai = aiView.get(shown.id) ?? 'unsure';
    // Contoarele sesiunii (decizii + ghiciri) se notează pe pas, ca „Înapoi” să le refacă
    // exact: fără asta, finalul spunea „am ales ca tine în X din Y” cu Y umflat de anulări,
    // iar ghicirile de pe cadrele aduse din serie (peek) numărau fără decizie pereche —
    // putea ieși X > Y. O privire din serie învață, dar nu e o decizie a pachetului.
    const counted = !(peek && peek !== current?.id);
    const aiKeepEarly = ai === 'unsure' ? shown.aiScore >= MIDPOINT : ai === 'keep';
    remember(index, [shown.id], { counted, hit: counted && aiKeepEarly === keep });
    notePilotCheck(shown, keep);
    passed.current.add(shown.id);
    void setStatus(shown.id, keep ? 'selected' : 'rejected');
    recordPersonDecision(shown.personNames, keep);
    const corrected = (ai === 'keep' && !keep) || (ai === 'drop' && keep);
    if (corrected) setLesson(tr(keep ? 'lx.sort.lessonKeep' : 'lx.sort.lessonDrop'));
    // „De ce?” nu mai oprește pachetul (Muse val 19, C-1): poza pleacă, iar întrebarea rămâne
    // deasupra butoanelor, cu poza corectată în miniatură, încă două carduri. O corectură nouă
    // o pune pe a ei; răspunsul e opțional.
    setAsk(a => corrected ? { id: shown.id, kept: keep, names: shown.personNames, f: featuresOf(shown), age: 0 }
      : a && (a.age ?? 0) < 1 ? { ...a, age: (a.age ?? 0) + 1 } : null);
    // Și la pozele „nesigure” AI-ul are o înclinație (scorul față de mijloc), luată ÎNAINTE de
    // alegerea omului. Fără ea, sesiunile (făcute mai ales din poze nesigure) nu numărau nimic,
    // iar după 90 de alegeri tot scria „Antrenează-l” (raportat).
    const aiKeep = ai === 'unsure' ? shown.aiScore >= MIDPOINT : ai === 'keep';
    const generic = shown.aiScore - (shown.aiPersonalDelta ?? 0);
    recordDailyGuess({ personal: aiKeep, generic: generic >= MIDPOINT }, keep);
    recordTwinDecision(aiKeep, keep, { firm: ai !== 'unsure', people: (shown.faceCount ?? 0) > 0, id: lockedFromAutoDecision(shown) ? undefined : shown.id, score: shown.aiScore });
    if (counted && aiKeep === keep) setGuessed(n => n + 1);
    if (peek && peek !== current?.id) { setPeek(null); return; }
    setDecisions(n => n + 1);
    clearDrag(stageRef.current); setFlying(keep ? 'right' : 'left');
    window.setTimeout(() => { setFlying(null); resetCard(); setPeek(null); advance(); }, FLY_MS);
  };
  /** Motivul ales dintr-o atingere: notat local; „e cu cineva drag” mai numără o dată persoanele. */
  const giveReason = (r: CorrectionReason) => {
    if (!ask) return;
    haptic('tick');
    const had = activeRules();
    recordReason(ask.id, r, ask.f);
    told.current.add(ask.id);
    markAsked([ask.id]);
    const learned = [...activeRules()].find(x => !had.has(x));
    if (r === 'person' && ask.names.length) recordPersonDecision(ask.names, true);
    setAsk(null);
    // Al treilea motiv la fel devine regulă: spus pe loc, ca omul să știe ce s-a schimbat.
    setLesson(tr(learned ? `v41.rule.${learned}.new` : 'lx.sort.reason.thanks'));
    afterAsk();
  };
  const later = () => {
    if (pending !== null) { afterAsk(); return; }
    if (flying) { queuedRef.current = 'later'; return; }
    if (!shown) return;
    haptic('tick');
    remember(index, [shown.id]);
    passed.current.add(shown.id);
    void setStatus(shown.id, 'candidate');
    markPostponed(shown.id);
    if (peek && peek !== current?.id) { setPeek(null); resetCard(); return; }
    setPeek(null);
    clearDrag(stageRef.current); setFlying('up');
    window.setTimeout(() => { setFlying(null); resetCard(); advance(); }, FLY_MS);
  };
  actRef.current = { decide, later };
  /** Comparare: omul alege cadrul mai bun; acela rămâne, celălalt iese. Perechea se notează. */
  // O serie lungă se alege dintr-o privire, nu două câte două (raportat de Alin: „o serie lungă
  // nu poți s-o compari cum ar trebui”): toate cadrele într-o grilă, atingi pe cel bun.
  const pickFromSeries = (winner: string, all: readonly string[]) => {
    haptic('confirm');
    const moment = momentOf('.lx-series-big-img, .v38s-pick-img', '.v38s-pick .v38s-frames button:not(.on) img', byId.get(winner)?.lqip);
    const others = all.filter(id => id !== winner);
    remember(index, [winner, ...others], { counted: true });
    passed.current.add(winner);
    void setStatus(winner, 'selected');
    for (const id of others) { passed.current.add(id); void setStatus(id, 'rejected'); recordPair(winner, id); doneIds.current.add(id); }
    doneIds.current.add(winner);
    setDecisions(n => n + 1);
    setPickingSeries(null);
    setPeek(null);
    if (current && doneIds.current.has(current.id)) advance();
    moment();
  };
  const pickInCompare = (winner: string, loser: string) => {
    haptic('confirm');
    const moment = momentOf(`.lx-compare-pane[data-id="${CSS.escape(winner)}"] img`, `.lx-compare-pane[data-id="${CSS.escape(loser)}"] img`, byId.get(winner)?.lqip);
    remember(index, [winner, loser], { counted: true });
    passed.current.add(winner); passed.current.add(loser);
    void setStatus(winner, 'selected');
    void setStatus(loser, 'rejected');
    recordPair(winner, loser);
    doneIds.current.add(winner); doneIds.current.add(loser);
    setDecisions(n => n + 1);
    setComparing(null);
    setPeek(null);
    if (current && doneIds.current.has(current.id)) advance();
    moment();
  };
  function advance() {
    setIndex(i => {
      let j = i + 1;
      while (j < queue.length && doneIds.current.has(queue[j])) j++;
      if (j < queue.length) return j;
      // Un cadru atins mai în față sărea peste celelalte, iar finalul spunea „Gata” cu poze nehotărâte în urmă.
      const left = queue.findIndex(id => !doneIds.current.has(id) && !passed.current.has(id));
      return left >= 0 ? left : j;
    });
  }
  const showFrame = (id: string) => {
    // Cât întrebarea „De ce?” e deschisă, pachetul nu se mișcă: cadrul adus ar fi zburat
    // la „Treci mai departe” în locul pozei corectate, iar cea curentă trecea nehotărâtă.
    if (pendingRef.current !== null) return;
    const at = queue.indexOf(id);
    if (at >= 0) { setPeek(null); setIndex(at); resetCard(); return; }
    setPeek(id);
  };
  const back = () => {
    if (flying) return;
    queuedRef.current = null;
    const step = steps.current.pop();
    if (!step) { if (index > 0) setIndex(i => i - 1); return; }
    // Pasul anulat își ia înapoi și numărătoarea, și întrebarea „De ce?” rămasă de la el:
    // altfel motivul ales după anulare se nota pe o hotărâre care nu mai exista.
    if (step.counted) setDecisions(n => Math.max(0, n - 1));
    if (step.hit) setGuessed(n => Math.max(0, n - 1));
    setAsk(null);
    setPending(null);
    for (const b of step.before) { if (told.current.delete(b.id)) forgetReason(b.id); forgetPilotVerdict(b.id); doneIds.current.delete(b.id); passed.current.delete(b.id); unmarkPostponed(b.id); }
    void restoreDecisions(step.before);
    setPeek(null);
    resetCard();
    setIndex(step.index);
  };

  // Tragerea pornește de oriunde de pe ecran, și de pe text: verdictul stă peste poză. Degetul e
  // „prins” abia când chiar trage; prins la atingere, apăsarea pe motiv nu mai ajungea la motiv.
  const onDown = (e: PointerEvent<HTMLElement>) => {
    if (flying || drag.current) return;
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
  };
  const onMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const prev = off.current;
    const next = { dx: e.clientX - d.x, dy: Math.min(0, e.clientY - d.y) };
    if (!d.moved) {
      if (Math.hypot(next.dx, next.dy) < TAP_PX) return;
      d.moved = true;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fără captură */ }
      setDragging(true);
    }
    // O bătaie fină când cardul trece pragul de decizie (în ambele sensuri).
    if ((Math.abs(next.dx) > COMMIT_PX) !== (Math.abs(prev.dx) > COMMIT_PX)) haptic('tick');
    if ((-next.dy > COMMIT_PX) !== (-prev.dy > COMMIT_PX)) haptic('tick');
    off.current = next;
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const { dx, dy } = off.current;
      const el = cardRef.current;
      if (el) el.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 26}deg)`;
      paintDrag(stageRef.current, dx, dy, COMMIT_PX);
      const want = -dy > 30 && -dy > Math.abs(dx) ? 'later' : dx > 30 ? 'keep' : dx < -30 ? 'drop' : null;
      setIntentState(cur => (cur === want ? cur : want));
    });
  };
  /** Întoarce true dacă a fost tragere (deci atingerea de după nu mai înseamnă nimic). */
  const endDrag = (cancelled = false): boolean => {
    const d = drag.current;
    if (!d) return true;
    drag.current = null;
    if (!d.moved) return false;
    draggedAt.current = Date.now();
    setDragging(false);
    if (frame.current) { cancelAnimationFrame(frame.current); frame.current = 0; }
    const { dx, dy } = off.current;
    // Gestul întrerupt de telefon (o notificare trasă, alt deget) nu hotărăște nimic.
    if (cancelled) resetCard();
    // În sus = „Mai târziu” (nu știu încă), doar când mișcarea e mai mult verticală.
    else if (-dy > COMMIT_PX && -dy > Math.abs(dx)) later();
    else if (dx > COMMIT_PX) decide(true);
    else if (dx < -COMMIT_PX) decide(false);
    else resetCard();
    return true;
  };
  const fit = shown ? fitPhoto(peekGeo(shown.id), stage.w, stage.h, want?.id === shown.id ? want.mode : null) : null;
  const toggleFit = () => {
    if (!shown || !fit?.canToggle || flying) return;
    haptic('tick');
    setWant({ id: shown.id, mode: fit.mode === 'fill' ? 'whole' : 'fill' });
  };
  const dragProps = { onPointerMove: onMove, onPointerDown: onDown, onPointerCancel: () => { endDrag(true); } };

  /** Continuarea: pachetul devine exact pozele rămase, contoarele sesiunii se
   *  restaurează, iar istoricul de „Înapoi” pornește gol — hotărârile vechi trăiesc
   *  în store, nu se mai pot desface de aici. */
  const chooseResume = () => {
    if (!offer) return;
    choiceRef.current = 'resumed';
    passed.current = new Set(offer.decided);
    setDecisions(offer.decisions);
    setGuessed(offer.guessed);
    setResumed(offer);
    setOffer(null);
    startedAt.current = Date.now(); setElapsed(0);
  };
  /** „Începe de la capăt” din rândul de reluare: lotul întreg, starea salvată ștearsă. */
  const restartBatch = () => {
    choiceRef.current = 'new';
    clearSortSession();
    passed.current = new Set();
    steps.current = [];
    setResumed(null);
    setResumeRow(0);
    setDecisions(0);
    setGuessed(0);
    setIndex(0);
    resetCard();
  };
  /** Lot nou: starea salvată se șterge pe loc, pachetul pornește întreg. */
  const chooseNew = () => {
    choiceRef.current = 'new';
    clearSortSession();
    passed.current = new Set();
    setOffer(null);
  };

  const ai = shown ? aiView.get(shown.id) ?? 'unsure' : 'unsure';
  const { series, seriesBest, compareMate } = seriesInfo;
  const intent = flying === 'up' ? 'later' : flying === 'right' ? 'keep' : flying === 'left' ? 'drop' : intentState;
  // Doar zborul trece prin React; tragerea scrie direct pe card (mai sus). Distanțele, în lățimi de ecran.
  const flyTransform = flying === 'right' ? 'translate(125vw, 0px) rotate(14deg)' : flying === 'left' ? 'translate(-125vw, 0px) rotate(-14deg)' : flying === 'up' ? 'translate(0px, -110vh) rotate(0deg)' : 'translate(0px, 0px) rotate(0deg)';

  // Ieșirea la jumătate nu mai pierde pasul de coș (Muse val 19, C-4): ce ai hotărât, coșul pentru
  // cele văzute, câte au rămas — și „Continuă” înapoi în pachet. Fără decizii, ✕ închide direct.
  const tryClose = () => { if (decisions > 0 && current && passed.current.size > 0) setExitSheet(true); else close(); };
  if (exitSheet) {
    const seen = queue.filter(id => passed.current.has(id));
    const left = queue.filter(id => ids.includes(id) && !passed.current.has(id)).length;
    return (
      <div ref={layerRef} className="lx-sort v38s done" role="dialog" aria-modal="true" aria-label={title ?? tr('lx.sort.title')}>
        <header className="v38s-head">
          <button className="v38s-glass" data-back onClick={() => setExitSheet(false)} aria-label={tr('lx.sort.exit.continue')}><Icon name="x" size={22} /></button>
          <div className="v38s-where"><b>{tr('lx.sort.exit.title')}</b></div>
          <span />
        </header>
        <RitualDone ids={seen} decided={seen.length} partial={left > 0}
          top={<KeptCollage ids={seen} />}
          note={left > 0 ? tr(plural(left, 'lx.sort.exit.left.one', 'lx.sort.exit.left'), { count: left }) : undefined}
          onContinue={left > 0 ? () => setExitSheet(false) : undefined}
          onFinish={() => { close(); offerAfterSort(); }} />
      </div>
    );
  }

  // Înainte de pachet: ai lăsat lotul ăsta neterminat — continui sau o iei de la capăt?
  if (offer) {
    const left = remainingOf(offer).length;
    return (
      <div ref={layerRef} className="lx-sort v38s done" role="dialog" aria-modal="true" aria-label={title ?? tr('lx.sort.title')}>
        <header className="v38s-head">
          <button className="v38s-glass" onClick={close} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
          <div className="v38s-where"><b>{title ?? tr('lx.sort.title')}</b></div>
          <span />
        </header>
        <div className="lx-sort-done">
          <p className="lx-sort-guessed">{tr('lx.sort.resumeBody', { count: left })}</p>
          <button className="lx-btn primary wide" onClick={chooseResume}>{tr(plural(left, 'lx.sort.resume.one', 'lx.sort.resume'), { count: left })}</button>
          <button className="lx-btn ghost wide" onClick={chooseNew}>{tr('lx.sort.resumeNew')}</button>
        </div>
      </div>
    );
  }

  const undoButton = (
    // „Înapoi” scris la primele utilizări, nu doar săgeata: omul vede că o greșeală se repară dintr-o atingere.
    <button className="v38s-glass undo" onClick={back} disabled={index === 0 && steps.current.length === 0} aria-label={tr('lx.undo')}>
      <UndoIcon />{labels && <small>{tr('lx.sort.back')}</small>}
    </button>
  );
  // Pe segmente se numără tot lotul: ce e în urmă plin, poza de acum la fel (ca în schița aprobată).
  const count = sortCount(ids, queue, index);
  const progress = count.total <= MAX_SEGMENTS
    ? <div className="v38s-seg" aria-hidden="true">{Array.from({ length: count.total }, (_, k) => <i key={k} className={k < count.at ? 'on' : ''} />)}</div>
    : <div className="v38s-seg bar" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, (index + 1) / queue.length)})` }} /></div>;

  if (!current || !shown) {
    const finish = () => { close(); offerAfterSort(); };
    // „Te-am ghicit?” și minutul de poze vechi trec prin poze din alte zile: „Ziua e pusă în ordine” și „Trimite ziua” ar minți.
    // „Am ales ca tine în 9 din 11”, după 11 carduri cu „Nu sunt sigur”, se lăuda cu alegeri pe care nu le-am făcut:
    // se numără doar pozele unde am spus „Aș păstra-o” sau „N-aș păstra-o”.
    const firm = queue.flatMap(id => { const v = aiView.get(id), p = byId.get(id); return p && p.aiDecided === false && (v === 'keep' || v === 'drop') ? [(v === 'keep') === (p.status === 'selected')] : []; });
    const today = startOfDay(Date.now());
    const ofToday = queue.some(id => { const p = byId.get(id); return !!p && startOfDay(photoTime(p)) === today; });
    return (
      <div ref={layerRef} className={`lx-sort v38s done${labels ? ' labels' : ''}`} role="dialog" aria-modal="true" aria-label={title ?? tr('lx.sort.title')}>
        <header className="v38s-head">
          <button className="v38s-glass" onClick={finish} aria-label={tr('lx.close')}><Icon name="x" size={22} /></button>
          <div className="v38s-where"><b>{title ?? tr('lx.sort.title')}</b></div>
          {undoButton}
        </header>
        <RitualDone ids={queue} decided={decisions} whole={ritual && ofToday} month={month}
          top={<>{reasonBand}<KeptCollage ids={queue} /></>}
          match={firm.length >= 5 ? tr('lx.sort.guessed', { hits: firm.filter(Boolean).length, count: firm.length }) : null}
          extra={ritual && decisions > 0 ? <DayRecap ids={queue} seconds={took} ofToday={ofToday} /> : undefined}
          onFinish={finish} />
      </div>
    );
  }

  const under = next && next.id !== shown.id ? next : undefined;
  return (
    <div ref={layerRef} className={`lx-sort v38s${labels ? ' labels' : ''}`} role="dialog" aria-modal="true" aria-label={title ?? tr('lx.sort.title')}>
      {/* Cardurile au cheia pozei: cel de dedesubt devine cel de sus fără să se încarce din nou. */}
      <div ref={stageRef} className={`v38s-stage${flying ? ' flying' : ''}${dragging ? ' dragging' : ''}`}>
        {(under ? [under, shown] : [shown]).map(p => {
          const top = p.id === shown.id;
          return (
            <SortCard key={p.id} ref={top ? cardRef : undefined} photo={p} top={top} flying={top && !!flying} dragging={top && dragging}
              fit={top && fit ? fit : fitPhoto(peekGeo(p.id), stage.w, stage.h)} known={peekGeo(p.id) !== undefined} toggled={want?.id === p.id}
              onGeo={() => setGeoTick(n => n + 1)} transform={top ? flyTransform : undefined} intent={top ? intent : null}
              {...(top ? { ...dragProps, onPointerUp: () => { if (!endDrag()) toggleFit(); } } : {})}>
              {top && <>
                <span aria-hidden="true" className={`v38s-stamp keep${intent === 'keep' ? ' on' : ''}`}>{tr('lx.keep')}</span>
                <span aria-hidden="true" className={`v38s-stamp drop${intent === 'drop' ? ' on' : ''}`}>{tr('lx.notToday')}</span>
                <span aria-hidden="true" className={`v38s-stamp later${intent === 'later' ? ' on' : ''}`}>{tr('lx.sort.later')}</span>
              </>}
            </SortCard>
          );
        })}
      </div>

      <div className="v38s-top">
        {progress}
        <header className="v38s-head">
          {/* ✕, nu ‹: ieșirea din toată sortarea, la vedere (raportat: „nu ai un buton de închidere”). */}
          <button className="v38s-glass" onClick={tryClose} aria-label={tr('lx.close')}><Icon name="x" size={22} /></button>
          <div className="v38s-where">
            <b>{tr('v38.sort.count', { index: count.at, total: count.total })}</b>
            {ritual && showTimer && (
              <span className={`lx-ritual-ring${elapsed >= 60 ? ' over' : ''}`} style={{ ['--p' as string]: Math.min(1, elapsed / 60) }} role="timer" aria-label={`${Math.max(0, 60 - elapsed)} s`}>
                <b>{Math.max(0, 60 - elapsed)}</b>
              </span>
            )}
          </div>
          {undoButton}
        </header>
        {resumeRow > 0 && index === 0 && (
          <div className="v38s-resume">
            <span>{tr(plural(resumeRow, 'lx.sort.resumeRow.one', 'lx.sort.resumeRow'), { count: resumeRow })}</span>
            <button type="button" className="v38s-chip" onClick={restartBatch}>{tr('lx.sort.resumeNew')}</button>
          </div>
        )}
        {/* Lecția stă sus, sub butoane: jos muta textul și butoanele chiar când degetul venea spre ele. */}
        {lesson && <div className="v38s-lesson" role="status">{lesson}</div>}
        {ritual && showTimer && !lesson && elapsed >= 60 && elapsed < 66 && <div className="v38s-lesson" role="status">{tr('lx.ritual60.over')}</div>}
      </div>
      {/* Pentru TalkBack: după fiecare decizie se aude unde ești și ce crede AI-ul (Muse val 11, K4-2). */}
      <p className="sr-only" aria-live="polite">{tr('lx.sort.a11yNow', { index: count.at, total: count.total, verdict: tr(`lx.ai.${ai}`) })}</p>

      <div className="v38s-panel">
        {series.length > 1 && (
          <div className="v38s-series">
            {compareMate && (
              <button type="button" className="v38s-chip pick" onClick={() => {
                if (pending !== null) return;
                if (series.length > 2) setPickingSeries(series.map(p => p.id));
                else setComparing([shown.id, compareMate.id]);
              }}>
                <Icon name="duel" size={16} /> {series.length > 2 ? tr('lx.sort.pickSeries', { count: series.length }) : tr('lx.sort.compare')}
              </button>
            )}
            <div className="v38s-frames">
              {series.map((p, fi) => (
                <button key={p.id} type="button" className={p.id === shown.id ? 'on' : ''} onClick={() => showFrame(p.id)} aria-pressed={p.id === shown.id}
                  aria-label={`${tr('lx.sort.frameN', { index: fi + 1, count: series.length })}${seriesBest?.id === p.id ? `, ${tr('lx.duel.aiPick')}` : ''}`}>
                  <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
                  {seriesBest?.id === p.id && <span className="v38s-star" aria-hidden="true">★</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        {notSo === shown.id && (
          <NotSoSheet photo={shown} sentence={personalWhy(shown, tiedLoser ? { ...why, groupBest: undefined } : why, tr)} onClose={() => setNotSo(null)}
            onVerdict={keep => { if (shown.id === current.id) decide(keep); else void setStatus(shown.id, keep ? 'selected' : 'rejected'); }}
            onFixed={id => setAiView(m => new Map(m).set(id, leanOf(useStore.getState().photos.find(p => p.id === id))))} />
        )}
        {/* Verdictul și motivul nu se mișcă odată cu poza trasă; de pe ele se poate trage la fel. */}
        <div className="v38s-ai" {...dragProps} onPointerUp={() => { endDrag(); }}>
          <div className="v38s-verdict-row">
            <span className={`lx-verdict ${ai}`}>
              <i className="lx-dot" />{tr(`v38.sort.ai.${ai}`)}
              {/* Scorul brut doar în build-urile de test, și numit (raportat: „nu înțelegi ce e numărul”). */}
              {devUnlimitedAvailable && <small className="lx-dev-score">{tr('lx.sort.devScore', { score: Math.round(shown.aiScore) })}</small>}
            </span>
            {pending === null && !flying && (
              <button type="button" className="v38s-notso" onClick={() => { if (Date.now() - draggedAt.current > 350) setNotSo(shown.id); }}>{tr('v40.alege.not.open')}</button>
            )}
            {/* Aceeași comutare ca atingerea pozei, dar la vedere și pentru TalkBack. */}
            {fit?.canToggle && (
              <button type="button" className="v38s-fit" onClick={toggleFit} aria-label={tr(fit.mode === 'fill' ? 'v38.sort.whole' : 'v38.sort.fill')}>
                {labels && <small>{tr(fit.mode === 'fill' ? 'v38.sort.whole' : 'v38.sort.fill')}</small>}
                <FitIcon out={fit.mode === 'fill'} />
              </button>
            )}
          </div>
          {/* După o corectură, nu un motiv inventat din semnalele pozei (raportat: „orizontul e strâmb”
              la o poză dreaptă, păstrată de AI): spus cinstit ce s-a întâmplat, iar motivul îl dă omul. */}
          {(() => {
            const text = pending !== null && ask?.id === shown.id ? tr(pending ? 'lx.sort.correctedKeep' : 'lx.sort.correctedDrop') : whyText;
            const flip = () => { if (Date.now() - draggedAt.current > 350) setWhyOpen(o => !o); };
            // Două rânduri; atins, se deschide tot.
            return (
              <p className={`v38s-why${whyOpen ? ' open' : ''}${text.length > 56 ? ' long' : ''}`} role="button" tabIndex={0} aria-expanded={whyOpen}
                onClick={flip} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } }}>{text}</p>
            );
          })()}
          {whyOpen && <CloudLine id={shown.id} />}
          {/* Sub „N-aș păstra-o”, „păstreaz-o pe asta” spunea pe dos. */}
          {seriesBest && !(ai === 'drop' && seriesBest.id === shown.id) && (
            <span className={`v38s-note${whyOpen ? ' open' : ''}`}>
              {seriesBest.id === shown.id
                ? tr('lx.sort.seriesBest', { count: series.length })
                : cryingSeen(shown) || tiedLoser ? tr('v40.alege.sameMoment', { count: series.length }) : tr('lx.sort.seriesOther', { count: series.length })}
            </span>
          )}
        </div>
        {reasonBand}

        <div className="v38s-actions">
          <button className={`lx-round drop${intent === 'drop' ? ' lit' : ''}`} onClick={() => decide(false)} aria-label={tr('lx.notToday')}>
            <span><Icon name="x" size={30} /></span><small>{tr('lx.notToday')}</small>
          </button>
          <button className={`lx-round later${intent === 'later' ? ' lit' : ''}`} onClick={later} aria-label={tr('lx.sort.later')}>
            <span><Icon name="clock" size={24} /></span><small>{tr('lx.sort.later')}</small>
          </button>
          <button className={`lx-round keep${intent === 'keep' ? ' lit' : ''}`} onClick={() => decide(true)} aria-label={tr('lx.keep')}>
            <span><Icon name="heart" size={34} /></span><small>{tr('lx.keep')}</small>
          </button>
        </div>
      </div>

      {pickingSeries && <SeriesPicker ids={pickingSeries} aiPick={seriesBest?.id ?? null} onPick={id => pickFromSeries(id, pickingSeries)} onClose={() => setPickingSeries(null)} />}
      {comparing && <CompareView a={comparing[0]} b={comparing[1]} aiPick={seriesBest?.id ?? null} onPick={pickInCompare} onClose={() => setComparing(null)} />}
    </div>
  );
}

/** Cadrele de pe ecran, gata de strâns sub cel ales (seriesMoment.ts). */
function momentOf(winner: string, others: string, lqip?: string): () => void {
  return seriesMoment(document.querySelector<HTMLImageElement>(winner), Array.from(document.querySelectorAll<HTMLImageElement>(others)), lqip);
}

/** Săgeata „Înapoi” și colțurile „toată poza”, în conturul celorlalte pictograme. */
function UndoIcon() {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5L4 10l5 5M4.5 10H14a5.5 5.5 0 010 11h-3" /></svg>;
}
function FitIcon({ out }: { out: boolean }) {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={out ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} /></svg>;
}

/**
 * Două cadre din aceeași serie, unul lângă altul pe tot ecranul; atingi pe cel bun.
 * Prin portal direct în body: ecranul de sortare are strămoși cu transformări (teancul
 * de cărți), iar un strămoș transformat rupe `position: fixed` — suprapunerea ieșea
 * o foaie parțială, cu panourile strivite (raportat de Alin, 2026-12-11).
 */
/**
 * Zoomul comun al celor două poze din „Care e mai bună?”: scara și deplasarea (în fracțiuni din
 * panou) sunt aceleași pentru amândouă, deci același detaliu (ochii, zâmbetul) stă în același loc.
 */
function useSyncZoom() {
  const [z, setZ] = useState({ s: 1, x: 0, y: 0 });
  const zr = useRef(z); zr.current = z;
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ d: number; s: number; px: number; py: number; x: number; y: number; w: number; h: number } | null>(null);
  const moved = useRef(false);
  const lastTap = useRef(0);
  // Muse val 17, C-1/C-2: o tragere la 1× și atingerea dublă de ieșire din zoom alegeau poza.
  const downAt = useRef<{ x: number; y: number } | null>(null);
  const quietUntil = useRef(0);
  const clamp = (v: number, s: number) => { const m = (s - 1) / 2; return Math.max(-m, Math.min(m, v)); };
  const dist = () => { const [p, q] = [...pts.current.values()]; return p && q ? Math.hypot(p.x - q.x, p.y - q.y) : 0; };
  const snap = (el: HTMLElement, x: number, y: number) => {
    const r = el.getBoundingClientRect();
    start.current = { d: dist(), s: zr.current.s, px: x, py: y, x: zr.current.x, y: zr.current.y, w: r.width || 1, h: r.height || 1 };
  };
  const handlers = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.current.size === 1) { moved.current = false; downAt.current = { x: e.clientX, y: e.clientY }; }
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fără captură */ }
      snap(e.currentTarget, e.clientX, e.clientY);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (!pts.current.has(e.pointerId) || !start.current) return;
      pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const st = start.current;
      if (pts.current.size >= 2 && st.d > 0) {
        const s = Math.max(1, Math.min(5, st.s * dist() / st.d));
        moved.current = true;
        setZ(prev => ({ s, x: clamp(prev.x, s), y: clamp(prev.y, s) }));
      } else if (pts.current.size === 1 && zr.current.s > 1) {
        const dx = (e.clientX - st.px) / st.w, dy = (e.clientY - st.py) / st.h;
        if (Math.abs(dx) + Math.abs(dy) > 0.01) moved.current = true;
        setZ(prev => ({ s: prev.s, x: clamp(st.x + dx, prev.s), y: clamp(st.y + dy, prev.s) }));
      }
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      pts.current.delete(e.pointerId);
      // Degetul mișcat peste ~10 px nu e o atingere: click-ul de după nu alege.
      if (downAt.current && Math.hypot(e.clientX - downAt.current.x, e.clientY - downAt.current.y) > 10) moved.current = true;
      if (pts.current.size) { snap(e.currentTarget, [...pts.current.values()][0].x, [...pts.current.values()][0].y); return; }
      start.current = null;
      if (moved.current || zr.current.s <= 1) return;
      const now = Date.now();
      // Ieșirea din zoom prin atingere dublă nu alege: click-ul care urmează se ignoră.
      if (now - lastTap.current < 320) { setZ({ s: 1, x: 0, y: 0 }); lastTap.current = 0; quietUntil.current = now + 400; } else lastTap.current = now;
    },
    onPointerCancel: (e: React.PointerEvent<HTMLElement>) => { pts.current.delete(e.pointerId); if (!pts.current.size) start.current = null; }
  };
  return {
    z, handlers,
    /** Atingerea pozei alege doar la mărimea normală și fără tragere. */
    canPick: () => zr.current.s <= 1 && !moved.current && Date.now() >= quietUntil.current,
    toggle: () => setZ(prev => (prev.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 }))
  };
}

function CompareView({ a, b, aiPick, onPick, onClose }: { a: string; b: string; aiPick: string | null; onPick: (winner: string, loser: string) => void; onClose: () => void }) {
  const tr = useTr();
  const layerRef = useLayerA11y<HTMLDivElement>();
  const photos = usePacedPhotos();
  const pa = photos.find(p => p.id === a), pb = photos.find(p => p.id === b);
  const zoom = useSyncZoom();
  // Dimensiunile din înregistrări (lista de pe ecran nu le are).
  const [wide, setWide] = useState(false);
  useEffect(() => {
    let alive = true;
    void Promise.all([db.photos.get(a), db.photos.get(b)]).then(([ra, rb]) => {
      if (!alive || !ra || !rb || !(ra.height + rb.height > 0)) return;
      // Așezarea în care pozele, întregi, ies mai mari pe ecranul ăsta: două portrete alăturate
      // rămâneau de lățimea unei jumătăți de telefon, cu negru deasupra și dedesubt.
      const aspect = (ra.width + rb.width) / (ra.height + rb.height), w = window.innerWidth - 42, h = window.innerHeight - 210;
      setWide(Math.min(w, (h / 2) * aspect) > Math.min(w / 2, h * aspect));
    }).catch(() => {});
    return () => { alive = false; };
  }, [a, b]);
  if (!pa || !pb) return null;
  return createPortal(
    <div ref={layerRef} className="lx lx-compare v38s-over rc" role="dialog" aria-modal="true" aria-label={tr('lx.sort.compareTitle')}>
      <header className="v38s-head">
        <button className="v38s-glass" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={22} /></button>
        <b className="v38s-title">{tr('lx.sort.compareTitle')}</b>
        <button className="v38s-glass" aria-pressed={zoom.z.s > 1} aria-label={tr('lx.sort.compareZoom')}
          onClick={() => zoom.toggle()}><Icon name="zoom" size={20} /></button>
      </header>
      {/* Pozele întregi, nu tăiate în fâșii (raportat de Alin cu filmare: două fâșii înguste,
          nu se vedea nici fața, nici ce se compară). Una sub alta sau alăturate: cum ies mai mari. */}
      {/* Zoom sincron (Muse val 16, B2): ciupitul pe oricare poză le mărește pe amândouă în același
          loc, tragerea le mută pe amândouă, atingerea dublă revine. La mărimea normală atingerea
          pozei o alege; mărită, alege doar butonul „✓” (ca tragerea să nu aleagă din greșeală). */}
      <div className={wide ? 'lx-compare-panes stack' : 'lx-compare-panes'}>
        {[[pa, pb], [pb, pa]].map(([w, l]) => (
          <div key={w.id} data-id={w.id} className={`lx-compare-pane${zoom.z.s > 1 ? ' zoomed' : ''}`} role="button" tabIndex={0}
            aria-label={`${tr('lx.sort.compareThis')}${w.id === aiPick ? ` · ${tr('lx.duel.aiPick')}` : ''}`}
            {...zoom.handlers}
            onClick={() => { if (zoom.canPick()) onPick(w.id, l.id); }}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(w.id, l.id); } }}>
            <div className="lx-compare-zoom" style={{ transform: `translate(${zoom.z.x * 100}%, ${zoom.z.y * 100}%) scale(${zoom.z.s})` }}>
              <Thumb id={w.id} lqip={w.lqip} edits={w.edits} full className="lx-compare-img" />
            </div>
            {w.id === aiPick && <span className="lx-compare-ai">★ {tr('lx.duel.aiPick')}</span>}
            <button type="button" className="lx-compare-pick" onPointerDown={e => e.stopPropagation()}
              onClick={e => { e.stopPropagation(); onPick(w.id, l.id); }}>✓ {tr('lx.sort.compareThis')}</button>
          </div>
        ))}
      </div>
      <p className="lx-hint">{tr('lx.sort.compareHint')}</p>
    </div>,
    document.body,
  );
}

/**
 * Toată seria într-o grilă: atingi cadrul bun, apoi „Păstrez asta”; restul trec la
 * „Nu păstrez” (nu se șterge nimic).
 */
export function SeriesPicker({ ids, aiPick, onPick, onClose, share = false }: { ids: readonly string[]; aiPick: string | null; onPick: (id: string) => void; onClose: () => void;
  /** Poze primite din altă aplicație: alegi pe care o trimiți, nu se scoate nimic. */ share?: boolean }) {
  const tr = useTr();
  const titleText = tr(share ? 'v38.which.title' : 'lx.sort.pickTitle');
  const goText = tr(share ? 'v38.which.go' : 'lx.sort.pickGo');
  const layerRef = useLayerA11y<HTMLDivElement>();
  const photos = usePacedPhotos();
  const byId = new Map(photos.map(p => [p.id, p]));
  const list = ids.map(id => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p);
  const [chosen, setChosen] = useState<string | null>(aiPick);
  // Mare: o poză din serie pe tot ecranul, trecute cu degetul (cerut de Alin: „ca să poți compara
  // bine, ar trebui să le poți deschide mari”).
  const [big, setBig] = useState<number | null>(null);
  const startX = useRef<number | null>(null);
  const step = (d: number) => setBig(b => (b === null ? b : (b + d + list.length) % list.length));
  // Lista se poate micșora în spate: indexul rămas fără poză nu are voie să redeschidă singur vizualizarea.
  useEffect(() => { if (big !== null && !list[big]) setBig(null); }, [big, list]);
  if (big !== null && list[big]) {
    const p = list[big];
    return createPortal(
      <div ref={layerRef} className="lx lx-compare lx-series-big v38s-over rc" role="dialog" aria-modal="true" aria-label={titleText}
        onPointerDown={e => { startX.current = e.clientX; }}
        onPointerUp={e => { if (startX.current !== null) { const dx = e.clientX - startX.current; if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); } startX.current = null; }}>
        <header className="v38s-head">
          <button className="v38s-glass" onClick={() => setBig(null)} aria-label={tr('lx.close')}><Icon name="x" size={22} /></button>
          <div className="v38s-where"><b>{tr('v38.sort.count', { index: big + 1, total: list.length })}</b></div>
          <span />
        </header>
        <div className="lx-series-big-stage">
          <Thumb key={p.id} id={p.id} lqip={p.lqip} edits={p.edits} full className="lx-series-big-img" />
          {p.id === aiPick && <span className="lx-compare-ai">★ {tr('lx.duel.aiPick')}</span>}
          {list.length > 1 && <button className="lx-series-nav prev" onClick={() => step(-1)} aria-label={tr('lx.sort.framePrev')}>‹</button>}
          {list.length > 1 && <button className="lx-series-nav next" onClick={() => step(1)} aria-label={tr('lx.sort.frameNext')}>›</button>}
        </div>
        <div className="lx-decide-actions">
          <button className="lx-btn ghost" onClick={() => setBig(null)}>{tr('lx.sort.pickAll')}</button>
          <button className="lx-btn primary" onClick={() => onPick(p.id)}>{goText}</button>
        </div>
      </div>,
      document.body,
    );
  }
  // Cadrul ales mare sus, toată seria pe o bandă jos (raportat cu video: în grila pe două coloane
  // pozele erau mici, iar cele pe lat stăteau în cadre negre). Glisarea pe poza mare trece la vecin.
  const at = Math.max(0, list.findIndex(p => p.id === chosen));
  const cur = list[at];
  const move = (d: number) => { const n = list[(at + d + list.length) % list.length]; if (n) setChosen(n.id); };
  return createPortal(
    <div ref={layerRef} className="lx lx-compare v38s-over v38s-pick rc" role="dialog" aria-modal="true" aria-label={titleText}>
      {cur?.lqip && <span className="v38s-bg" aria-hidden="true" style={{ backgroundImage: `url("${cur.lqip}")` }} />}
      <header className="v38s-head">
        <button className="v38s-glass" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={22} /></button>
        <div className="v38s-where"><b>{list.length ? tr('v38.sort.count', { index: at + 1, total: list.length }) : ''}</b></div>
        {cur ? <button type="button" className="v38s-glass" aria-label={tr('lx.sort.pickBig')} onClick={() => setBig(at)}><Icon name="zoom" size={22} /></button> : <span />}
      </header>
      {cur && (
        <div className="v38s-pick-stage"
          onPointerDown={e => { startX.current = e.clientX; }}
          onPointerUp={e => { if (startX.current !== null) { const dx = e.clientX - startX.current; if (Math.abs(dx) > 50) move(dx < 0 ? 1 : -1); } startX.current = null; }}>
          <Thumb key={cur.id} id={cur.id} lqip={cur.lqip} edits={cur.edits} full className="v38s-pick-img" />
          {cur.id === aiPick && <span className="v38s-aipick">★ {tr('lx.duel.aiPick')}</span>}
        </div>
      )}
      <div className="v38s-pick-foot">
        <h2>{titleText}</h2>
        <p>{tr(share ? 'v38.which.hint' : 'lx.sort.pickHint')}</p>
        <div className="v38s-frames big" role="group" aria-label={titleText}>
          {list.map((p, k) => (
            <button key={p.id} type="button" className={p.id === chosen ? 'on' : ''} onClick={() => setChosen(p.id)}
              aria-pressed={p.id === chosen} aria-label={`${tr('lx.sort.frameN', { index: k + 1, count: list.length })}${p.id === aiPick ? `, ${tr('lx.duel.aiPick')}` : ''}`}>
              <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
              {p.id === aiPick && <span className="v38s-star" aria-hidden="true">★</span>}
            </button>
          ))}
        </div>
        <button className="v38s-cta" disabled={!chosen} onClick={() => chosen && onPick(chosen)}><Icon name={share ? 'share' : 'check'} size={20} /> {goText}</button>
      </div>
    </div>,
    document.body,
  );
}

/** Finalul ritualului: „Trimite ziua” (cele mai bune trei poze păstrate) și săptămâna ta. */
function DayRecap({ ids, seconds, ofToday }: { ids: readonly string[]; seconds: number | null; ofToday: boolean }) {
  const tr = useTr();
  const photos = usePacedPhotos();
  const top = useMemo(() => {
    const set = new Set(ids);
    return photos.filter(p => set.has(p.id) && p.status === 'selected')
      .sort((a, b) => beautyScore(b) - beautyScore(a)).slice(0, 3);
  }, [ids, photos]);
  // Ultimele 7 zile, de la stânga (acum 6 zile) la dreapta (azi).
  const week = useMemo(() => {
    const done = new Set(readRitualDays().map(d => startOfDay(d)));
    const today = startOfDay(Date.now());
    done.add(today);
    return Array.from({ length: 7 }, (_, k) => { const d = new Date(today); d.setDate(d.getDate() - (6 - k)); return done.has(startOfDay(d.getTime())); });
  }, []);
  const [sharing, setSharing] = useState(false);
  return (
    <>
      {ofToday && top.length > 0 && (
        <button className="v38r-row" disabled={sharing} onClick={() => {
          setSharing(true);
          void (async () => {
            const urls = (await Promise.all(top.map(p => getDisplayUrl(p.id).catch(() => null)))).filter((u): u is string => !!u);
            const line = tr('lx.ritual60.cardLine', { count: top.length });
            const date = new Date().toLocaleDateString(intlTag(useStore.getState().locale), { weekday: 'long', day: 'numeric', month: 'long' });
            const blob = await renderDayCard(urls, line, date, tr('lx.share.cta'));
            if (blob) await shareCard(blob, `cherrypic-ziua-${Date.now()}.jpg`, line, tr('lx.share.cta'));
          })().catch(() => undefined).finally(() => setSharing(false));
        }}><Icon name="share" size={20} /><span>{tr('lx.ritual60.share')}</span></button>
      )}
      <div className="v38r-week">
        <span>{tr('lx.ritual60.week')}{seconds ? `\u00a0· ${tr('lx.ritual60.time', { seconds })}` : ''}</span>
        <div aria-hidden="true">{week.map((on, k) => <i key={k} className={on ? 'on' : ''} />)}</div>
      </div>
    </>
  );
}
