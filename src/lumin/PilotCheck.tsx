import { useLearning } from './learning';
import './v38-pro.css';
import './v39-pilot.css';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { haptic } from '../core/device';
import { forgetPilotVerdict, markPilotRuleTold, PILOT_MIDPOINT, type PilotSide } from '../core/pilot';
import { plural } from '../i18n';
import { useStore, type PhotoView } from '../state/store';
import { useLayerA11y } from '../ui/useLayerA11y';
import { decideRestIfAllowed, notePilotCheck, pilotCheckIds, pilotLibraryPlan, pilotRules, planWords } from './autoSort';
import { useTr } from './context';
import { reasonOnly } from './whyText';
import { Icon } from './icons';
import { usePilotUi } from './pilotUi';
import { Thumb } from './Thumb';
import { readAutonomy, recordTwinDecision, writeAutonomy } from './twin';
import { personalWhyFull, useWhyContext } from './why';

/**
 * lumin/PilotCheck.tsx
 * „Verifică 15 într-un minut”: chiar pozele nesigure din galerie, pe tot intervalul de notă. AI-ul spune
 * ce ar face, omul spune „De acord” sau „Nu”. Răspunsul e hotărârea omului pentru poza aceea și, totodată,
 * dovada din care iese până unde are voie Pilotul (core/pilot.ts).
 */
export function PilotCheck() {
  const tr = useTr();
  const close = usePilotUi(s => s.close);
  const layer = useLayerA11y<HTMLDivElement>();
  // Planul de la final se socotește din pozele de acum: ultimul răspuns ajunge pe ele după ce s-a scris.
  useStore(s => s.photos);
  const why = useWhyContext();
  const learning = useLearning();
  // Părerea AI-ului se ține de la deschidere: alegerile de acum învață motorul și ar muta notele sub ele.
  const [frozen, setFrozen] = useState<PhotoView[]>(() => {
    markPilotRuleTold();
    const byId = new Map(useStore.getState().photos.map(p => [p.id, p]));
    return pilotCheckIds().map(id => byId.get(id)).filter((p): p is PhotoView => !!p);
  });
  const [at, setAt] = useState(0);
  // La câta poză suntem chiar acum: două atingeri repezi sunt pentru două poze, nu de două ori pentru aceeași.
  const pos = useRef(0);
  const go = (i: number) => { pos.current = i; setAt(i); };
  const [busy, setBusy] = useState(false);
  // „Înapoi” și alt răspuns, repede: scrierile merg una după alta. Altfel anularea ajungea la bază înaintea
  // alegerii (lecția și istoricul ei rămâneau) sau peste răspunsul nou dat aceleiași poze.
  const saved = useRef<Promise<unknown>>(Promise.resolve());
  const save = (write: () => Promise<unknown>) => { saved.current = saved.current.then(write).catch(() => undefined); };
  const p = frozen[at];
  const aiKeep = !!p && p.aiScore >= PILOT_MIDPOINT;

  const answer = (agree: boolean) => {
    const shot = frozen[pos.current];
    if (!shot) return;
    const aiKept = shot.aiScore >= PILOT_MIDPOINT, keep = agree === aiKept;
    haptic(keep ? 'confirm' : 'reject');
    notePilotCheck(shot, keep);
    recordTwinDecision(aiKept, keep, { firm: false, people: false, id: shot.id, score: shot.aiScore });
    save(async () => {
      const st = useStore.getState(), to = keep ? 'selected' : 'rejected';
      if (!st.photos.some(x => x.id === shot.id)) return;
      await st.setStatus(shot.id, to);
      // Mesajele motorului („Văd un tipar…”) ar acoperi rezultatul de la final. „Nu mai e loc pe telefon” rămâne.
      if (useStore.getState().photos.find(x => x.id === shot.id)?.status === to) st.clearNotice();
    });
    go(pos.current + 1);
  };
  const back = () => {
    const last = frozen[pos.current - 1];
    if (!last) return;
    forgetPilotVerdict(last.id);
    save(async () => {
      const st = useStore.getState();
      if (st.photos.some(x => x.id === last.id)) await st.restoreDecisions([{ id: last.id, status: last.status, aiDecided: last.aiDecided }]);
    });
    go(pos.current - 1);
    // La prima poză, „Înapoi” se stinge sub deget și focusul ar ieși din ecran.
    if (!pos.current) document.activeElement?.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
  };
  const more = () => {
    const byId = new Map(useStore.getState().photos.map(x => [x.id, x]));
    setFrozen(pilotCheckIds().map(id => byId.get(id)).filter((x): x is PhotoView => !!x));
    go(0);
  };

  const undo = <button className="v38p-round plain" onClick={back} disabled={!at} aria-label={tr('lx.undo')}><Icon name="reset" size={20} /></button>;
  const top = (
    <div className="v39p-top">
      <button className="v38p-round plain" onClick={close} aria-label={tr('lx.close')}><Icon name="x" size={22} /></button>
      <b aria-live="polite">{p ? tr('v39.pro.check.count', { index: at + 1, total: frozen.length }) : tr('v39.om.check.title')}</b>
      {undo}
    </div>
  );

  if (p) {
    // Motivul se arată doar când spune același lucru ca părerea; altfel rămâne părerea, fără o explicație pe dos.
    const w = personalWhyFull(p, why, tr);
    const reason = w.keep === aiKeep ? reasonOnly(w.sentence, tr) : null;
    return createPortal(
      <div className="lx rc v39p-layer" ref={layer} role="dialog" aria-modal="true" aria-label={tr('v39.om.check.title')}>
        {top}
        <div className="v39p-seg" aria-hidden="true">{frozen.map((x, i) => <i key={x.id} className={i <= at ? 'on' : ''} />)}</div>
        <div className="v39p-photo"><Thumb key={p.id} id={p.id} lqip={p.lqip} edits={p.edits} full /></div>
        <div className="v39p-say">
          <h2 aria-live="polite">{tr(aiKeep ? 'v39.pro.check.keep' : 'v39.pro.check.drop')}</h2>
          <p>{at === 0 ? tr('v39.pro.check.intro') : reason ?? tr('v39.pro.check.noReason')}</p>
          <div className="v39p-pair">
            <button className="v38p-second" onClick={() => answer(false)}>{tr('v39.pro.check.no')}</button>
            <button className="v38p-cta" onClick={() => answer(true)}>{tr('v39.pro.check.yes')}</button>
          </div>
          <small>{tr(aiKeep ? 'v39.pro.check.doKeep' : 'v39.pro.check.doDrop')}</small>
        </div>
      </div>,
      document.body
    );
  }

  const rules = pilotRules();
  const missing = Math.max(rules.missing, learning?.left ?? 0);
  const plan = pilotLibraryPlan();
  const total = plan.keep + plan.drop;
  const on = readAutonomy() === 'all';
  const left = pilotCheckIds().length;
  const start = async () => {
    setBusy(true);
    // Ultimul răspuns e încă pe drum spre bază: Pilotul hotărăște după el.
    await saved.current;
    writeAutonomy('all');
    // Cifrele sunt chiar deasupra butonului: el e confirmarea, nu mai urmează un dialog.
    const n = await decideRestIfAllowed('library', true).catch(() => 0);
    setBusy(false);
    if (n > 0) usePilotUi.getState().show('report'); else close();
  };
  const side = (key: 'keep' | 'drop' | 'life', s: PilotSide) => (
    <li className={s.at !== null ? 'ok' : ''}>
      <b>{tr(key === 'life' ? 'v41.pro.res.life' : `v39.pro.res.${key}`)}</b>
      <span>{s.n > 0 ? tr('v39.pro.res.same', { hits: s.hits, total: s.n }) : tr('v39.pro.res.none')}</span>
      <em>{tr(s.at !== null ? key === 'life' ? 'v41.pro.res.lifeMine' : 'v39.pro.res.mine' : 'v39.pro.res.yours')}</em>
    </li>
  );
  return createPortal(
    // `key`: alt strat, deci focusul intră în rezultat; butonul apăsat ultima dată nu mai există.
    <div key="done" className="lx rc v39p-layer done" ref={layer} role="dialog" aria-modal="true" aria-label={tr('v39.om.check.title')}>
      {top}
      <div className="v39p-end">
        <h2>{rules.ready ? tr('v39.pro.res.ready') : rules.missing > 0
          ? tr(plural(missing, 'v39.pro.res.missing.one', 'v39.pro.res.missing.other'), { count: missing })
          : tr('v39.pro.res.notYet')}</h2>
        <ul>{side('keep', rules.keep)}{side('drop', rules.drop)}{rules.life.n > 0 && side('life', rules.life)}</ul>
        <p>{rules.ready || total > 0
          ? total > 0 ? tr('v39.pro.res.plan', { what: planWords(plan, tr) }) : tr('v39.pro.res.planNone')
          : tr(rules.braked ? 'v39.pro.res.braked' : left ? 'v39.pro.res.more' : 'v39.pro.res.later')}</p>
        <p>{tr('v39.pro.res.safe')}</p>
      </div>
      <div className="v39p-foot">
        {total > 0
          ? <button className="v38p-cta" disabled={busy} onClick={() => void start()}>{tr(plural(total, 'v39.pro.res.go.one', 'v39.pro.res.go.other'), { count: total })}</button>
          : !on ? <button className="v38p-cta" disabled={busy} onClick={() => void start()}>{tr(rules.ready ? 'v39.pro.res.on' : 'v39.pro.res.onDup')}</button>
          : left > 0 && !rules.ready ? <button className="v38p-cta" onClick={more}>{tr(plural(left, 'v39.pro.res.again.one', 'v39.pro.res.again.other'), { count: left })}</button>
          : <button className="v38p-cta" onClick={close}>{tr('v39.pro.res.done')}</button>}
        {!on && left > 0 && !rules.ready && <button className="v38p-link dark" onClick={more}>{tr(plural(left, 'v39.pro.res.again.one', 'v39.pro.res.again.other'), { count: left })}</button>}
      </div>
    </div>,
    document.body
  );
}
