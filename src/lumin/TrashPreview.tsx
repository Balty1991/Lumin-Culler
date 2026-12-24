import { useLayerA11y } from '../ui/useLayerA11y';
import { forgetKept, markKept, readKept } from './persistentKeep';
import { Icon } from './icons';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { setTrashGuard, type TrashGuardOpts, type TrashVerdict } from '../state/lastTrash';
import { useStore } from '../state/store';
import { useTr } from './context';
import { CloudNote } from './CloudNote';
import { Thumb } from './Thumb';
import { formatBytes } from '../core/freedSpace';
import { hasPeople, inAlbumIds, trashBreakdown } from './trashBreakdown';

/**
 * lumin/TrashPreview.tsx
 * „Uite ce mut în coș”: înainte ca mai mult de 10 poze să plece deodată, DE CE pleacă
 * (pe grupuri: mișcate, dubluri, alese de tine…) și 12 exemple: întâi cele cu oameni,
 * apoi cele mai reușite. Dacă vreuna nu trebuia, o atingi și rămâne (trece la Păstrez,
 * iar AI-ul învață din asta); restul pleacă. „Nu” nu atinge nimic.
 * Cercetarea (docs/cercetare/piata-2026.md): frica nr. 1 din recenziile concurenței e
 * ștergerea greșită; o listă de „N poze” nu o liniștește, motivele și „salvează-o” da.
 */
const MIN_PREVIEW = 10;

export function TrashPreviewHost() {
  const tr = useTr();
  const layerRef = useLayerA11y<HTMLDivElement>();
  // Foaia își numește dialogul după titlu (Muse val 11, K4-7).
  const titleId = useId();
  const locale = useStore(s => s.locale);
  const [req, setReq] = useState<{ ids: string[]; always: boolean; resolve: (v: TrashVerdict) => void } | null>(null);
  const [keep, setKeep] = useState<Set<string>>(() => new Set());
  // Cererea în așteptare, ca o a doua (sau demontarea) s-o încheie: altfel prima ștergere rămânea
  // agățată înainte de dialog, cu butonul ocupat (Muse val 11, K3-9). `false` = anulată, nu atinge nimic.
  const pending = useRef<((v: TrashVerdict) => void) | null>(null);
  useEffect(() => {
    // `always`: ideile din flux arată previzualizarea și pentru loturi mici (val 9, Y3-2).
    setTrashGuard((ids, opts?: TrashGuardOpts) => (ids.length <= MIN_PREVIEW && !opts?.always ? Promise.resolve(true) : new Promise(resolve => {
      pending.current?.(false);
      pending.current = resolve;
      setKeep(readKept(ids));
      setReq({ ids, always: !!opts?.always, resolve: v => { if (pending.current === resolve) pending.current = null; resolve(v); } });
    })));
    return () => { setTrashGuard(null); pending.current?.(false); pending.current = null; };
  }, []);
  const view = useMemo(() => {
    if (!req) return null;
    const { photos, collections } = useStore.getState();
    const byId = new Map(photos.map(p => [p.id, p]));
    const list = req.ids.map(id => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p);
    // La previzualizarea forțată se văd toate pozele lotului, nu doar 12.
    return { list, byId, albums: inAlbumIds(collections), ...trashBreakdown(list, req.always ? list.length : 12) };
  }, [req]);
  if (!req || !view) return null;
  const going = view.list.filter(p => !keep.has(p.id));
  const bytes = going.reduce((n, p) => n + (p.sizeBytes ?? 0), 0);
  // Pozele din albume care pleacă acum (după cruțări): ies și din albume (val 9, Y3-7).
  const inAlbums = going.filter(p => view.albums.has(p.id)).length;
  const toggle = (id: string) => setKeep(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    markKept(id, next.has(id));
    return next;
  });
  const answer = (ok: boolean) => {
    forgetKept(req.ids);
    if (ok && keep.size > 0) {
      // Atinsă = „asta rămâne”: decizia omului, ca un „Păstrez” dat din sortare (și AI-ul învață).
      const setStatus = useStore.getState().setStatus;
      for (const id of keep) void setStatus(id, 'selected');
      req.resolve({ keep: [...keep] });
    } else {
      req.resolve(ok);
    }
    setReq(null);
  };
  return createPortal(
    <div ref={layerRef} className="lx lx-sheet-wrap rc" role="dialog" aria-labelledby={titleId} aria-modal="true" onClick={() => answer(false)}>
      <div className="lx-sheet lx-video-sheet" onClick={e => e.stopPropagation()}>
        <h2 id={titleId}><Icon name="trash" size={20} /> {tr('lx.trashCheck.title', { count: going.length })}</h2>
        <div className="lx-chips lx-trash-why" aria-label={tr('lx.trashCheck.whyLabel')}>
          {view.groups.map(g => (
            <span key={g.kind} className="lx-chip">{tr(`lx.trashCheck.kind.${g.kind}`, { count: g.count })}</span>
          ))}
        </div>
        {view.withPeople > 0 && <p className="lx-hint lx-trash-people">{tr('lx.trashCheck.people', { count: view.withPeople })}</p>}
        {inAlbums > 0 && <p className="lx-hint lx-trash-people">{tr('lx.trashCheck.albums', { count: inAlbums })}</p>}
        <p className="lx-hint">{tr('lx.trashCheck.sub', { size: formatBytes(bytes, locale) })}</p>
        <CloudNote />
        <div className="lx-video-grid">
          {view.sample.map(id => {
            const p = view.byId.get(id);
            if (!p) return null;
            const kept = keep.has(id);
            return (
              <button
                key={id}
                type="button"
                className={kept ? 'lx-video-cell lx-trash-kept' : 'lx-video-cell'}
                aria-pressed={kept}
                aria-label={tr(kept ? 'lx.trashCheck.keptLabel' : 'lx.trashCheck.keepLabel')}
                onClick={() => toggle(id)}
              >
                <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
                {!kept && (hasPeople(p) || view.albums.has(id)) && (
                  <span className="lx-trash-badge" aria-hidden="true">{hasPeople(p) && <Icon name="faces" size={14} />}{view.albums.has(id) && <Icon name="folder" size={14} />}</span>
                )}
                {kept && <span className="lx-trash-keep">{tr('lx.trashCheck.kept')}</span>}
              </button>
            );
          })}
        </div>
        {keep.size > 0 && <p className="lx-hint">{tr('lx.trashCheck.keeping', { count: keep.size })}</p>}
        <div className="lx-decide-actions">
          <button className="lx-btn ghost" onClick={() => answer(false)}>{tr('lx.trashCheck.no')}</button>
          {going.length > 0
            ? <button className="lx-btn danger" onClick={() => answer(true)}>{tr('lx.trashCheck.yes', { count: going.length })}</button>
            : <button className="lx-btn primary" onClick={() => answer(true)}>{tr('lx.trashCheck.keepAll')}</button>}
        </div>
      </div>
    </div>,
    document.body
  );
}
