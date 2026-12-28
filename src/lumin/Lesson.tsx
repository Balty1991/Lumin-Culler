import './v38-pro.css';
import './v39-pilot.css';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { haptic } from '../core/device';
import { LESSON_SIZE, markAsked, openMistakes } from '../core/learning/mistakes';
import { activeRules, featuresOf, reasonsFor, recordReason, type CorrectionReason, type ReasonRule } from '../core/learning/reasons';
import { recordPersonDecision } from '../core/personTaste';
import { plural } from '../i18n';
import { useLayerA11y } from '../ui/useLayerA11y';
import { useTr } from './context';
import { Icon } from './icons';
import { usePilotUi } from './pilotUi';
import { Thumb } from './Thumb';
import { visiblePhotos } from './useLxPhotos';

/**
 * lumin/Lesson.tsx
 * „Lecția din greșeli”: pozele la care AI-ul credea altceva decât omul, cele mai mari greșeli întâi, cu o
 * singură întrebare: de ce? Răspunsul schimbă ce învață gustul (tasteApply.ts) și poate deveni regulă
 * (core/learning/reasons.ts). Nicio poză nu se mută de aici.
 */
export function Lesson() {
  const tr = useTr();
  const close = usePilotUi(s => s.close);
  const wanted = usePilotUi(s => s.ids);
  const layer = useLayerA11y<HTMLDivElement>();
  const [list] = useState(() => {
    const photos = visiblePhotos();
    const byId = new Map(photos.map(p => [p.id, p]));
    const open = openMistakes(photos);
    return (wanted ? open.filter(m => wanted.includes(m.id)).slice(0, 2 * LESSON_SIZE) : open.slice(0, LESSON_SIZE)).map(m => ({ m, p: byId.get(m.id)! }));
  });
  const [at, setAt] = useState(0);
  const [told, setTold] = useState(0);
  const [learned, setLearned] = useState<ReasonRule[]>([]);
  const cur = list[at];

  const next = (reason?: CorrectionReason) => {
    if (!cur) return;
    markAsked([cur.m.id]);
    if (reason) {
      haptic('tick');
      const had = activeRules();
      recordReason(cur.p.id, reason, { ...featuresOf(cur.p), aiScore: cur.m.score });
      if (reason === 'person' && cur.p.personNames.length) recordPersonDecision(cur.p.personNames, true);
      setLearned(l => [...l, ...[...activeRules()].filter(r => !had.has(r))]);
      setTold(n => n + 1);
    }
    // La capăt, gustul se reface cu motivele noi; fără niciun răspuns nu s-a schimbat nimic.
    if (at + 1 === list.length && (told > 0 || reason)) void import('./tasteApply').then(t => t.trainAndApplyTaste()).catch(() => null);
    setAt(i => i + 1);
  };

  const top = (
    <div className="v39p-top">
      <button className="v38p-round plain" onClick={close} aria-label={tr('lx.close')}><Icon name="x" size={22} /></button>
      <b>{cur ? tr('v39.pro.check.count', { index: at + 1, total: list.length }) : tr('v41.lesson.title')}</b><span />
    </div>
  );
  if (cur) return createPortal(
    <div className="lx rc v39p-layer v41-lesson" ref={layer} role="dialog" aria-modal="true" aria-label={tr('v41.lesson.title')}>
      {top}
      <div className="v39p-photo"><Thumb key={cur.p.id} id={cur.p.id} lqip={cur.p.lqip} edits={cur.p.edits} full /></div>
      <div className="v39p-say">
        <h2 aria-live="polite">{tr(cur.m.aiKeep ? 'v41.lesson.wouldKeep' : 'v41.lesson.wouldDrop')}</h2>
        <p className="short">{tr(cur.m.aiKeep ? 'v41.lesson.youDrop' : 'v41.lesson.youKeep')}</p>
        <div className="v41-why">
          {reasonsFor(!cur.m.aiKeep).map(r => <button key={r} className="v38p-mini-btn" onClick={() => next(r)}>{tr(`lx.sort.reason.${r}`)}</button>)}
        </div>
        <button className="v38p-link dark" onClick={() => next()}>{tr('lx.sort.reason.skip')}</button>
      </div>
    </div>,
    document.body
  );
  return createPortal(
    // `key`: alt strat, deci focusul intră în rezultat; motivul apăsat ultima dată nu mai există.
    <div key="done" className="lx rc v39p-layer done" ref={layer} role="dialog" aria-modal="true" aria-label={tr('v41.lesson.title')}>
      {top}
      <div className="v39p-end">
        <h2>{told > 0 ? tr(plural(told, 'v41.lesson.done.one', 'v41.lesson.done'), { count: told }) : tr('v41.lesson.none')}</h2>
        {learned.map(r => <p key={r}>{tr(`v41.rule.${r}.new`)}</p>)}
        <p>{tr(told > 0 ? 'v41.lesson.next' : 'v41.lesson.later')}</p>
      </div>
      <div className="v39p-foot"><button className="v38p-cta" onClick={close}>{tr('v39.pro.res.done')}</button></div>
    </div>,
    document.body
  );
}
