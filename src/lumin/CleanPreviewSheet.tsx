import { createPortal } from 'react-dom';
import { formatBytes } from '../core/freedSpace';
import { useStore, type PhotoView } from '../state/store';
import { useTr } from './context';
import { Thumb } from './Thumb';
import { useLx } from './lxStore';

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
export function CleanPreviewSheet({ title, list, busy = false, onClose, onTrash }: {
  title: string;
  list: readonly PhotoView[];
  busy?: boolean;
  onClose: () => void;
  onTrash: () => void;
}) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const size = list.reduce((s, p) => s + (p.sizeBytes ?? 0), 0);
  return createPortal(
    <div className="lx lx-sheet-wrap rc" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="lx-sheet" onClick={e => e.stopPropagation()}>
        <h2>{title}</h2>
        <b>{tr('lx.bulk.count', { count: list.length, size: formatBytes(size, locale) })}</b>
        <div className="lx-video-grid">
          {/* Fiecare poză se poate deschide mare înainte de ștergere (Muse val 8, Y5-2). */}
          {list.map((p, i) => (
            <button key={p.id} type="button" className="lx-video-cell" onClick={() => useLx.getState().openViewer(list.map(x => x.id), i)}>
              <Thumb id={p.id} lqip={p.lqip} edits={p.edits} sharp={false} />
            </button>
          ))}
        </div>
        <p className="lx-hint">{tr('lx.clean.safe')}</p>
        <div className="lx-decide-actions">
          <button className="lx-btn ghost" onClick={onClose}>{tr('lx.enhance.cancel')}</button>
          <button className="lx-btn danger" disabled={!list.length || busy} onClick={onTrash}>
            🗑 {tr('lx.bulk.go', { count: list.length })}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
