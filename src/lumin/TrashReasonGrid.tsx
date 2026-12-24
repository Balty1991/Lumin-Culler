import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { PhotoView } from '../state/store';
import { useTr } from './context';
import { Icon } from './icons';
import { Thumb } from './Thumb';
import { hasPeople, trashBreakdown } from './trashBreakdown';

/** Câte celule se montează odată; următoarea tranșă vine la apropierea de capăt (Muse val 11, K2-3). */
export const GRID_PAGE = 120;

/**
 * lumin/TrashReasonGrid.tsx
 * Partea comună a foilor de curățenie (val 9, Y1-5): de ce pleacă pozele (pe grupuri), câte au
 * oameni, și grila întreagă. Atingerea unei poze o păstrează (rămâne, iar AI-ul învață — o aplică
 * foaia la confirmare); ⤢ din colț o deschide mare, fără să schimbe păstrarea.
 * Viteză (Muse val 11, K2-2/K2-3): celulele sunt memorate (o atingere re-randează o singură celulă),
 * iar grila se montează pe tranșe de câte 120 — motivele și cifrele rămân pe tot lotul.
 */
export function TrashReasonGrid({ list, keep, onToggleKeep, onOpen }: {
  list: readonly PhotoView[];
  keep: ReadonlySet<string>;
  onToggleKeep: (id: string) => void;
  onOpen: (index: number) => void;
}) {
  const tr = useTr();
  const view = useMemo(() => trashBreakdown(list, 0), [list]);
  const [shown, setShown] = useState(GRID_PAGE);
  useEffect(() => setShown(GRID_PAGE), [list]);
  const sentinel = useRef<HTMLDivElement>(null);
  // Funcțiile părintelui se schimbă la fiecare randare: celulele le cheamă prin ref, ca memo-ul să țină.
  const handlers = useRef({ onToggleKeep, onOpen });
  handlers.current = { onToggleKeep, onOpen };
  useEffect(() => {
    const el = sentinel.current;
    if (!el || shown >= list.length) return;
    if (typeof IntersectionObserver === 'undefined') { setShown(list.length); return; }
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) setShown(n => Math.min(list.length, n + GRID_PAGE));
    }, { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [shown, list.length]);
  const toggle = useMemo(() => (id: string) => handlers.current.onToggleKeep(id), []);
  const open = useMemo(() => (i: number) => handlers.current.onOpen(i), []);
  return (
    <>
      {view.groups.length > 0 && (
        <div className="lx-chips lx-trash-why" aria-label={tr('lx.trashCheck.whyLabel')}>
          {view.groups.map(g => (
            <span key={g.kind} className="lx-chip">{tr(`lx.trashCheck.kind.${g.kind}`, { count: g.count })}</span>
          ))}
        </div>
      )}
      {view.withPeople > 0 && <p className="lx-hint lx-trash-people">{tr('lx.trashCheck.people', { count: view.withPeople })}</p>}
      <div className="lx-video-grid">
        {list.slice(0, shown).map((p, i) => (
          <TrashCell key={p.id} photo={p} index={i} kept={keep.has(p.id)} onToggle={toggle} onOpen={open} />
        ))}
      </div>
      {shown < list.length && <div ref={sentinel} className="lx-grid-sentinel" aria-hidden="true" style={{ height: 1 }} />}
    </>
  );
}

const TrashCell = memo(function TrashCell({ photo: p, index, kept, onToggle, onOpen }: {
  photo: PhotoView;
  index: number;
  kept: boolean;
  onToggle: (id: string) => void;
  onOpen: (index: number) => void;
}) {
  const tr = useTr();
  return (
    <div className="lx-trash-cellwrap">
      <button
        type="button"
        className={kept ? 'lx-video-cell lx-trash-kept' : 'lx-video-cell'}
        aria-pressed={kept}
        aria-label={`${tr(kept ? 'lx.trashCheck.keptLabel' : 'lx.trashCheck.keepLabel')} (${index + 1})`}
        onClick={() => onToggle(p.id)}
      >
        <Thumb id={p.id} lqip={p.lqip} edits={p.edits} sharp={false} />
        {hasPeople(p) && !kept && <span className="lx-trash-badge" aria-hidden="true"><Icon name="faces" size={14} /></span>}
        {kept && <span className="lx-trash-keep">{tr('lx.trashCheck.kept')}</span>}
      </button>
      <button type="button" className="lx-trash-zoom" aria-label={tr('lx.cleanPreview.zoom')} onClick={() => onOpen(index)}>⤢</button>
    </div>
  );
});
