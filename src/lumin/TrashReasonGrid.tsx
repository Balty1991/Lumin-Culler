import { useMemo } from 'react';
import type { PhotoView } from '../state/store';
import { useTr } from './context';
import { Thumb } from './Thumb';
import { hasPeople, trashBreakdown } from './trashBreakdown';

/**
 * lumin/TrashReasonGrid.tsx
 * Partea comună a foilor de curățenie (val 9, Y1-5): de ce pleacă pozele (pe grupuri), câte au
 * oameni, și grila întreagă. Atingerea unei poze o păstrează (rămâne, iar AI-ul învață — o aplică
 * foaia la confirmare); ⤢ din colț o deschide mare, fără să schimbe păstrarea.
 */
export function TrashReasonGrid({ list, keep, onToggleKeep, onOpen }: {
  list: readonly PhotoView[];
  keep: ReadonlySet<string>;
  onToggleKeep: (id: string) => void;
  onOpen: (index: number) => void;
}) {
  const tr = useTr();
  const view = useMemo(() => trashBreakdown(list, 0), [list]);
  return (
    <>
      {view.groups.length > 0 && (
        <div className="lx-chips lx-trash-why" aria-label={tr('lx.trashCheck.whyLabel')}>
          {view.groups.map(g => (
            <span key={g.kind} className="lx-chip">{tr(`lx.trashCheck.kind.${g.kind}`, { count: g.count })}</span>
          ))}
        </div>
      )}
      {view.withPeople > 0 && <p className="lx-hint lx-trash-people">👤 {tr('lx.trashCheck.people', { count: view.withPeople })}</p>}
      <div className="lx-video-grid">
        {list.map((p, i) => {
          const kept = keep.has(p.id);
          return (
            <div key={p.id} className="lx-trash-cellwrap">
              <button
                type="button"
                className={kept ? 'lx-video-cell lx-trash-kept' : 'lx-video-cell'}
                aria-pressed={kept}
                aria-label={tr(kept ? 'lx.trashCheck.keptLabel' : 'lx.trashCheck.keepLabel')}
                onClick={() => onToggleKeep(p.id)}
              >
                <Thumb id={p.id} lqip={p.lqip} edits={p.edits} sharp={false} />
                {hasPeople(p) && !kept && <span className="lx-trash-badge" aria-hidden="true">👤</span>}
                {kept && <span className="lx-trash-keep">{tr('lx.trashCheck.kept')}</span>}
              </button>
              <button type="button" className="lx-trash-zoom" aria-label={tr('lx.cleanPreview.zoom')} onClick={() => onOpen(i)}>⤢</button>
            </div>
          );
        })}
      </div>
    </>
  );
}
