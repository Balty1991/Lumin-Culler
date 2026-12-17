import { useState } from 'react';
import { Icon } from './icons';
import { createPortal } from 'react-dom';
import { useTr } from './context';

/**
 * lumin/LocalBadge.tsx
 * Ce ne deosebește, spus la vedere (cerut: „să evidențiem că pozele nu pleacă din telefon, totul se
 * face local”): o insignă cu lacăt „Totul pe telefon” și, la atingere, explicația pe scurt.
 */
export function LocalBadge({ onPhoto = false }: { onPhoto?: boolean }) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={`lx-local-badge${onPhoto ? ' on-photo' : ''}`} onClick={() => setOpen(true)}>
        <span aria-hidden="true"><Icon name="lock" size={14} /></span> {tr('lx.local.badge')}
      </button>
      {open && createPortal(
        <div className="lx lx-sheet-wrap rc" onClick={() => setOpen(false)}>
          <div className="lx-sheet lx-local-sheet" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <span className="lx-local-icon" aria-hidden="true"><Icon name="lock" size={20} /></span>
            <h2>{tr('lx.local.title')}</h2>
            <ul>
              <li>{tr('lx.local.p1')}</li>
              <li>{tr('lx.local.p2')}</li>
              <li>{tr('lx.local.p3')}</li>
              <li>{tr('lx.local.p4')}</li>
            </ul>
            <button className="lx-btn primary wide" onClick={() => setOpen(false)}>{tr('lx.local.ok')}</button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
