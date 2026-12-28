import './v38-pro.css';
import './v39-pilot.css';
import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { haptic } from '../core/device';
import { openMistakes } from '../core/learning/mistakes';
import { forgetPilotVerdict } from '../core/pilot';
import { useStore, type PhotoView } from '../state/store';
import { useLayerA11y } from '../ui/useLayerA11y';
import { notePilotCheck } from './autoSort';
import { blindGood, blindResult, blindSample, claimBlindOffer, lastBlind, saveBlind, type BlindItem } from './blindTest';
import { useTr } from './context';
import { Icon } from './icons';
import { usePilotUi } from './pilotUi';
import { Thumb } from './Thumb';
import { recordTwinDecision } from './twin';
import { visiblePhotos } from './useLxPhotos';

/**
 * lumin/BlindTest.tsx
 * „Proba oarbă”: omul alege 20 de poze fără niciun semn despre ce crede AI-ul, iar la final se vede în câte
 * au ales la fel. Alegerile rămân ale lui („Nu păstrez” nu înseamnă șters) și învață AI-ul ca oricare alta.
 */
export function BlindTest() {
  const tr = useTr();
  const close = usePilotUi(s => s.close);
  const show = usePilotUi(s => s.show);
  const layer = useLayerA11y<HTMLDivElement>();
  // Părerea și poza de dinaintea probei: alegerile de acum învață motorul și ar muta notele sub ele.
  const [{ items, photos, startedAt, before }] = useState(() => {
    const all = visiblePhotos();
    const byId = new Map(all.map(p => [p.id, p]));
    const items: BlindItem[] = blindSample(all);
    return { items, photos: items.map(i => byId.get(i.id)!) as PhotoView[], startedAt: Date.now(), before: lastBlind() };
  });
  const [answers, setAnswers] = useState<boolean[]>([]);
  const premiumLocked = useStore(s => s.premiumLocked);
  const [offer, setOffer] = useState(false);
  const latest = useRef<boolean[]>([]);
  // Ultima greșeală se poate explica abia după ce alegerea ei a ajuns pe poză.
  const live = useStore(s => s.photos);
  // „Înapoi” și alt răspuns, repede: anularea așteaptă alegerea de dinainte, iar răspunsul nou, anularea.
  // Altfel anularea, care schimbă ecranul abia după bază, ștergea răspunsul nou.
  const saved = useRef<Promise<unknown>>(Promise.resolve());
  const undoing = useRef<Promise<unknown> | null>(null);
  const at = answers.length;
  const p = photos[at];
  const result = useMemo(() => blindResult(items, answers, startedAt), [items, answers, startedAt]);

  const set = (next: boolean[]) => { latest.current = next; setAnswers(next); };
  const answer = (keep: boolean) => {
    // Două atingeri repezi: a doua e pentru poza următoare, nu încă o dată pentru aceasta.
    const i = latest.current.length, shot = photos[i], item = items[i];
    if (!shot) return;
    haptic(keep ? 'confirm' : 'reject');
    notePilotCheck(shot, keep);
    recordTwinDecision(item.aiKeep, keep, { firm: item.firm, people: (shot.faceCount ?? 0) > 0, id: shot.id, score: shot.aiScore });
    const write = async () => {
      const st = useStore.getState();
      if (!st.photos.some(x => x.id === shot.id)) return;
      await st.setStatus(shot.id, keep ? 'selected' : 'rejected');
      st.clearNotice();
    };
    const run = (undoing.current ? undoing.current.then(write) : write()).catch(() => undefined);
    saved.current = Promise.all([saved.current, run]);
    const next = [...latest.current, keep];
    set(next);
    if (next.length < items.length) return;
    const done = blindResult(items, next, startedAt);
    saveBlind(done);
    if (premiumLocked && claimBlindOffer(done)) setOffer(true);
  };
  const back = () => {
    const last = photos[latest.current.length - 1];
    if (!last) return;
    forgetPilotVerdict(last.id);
    const run: Promise<unknown> = saved.current
      .then(() => useStore.getState().restoreDecisions([{ id: last.id, status: last.status, aiDecided: last.aiDecided }]))
      .catch(() => undefined)
      .then(() => { if (undoing.current === run) undoing.current = null; });
    undoing.current = run;
    saved.current = run;
    set(latest.current.slice(0, -1));
  };

  const top = (
    <div className="v39p-top">
      <button className="v38p-round plain" onClick={close} aria-label={tr('lx.close')}><Icon name="x" size={22} /></button>
      <b aria-live="polite">{p ? tr('v39.pro.check.count', { index: at + 1, total: items.length }) : tr('v41.blind.title')}</b>
      <button className="v38p-round plain" onClick={back} disabled={!at} aria-label={tr('lx.undo')}><Icon name="reset" size={20} /></button>
    </div>
  );

  if (p) return createPortal(
    <div className="lx rc v39p-layer" ref={layer} role="dialog" aria-modal="true" aria-label={tr('v41.blind.title')}>
      {top}
      <div className="v39p-seg" aria-hidden="true">{items.map((x, i) => <i key={x.id} className={i <= at ? 'on' : ''} />)}</div>
      <div className="v39p-photo"><Thumb key={p.id} id={p.id} lqip={p.lqip} edits={p.edits} full /></div>
      <div className="v39p-say">
        <h2>{tr('v41.blind.ask')}</h2>
        <p>{tr(at === 0 ? 'v41.blind.intro' : 'v41.blind.hidden')}</p>
        <div className="v39p-pair even">
          <button className="v38p-second" onClick={() => answer(false)}>{tr('lx.notToday')}</button>
          <button className="v38p-second" onClick={() => answer(true)}>{tr('lx.keep')}</button>
        </div>
      </div>
    </div>,
    document.body
  );

  const wrong = photos.filter((_, i) => i < at && items[i].aiKeep !== answers[i]);
  const askable = openMistakes(live).filter(m => wrong.some(w => w.id === m.id)).map(m => m.id);
  const unsure = { n: result.total - result.firm, hits: result.hits - result.firmHits };
  const line = (key: string, hits: number, n: number) => n > 0 && (
    <li className="ok"><b>{tr(key)}</b><em>{tr('v41.blind.of', { hits, total: n })}</em></li>
  );
  const share = result.hits / Math.max(1, result.total);
  return createPortal(
    // `key`: alt strat, deci focusul intră în rezultat; butonul apăsat ultima dată nu mai există.
    <div key="done" className="lx rc v39p-layer done" ref={layer} role="dialog" aria-modal="true" aria-label={tr('v41.blind.title')}>
      {top}
      <div className="v39p-end">
        <h2>{items.length ? tr('v41.blind.result', { hits: result.hits, total: result.total }) : tr('v41.blind.none')}</h2>
        {items.length > 0 && <>
          <p>{tr(share >= .85 ? 'v41.blind.good' : share >= .7 ? 'v41.blind.mid' : 'v41.blind.low')}
            {before ? ` ${tr('v41.blind.before', { hits: before.hits, total: before.total })}` : ''}</p>
          <ul>{line('v41.blind.firm', result.firmHits, result.firm)}{line('v41.blind.unsure', unsure.hits, unsure.n)}</ul>
          {wrong.length > 0 && <>
            <p>{tr('v41.blind.wrong')}</p>
            <div className="v41-wrong">{wrong.slice(0, 8).map(w => <Thumb key={w.id} id={w.id} lqip={w.lqip} edits={w.edits} />)}</div>
          </>}
          <p>{tr('v41.blind.kept')}</p>
          {offer && premiumLocked && blindGood(result) && (
            <button className="v38p-link dark" onClick={() => { close(); useStore.getState().gatePremium('acceptAll'); }}>{tr('v41.offer.blind')} <u>{tr('v41.offer.blindGo')}</u></button>
          )}
        </>}
      </div>
      <div className="v39p-foot">
        {askable.length > 0
          ? <><button className="v38p-cta" onClick={() => show('lesson', null, askable)}>{tr('v41.blind.why')}</button>
              <button className="v38p-link dark" onClick={close}>{tr('v39.pro.res.done')}</button></>
          : <button className="v38p-cta" onClick={close}>{tr('v39.pro.res.done')}</button>}
      </div>
    </div>,
    document.body
  );
}
