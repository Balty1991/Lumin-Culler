import { useEffect, useState } from 'react';
import { untrashNativePhotos } from '../core/nativeMediaLibrary';
import { clearLastTrash, onLastTrash, type LastTrash } from '../state/lastTrash';
import { useStore } from '../state/store';
import { useTr } from './context';
import { afterRestore } from './restored';

/**
 * lumin/UndoBar.tsx
 * După orice mutare în coș: „Am mutat N poze în coș · Anulează”, 30 de secunde.
 * Anularea le scoate din coșul galeriei (cu confirmarea Android), iar
 * Cherrypic le recitește.
 */
const SHOW_MS = 30_000;

export function UndoBar() {
  const tr = useTr();
  const [last, setLast] = useState<LastTrash | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => onLastTrash(setLast), []);
  useEffect(() => {
    if (!last) return;
    const timer = window.setTimeout(() => clearLastTrash(), SHOW_MS - (Date.now() - last.at));
    return () => window.clearTimeout(timer);
  }, [last]);
  if (!last) return null;
  const undo = async () => {
    setBusy(true);
    try {
      const r = await untrashNativePhotos(last.uris);
      if (r.cancelled) {
        // Refuzat în dialogul Android: pozele sunt tot în coș — omul află de unde le scoate.
        useStore.getState().setNotice(tr('lx.undo.stillInTrash') + ' ' + tr('lx.trash.restoreHint'));
      } else if (last.kind === 'video') {
        useStore.getState().setNotice(tr('lx.undo.doneVideos', { count: last.uris.length }));
        void afterRestore(last.uris, 'video');
      } else {
        useStore.getState().setNotice(tr('lx.undo.done', { count: last.uris.length }));
        void afterRestore(last.uris);
      }
    } catch {
      useStore.getState().setNotice(tr('lx.undo.failed'));
    } finally {
      setBusy(false);
      clearLastTrash();
    }
  };
  return (
    <div className="lx-undo" role="status">
      <span>{tr(last.kind === 'video' ? 'lx.undo.trashedVideos' : 'lx.undo.trashed', { count: last.uris.length })}</span>
      <button className="lx-link" disabled={busy} onClick={() => void undo()}>{tr('lx.undo.button')}</button>
    </div>
  );
}
