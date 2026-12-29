import './v38-pro.css';
import './v39-pilot.css';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { haptic } from '../core/device';
import { hideLikesRow, LIKE_KINDS, likeSeenFrom, readLikes, writeLikes, type LikeKind } from '../core/likes';
import { settledAt } from '../core/settled';
import { useStore } from '../state/store';
import { useLayerA11y } from '../ui/useLayerA11y';
import { useTr } from './context';
import { Icon } from './icons';
import { usePilotUi } from './pilotUi';
import { trainAndApplyTaste } from './tasteApply';
import { redecideAll } from './trainingGate';

/**
 * lumin/LikesSheet.tsx
 * „Ce păstrezi de obicei?”: o singură întrebare, câteva bife, ca primele alegeri ale AI-ului să semene cu ale omului.
 * Deschisă dintr-un rând liniștit (Azi, cardul primei priviri) sau din „AI-ul tău”; nimic nu e bifat dinainte.
 * Ce înseamnă răspunsul pentru notă: core/likes.ts.
 */
export function LikesSheet() {
  const tr = useTr();
  const close = usePilotUi(s => s.close);
  const layer = useLayerA11y<HTMLDivElement>();
  const [before] = useState(readLikes);
  const [kinds, setKinds] = useState<ReadonlySet<LikeKind>>(() => new Set(before?.kinds));
  const [blurry, setBlurry] = useState(!!before?.blurry);

  const toggle = (k: LikeKind) => { haptic('tick'); setKinds(s => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n; }); };
  const leave = () => { if (!before) hideLikesRow(); close(); };
  const same = LIKE_KINDS.every(k => kinds.has(k) === !!before?.kinds.includes(k)) && blurry === !!before?.blurry;
  const save = () => {
    haptic('success');
    close();
    if (!same) void applyLikes(LIKE_KINDS.filter(k => kinds.has(k)), blurry, tr('v41.like.done')).catch(() => undefined);
  };
  const row = (key: string, on: boolean, act: () => void) => (
    <button key={key} type="button" role="checkbox" aria-checked={on} onClick={act}>
      <span>{tr(`v41.like.${key}`)}</span><i aria-hidden="true">{on && <Icon name="check" size={18} />}</i>
    </button>
  );
  return createPortal(
    <div ref={layer} className="lx lx-sheet-wrap rc v41-like" role="dialog" aria-modal="true" aria-label={tr('v41.like.title')} onClick={close}>
      <div className="lx-sheet" onClick={e => e.stopPropagation()}>
        <h2>{tr('v41.like.title')}</h2>
        <p>{tr('v41.like.sub')}</p>
        <div className="v41-like-list" role="group" aria-label={tr('v41.like.title')}>
          {LIKE_KINDS.map(k => row(k, kinds.has(k), () => toggle(k)))}
          {row('blurry', blurry, () => { haptic('tick'); setBlurry(b => !b); })}
        </div>
        <small>{tr('v41.like.safe')}</small>
        <div className="v41-like-go">
          <button type="button" className="v38p-second" data-back onClick={leave}>{tr(before ? 'lx.close' : 'v41.like.skip')}</button>
          <button type="button" className="v38p-cta" disabled={same} onClick={save}>{tr('v41.like.save')}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Scrie răspunsul și reia hotărârile AI-ului pe pozele citite deja; ale omului rămân. */
export async function applyLikes(kinds: LikeKind[], blurry: boolean, notice: string): Promise<void> {
  const photos = useStore.getState().photos;
  writeLikes({ kinds, ...(blurry ? { blurry } : {}), seen: likeSeenFrom(photos) });
  useStore.setState({ notice });
  if (!photos.length) return;
  // Ce era păstrat dinainte de 4.1 nu se golește dintr-o bifă (core/settled.ts).
  const settled = settledAt();
  const kept = photos.filter(p => p.importedAt <= settled && p.status === 'selected' && p.aiDecided === true).map(p => p.id);
  await redecideAll();
  if (kept.length) {
    const now = new Map(useStore.getState().photos.map(p => [p.id, p]));
    // O serie care și-a ales alt cadru rămâne cu el; restul se întorc, și de la „de ales”, și de la „Nu păstrez”.
    const back = kept.filter(id => { const p = now.get(id); return p?.status === 'review' || (p?.status === 'rejected' && !p.groupId); });
    if (back.length) await useStore.getState().promoteAutoPicks(back);
  }
  await trainAndApplyTaste();
}
