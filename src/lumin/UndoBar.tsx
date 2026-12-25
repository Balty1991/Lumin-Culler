import { useEffect, useState } from 'react';
import { untrashNativePhotos } from '../core/nativeMediaLibrary';
import { clearLastTrash, onLastTrash, type LastTrash } from '../state/lastTrash';
import { useStore } from '../state/store';
import { useTr } from './context';
import { useLx } from './lxStore';
import { afterRestore } from './restored';

/**
 * lumin/UndoBar.tsx
 * După orice mutare în coș: „Am mutat N poze în coș · Anulează”, un singur mesaj, 7 secunde sau până schimbi
 * ecranul (raportat cu filmare: întâi un mesaj lat, apoi bara asta, peste galerie mai bine de 20 de secunde).
 * Pe urmă pozele rămân în Curățenie, la „Șterse recent”, 30 de zile.
 * Anularea le scoate din coșul galeriei (cu confirmarea Android), iar
 * Cherrypic le recitește.
 */
const SHOW_MS = 7_000;
/** Ștergerea însăși închide foi și mută poza: ce se schimbă imediat după ea nu e „am plecat de aici”. */
const SETTLE_MS = 1_200;
const place = () => { const s = useLx.getState(); return [s.tab, s.galleryView, s.openDay, !!s.sortIds, !!s.viewer, !!s.story, s.monthAlbum, s.kidStory].join('|'); };

/** Bara e pe ecran: mesajele obișnuite așteaptă, iar cel al aceleiași ștergeri nu se mai arată deloc. */
export function useUndoShown(): LastTrash | null {
  const [last, setLast] = useState<LastTrash | null>(null);
  useEffect(() => onLastTrash(setLast), []);
  return last;
}

export function UndoBar() {
  const tr = useTr();
  const last = useUndoShown();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!last) return;
    // Cât Android întreabă de anulare, bara stă; altfel dispărea sub fereastra lui.
    if (busy) return;
    const timer = window.setTimeout(() => clearLastTrash(), Math.max(0, SHOW_MS - (Date.now() - last.at)));
    let at = place();
    const stop = useLx.subscribe(() => {
      const now = place();
      if (now === at) return;
      at = now;
      if (Date.now() - last.at > SETTLE_MS) clearLastTrash();
    });
    return () => { window.clearTimeout(timer); stop(); };
  }, [last, busy]);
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
    <div className="lx-toast v402-undo" role="status">
      <span>{tr(last.uris.length === 1 ? (last.kind === 'video' ? 'v402.undo.video' : 'v402.undo.photo') : last.kind === 'video' ? 'lx.undo.trashedVideos' : 'v402.undo.photos', { count: last.uris.length })}{last.extra ? `. ${last.extra}` : ''}</span>
      <button disabled={busy} onClick={() => void undo()}>{tr('lx.undo.button')}</button>
    </div>
  );
}
