import { useEffect, useMemo, useState } from 'react';
import { settleFreeCleanup, useStore } from '../state/store';
import { isNativeMediaLibraryAvailable, listPhotosInFolder, readGalleryFolders } from '../core/nativeMediaLibrary';
import { formatBytes } from '../core/freedSpace';
import { useLxPhotos } from './useLxPhotos';
import { useLx } from './lxStore';
import { useTr } from './context';
import { Icon } from './icons';
import { CleanPreviewSheet } from './CleanPreviewSheet';
import { summarizeFolders, type FolderInfo, type FolderSummary } from './folderClean';

/**
 * lumin/FolderClean.tsx
 * „Curățenie pe dosare” în fila Curățenie: WhatsApp, descărcări, capturi și restul
 * dosarelor din galerie, cu cât se poate elibera din fiecare. „Vezi și alege” deschide
 * sortarea pe pozele dosarului; „Curăță dosarul” (Pro; gratuit intră la curățenia
 * lunii) le trimite pe toate în coșul galeriei, cu confirmarea Android.
 */
export function FolderClean() {
  const tr = useTr();
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const premiumLocked = useStore(s => s.premiumLocked);
  const importing = useStore(s => s.supervisorImporting);
  const [folders, setFolders] = useState<FolderInfo[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // „Curăță dosarul” arată întâi pozele care pleacă (val 9, Y1-4).
  const [preview, setPreview] = useState<FolderSummary | null>(null);

  useEffect(() => {
    if (!isNativeMediaLibraryAvailable()) return;
    let alive = true;
    void (async () => {
      const list = await readGalleryFolders();
      if (!list.granted) return;
      // Cele mai mari 12 dosare: listele lor (doar adrese, fără fișiere) se citesc pe rând.
      const top = [...list.folders].sort((a, b) => b.count - a.count).slice(0, 12);
      const out: FolderInfo[] = [];
      for (const f of top) {
        const r = await listPhotosInFolder(f.id).catch(() => null);
        out.push({ ...f, uris: r?.granted ? r.photos.map(p => p.uri) : [] });
      }
      if (alive) setFolders(out);
    })().catch(() => undefined);
    return () => { alive = false; };
  }, [importing]);

  const rows = useMemo(() => (folders ? summarizeFolders(folders, photos) : []), [folders, photos]);
  if (!rows.length) return null;

  const cleanIds = async (ids: string[], name: string, folderId: string, onSettled?: () => void) => {
    if (!ids.length) { onSettled?.(); return; }
    const st = useStore.getState();
    // Întâi oferta (dacă s-a folosit curățenia gratuită), apoi confirmarea: altfel omul
    // confirma ștergerea și abia apoi afla că nu se poate (auditul pe persoane).
    // Poarta deschisă lasă foaia deschisă sub panou (val 9, Y1-6).
    if (st.gatePremium('cleanup')) return;
    const ok = await st.askConfirm(tr('lx.folders.confirm', { count: ids.length, name }), { confirmLabel: tr('lx.folders.clean') });
    if (!ok) { settleFreeCleanup(0); onSettled?.(); return; }
    setBusy(folderId);
    try {
      const r = await st.trashPhotos(ids);
      settleFreeCleanup(r.cancelled ? 0 : r.deleted);
    } finally { setBusy(null); onSettled?.(); }
  };

  return (
    // Strâns într-un rând (raportat cu captură: lista de dosare era cât jumătate de ecran,
    // „aici am un haos”). Se deschide la atingere; sus, câte dosare și cât se poate elibera.
    <details>
      <summary>
        <Icon name="folder" size={20} />
        <span className="v40v-text">
          <b>{tr('lx.folders.title')}</b>
          <small>{tr('lx.folders.summary', { count: rows.length, size: formatBytes(rows.reduce((s, f) => s + (f.removable.length ? f.bytes : 0), 0), locale) })}</small>
        </span>
      </summary>
      {rows.map(f => {
        const unread = Math.max(0, f.inGallery - f.read);
        const some = f.removable.length > 0;
        const text = (
          <span className="v40v-text">
            <b>{f.name}</b>
            <small>{tr('lx.folders.count', { count: f.inGallery })}{some ? ` · ${tr('lx.folders.removable', { count: f.removable.length })}` : ''}{f.bytes > 0 ? ` · ${formatBytes(f.bytes, locale)}` : ''}</small>
          </span>
        );
        return (
          <div key={f.id} className="v40v-folder">
            {some
              ? <button type="button" className="v40v-row" aria-label={`${tr('lx.folders.review')}: ${f.name}`} onClick={() => useLx.getState().openSort(f.removable.map(p => p.id), f.name)}>{text}<i className="v40v-go" aria-hidden="true">›</i></button>
              : <div className="v40v-row is-still">{text}</div>}
            {some
              ? <button type="button" className="v40v-act" aria-label={`${tr('lx.folders.clean')}: ${f.name}`} disabled={busy !== null} onClick={() => setPreview(f)}>{tr('v40.viteza.folder.clean')}{premiumLocked && <b className="lx-pro">PRO</b>}</button>
              : unread > 0
                ? <button type="button" className="v40v-act" aria-label={`${tr('lx.folders.read', { count: unread })}: ${f.name}`} disabled={importing} onClick={() => void useStore.getState().importGalleryFolder(f.id)}>{tr('v40.viteza.folder.read', { count: unread })}</button>
                : <span className="v40v-act" role="img" aria-label={tr('v40.viteza.folder.ok')}><Icon name="check" size={20} /></span>}
          </div>
        );
      })}
      {preview && (
        <CleanPreviewSheet
          title={preview.name}
          list={preview.removable}
          busy={busy === preview.id}
          onClose={() => setPreview(null)}
          onTrash={ids => void cleanIds(ids, preview.name, preview.id, () => setPreview(null))}
        />
      )}
    </details>
  );
}
