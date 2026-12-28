import { useMemo } from 'react';
import { openMistakes } from '../core/learning/mistakes';
import { plural } from '../i18n';
import { BLIND_MIN, BLIND_SIZE, blindPool, lastBlind } from './blindTest';
import { useTr } from './context';
import { usePilotUi } from './pilotUi';
import { useLxPhotos } from './useLxPhotos';

/**
 * lumin/ProofSection.tsx
 * În „AI-ul tău”: dovada (ultima probă oarbă) și greșelile din care mai are de învățat.
 */
export function ProofSection() {
  const tr = useTr();
  const photos = useLxPhotos();
  const show = usePilotUi(s => s.show);
  // Se recitește după ce se închide un ecran: atunci s-a schimbat rezultatul.
  const open = usePilotUi(s => s.open);
  const { last, pool, wrong } = useMemo(() => { void open; return { last: lastBlind(), pool: blindPool(photos).length, wrong: openMistakes(photos).length }; }, [photos, open]);
  const enough = pool >= BLIND_MIN;
  if (!last && !enough && !wrong) return null;
  return (
    <section className="v38-ai-block">
      <h3>{tr('v41.proof.title')}</h3>
      {(enough || last) && (
        <button className="lx-row button" disabled={!enough} onClick={() => show('blind')}>
          <span><b>{last ? tr('v41.blind.result', { hits: last.hits, total: last.total }) : tr('v41.blind.title')}</b>
            <small>{tr(!enough ? 'v41.proof.few' : last ? 'v41.proof.again' : 'v41.proof.sub', { count: Math.min(BLIND_SIZE, pool) })}</small></span>
          {enough && <span aria-hidden="true">›</span>}
        </button>
      )}
      {wrong > 0 && (
        <button className="lx-row button" onClick={() => show('lesson')}>
          <span><b>{tr(plural(wrong, 'v41.lesson.row.one', 'v41.lesson.row'), { count: wrong })}</b><small>{tr('v41.lesson.rowSub')}</small></span>
          <span aria-hidden="true">›</span>
        </button>
      )}
    </section>
  );
}
