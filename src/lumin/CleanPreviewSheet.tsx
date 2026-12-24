import { useLayerA11y } from '../ui/useLayerA11y';
import { usePersistentKeep } from './persistentKeep';
import { Icon } from './icons';
import { useId, useMemo } from 'react';
import { inAlbumIds } from './trashBreakdown';
import { createPortal } from 'react-dom';
import { formatBytes } from '../core/freedSpace';
import { useStore, type PhotoView } from '../state/store';
import { useTr } from './context';
import { CloudNote } from './CloudNote';
import { TrashReasonGrid } from './TrashReasonGrid';
import { useLx } from './lxStore';
import './v38-galerie.css';

/**
 * lumin/CleanPreviewSheet.tsx
 * Foaia de previzualizare a unei categorii de curățenie (etapa 0b — cerința
 * lui Claude, după plângerea lui Alin că pozele ajung în coș fără să știe
 * care sunt): atingerea unei plăci care șterge NU mai trimite direct la coș.
 * Întâi VEZI pozele categoriei — grilă de miniaturi, numărul și spațiul
 * total — și doar butonul „Mută în coș" de jos pornește ștergerea, prin
 * fluxul neschimbat al uneltei care a deschis foaia (poarta Premium →
 * trashPhotos cu dialogul Android → settleFreeCleanup, toate în apelant).
 * Închiderea foii (fundalul sau „Renunț") nu șterge nimic.
 * Tiparul e cel al foilor existente (BulkCleanSheet, VideoSheet):
 * portal + .lx-sheet-wrap (clic pe fundal = închide) + .lx-sheet,
 * cu acțiunile în .lx-decide-actions.
 */
export function CleanPreviewSheet({ title, eyebrow, note, list, busy = false, onClose, onSkip, onTrash }: {
  title: string;
  /** „Pasul 2 din 4”, când foaia face parte din drumul de curățenie. */
  eyebrow?: string;
  /** Un rând despre ce se întâmplă aici (de unde se scade curățenia). */
  note?: string;
  list: readonly PhotoView[];
  busy?: boolean;
  onClose: () => void;
  /** În drum: „Sari peste” trece la pasul următor, fără să șteargă; ✕ oprește drumul. */
  onSkip?: () => void;
  /**
   * Pozele care pleacă (fără cele păstrate). Foaia NU se închide singură: o închide apelantul
   * după ce fluxul s-a așezat, ca după poarta Pro omul să revină în aceeași foaie (val 9, Y1-6).
   * Lista goală = omul le-a păstrat pe toate; apelantul nu mută nimic.
   */
  onTrash: (goingIds: string[]) => void;
}) {
  const tr = useTr();
  const layerRef = useLayerA11y<HTMLDivElement>();
  // Foaia își numește dialogul după titlu (Muse val 11, K4-7).
  const titleId = useId();
  const locale = useStore(s => s.locale);
  // Motivele și „păstreaz-o”, ca în previzualizarea coșului (val 9, Y1-5).
  // Ținute pe disc la fiecare atingere (val 15, C-23): o aplicație omorâtă nu pierde cruțările.
  const { keep, toggle, forget } = usePersistentKeep(list.map(p => p.id));
  const going = list.filter(p => !keep.has(p.id));
  const size = going.reduce((s, p) => s + (p.sizeBytes ?? 0), 0);
  const collections = useStore(s => s.collections);
  const albums = useMemo(() => inAlbumIds(collections), [collections]);
  const inAlbums = going.filter(p => albums.has(p.id)).length;
  const close = () => { forget(); onClose(); };
  const act = () => {
    forget();
    // Atinsă = „asta rămâne”: decizia omului, ca un „Păstrez” din sortare (și AI-ul învață).
    const setStatus = useStore.getState().setStatus;
    for (const id of keep) if (list.some(p => p.id === id)) void setStatus(id, 'selected');
    onTrash(going.map(p => p.id));
  };
  return createPortal(
    <div ref={layerRef} className="lx lx-sheet-wrap rc" role="dialog" aria-labelledby={titleId} aria-modal="true" onClick={close}>
      <div className="lx-sheet v38-clean-sheet" onClick={e => e.stopPropagation()}>
        <header className="v38-sheet-head">
          <div>
            {eyebrow && <small>{eyebrow}</small>}
            <h2 id={titleId}>{title}</h2>
            <b>{tr('lx.bulk.count', { count: going.length, size: formatBytes(size, locale) })}</b>
          </div>
          {onSkip && <button type="button" className="v38-round" onClick={close} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>}
        </header>
        {list.length > 0 && <p className="lx-hint">{tr('v38.gal.clean.tapToKeep')}</p>}
        <TrashReasonGrid list={list} keep={keep} onToggleKeep={toggle} onOpen={i => useLx.getState().openViewer(list.map(x => x.id), i)} />
        {keep.size > 0 && <p className="lx-hint">{tr('lx.trashCheck.keeping', { count: keep.size })}</p>}
        {/* Pozele din albume ies și din albume: spus aici, fiindcă după foaia asta nu mai vine încă una. */}
        {inAlbums > 0 && <p className="lx-hint">{tr('lx.trashCheck.albums', { count: inAlbums })}</p>}
        <p className="lx-hint">{tr('lx.clean.safe')}</p>
        <CloudNote />
        {note && <p className="lx-hint">{note}</p>}
        <div className="lx-decide-actions">
          <button className="lx-btn ghost" disabled={busy} onClick={onSkip ? () => { forget(); onSkip(); } : close}>{tr(onSkip ? 'v38.gal.clean.skip' : 'lx.enhance.cancel')}</button>
          {going.length > 0 || !list.length
            ? <button className="lx-btn danger" disabled={!list.length || busy} onClick={act}><Icon name="trash" size={16} /> {tr('lx.bulk.go', { count: going.length })}</button>
            : <button className="lx-btn primary" disabled={busy} onClick={act}>{tr('lx.trashCheck.keepAll')}</button>}
        </div>
      </div>
    </div>,
    document.body
  );
}
