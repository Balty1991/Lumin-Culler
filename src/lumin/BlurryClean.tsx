import { useMemo, useState } from 'react';
import { useLxPhotos } from './useLxPhotos';
import { findBlurryCleanups } from '../core/blurryClean';
import { formatBytes } from '../core/freedSpace';
import { isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { settleFreeCleanup, useStore, type PhotoView } from '../state/store';
import { useTr } from './context';
import { CleanPreviewSheet } from './CleanPreviewSheet';

/**
 * lumin/BlurryClean.tsx
 * „Poze neclare": propune cadrele ratate clar (mult sub linia de defect a
 * aplicației) care au un frate mai clar în aceeași serie — selecția și toate
 * protecțiile sunt în core/blurryClean.ts. Ca la celelalte unelte: se vede
 * întâi ce pleacă, ștergerea trece prin confirmarea Android și ajunge în
 * coșul galeriei (restaurabil 30 de zile). Nu șterge nimic singură.
 * Etapa 0b: placa nu mai cheamă go() direct — deschide foaia de
 * previzualizare (CleanPreviewSheet) cu cadrele propuse, iar butonul
 * „Mută în coș" din foaie cheamă același go(), neschimbat.
 */
export function BlurryClean() {
  const tr = useTr();
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const trashPhotos = useStore(s => s.trashPhotos);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  const proposals = useMemo(() => findBlurryCleanups(photos), [photos]);
  // Pozele întregi ale propunerilor, pentru grila din foaia de previzualizare
  // (propunerile din core au doar id + mărime).
  const proposalPhotos = useMemo(() => {
    const byId = new Map(photos.map(p => [p.id, p]));
    return proposals.map(p => byId.get(p.id)).filter((p): p is PhotoView => !!p);
  }, [photos, proposals]);

  if (!isNativeMediaLibraryAvailable()) return null;
  if (!proposals.length) return null;

  const size = proposals.reduce((s, p) => s + p.sizeBytes, 0);
  // Poarta deschisă lasă foaia deschisă sub panou (val 9, Y1-6).
  const go = async (ids: string[], onSettled?: () => void) => {
    if (!ids.length) { onSettled?.(); return; }
    if (useStore.getState().gatePremium('cleanup')) return;
    setBusy(true);
    let used = false;
    try {
      const r = await trashPhotos(ids);
      used = !r.cancelled && r.deleted > 0;
    } finally { setBusy(false); settleFreeCleanup(used); onSettled?.(); }
  };

  return (
    <section className="lx-section">
      {/* Redesign C+D, etapa 0 (P4): unealta e o PLACĂ (.rc-tile), cifra mare
          e numărul de propuneri, explicația rândului e subtextul plăcii.
          Etapa 0b: placa deschide previzualizarea, nu mai șterge direct —
          ștergerea pornește doar de la butonul „Mută în coș" din foaie,
          prin același go(). */}
      <div className="rc-tiles">
        <button type="button" className="rc-tile" disabled={busy} onClick={() => setOpen(true)}>
          <span className="rc-num">{proposals.length}</span>
          <span className="rc-lab">{tr('lx.blurry.title')}</span>
          <span className="rc-sub">{tr('lx.blurry.detail', { size: formatBytes(size, locale) })}</span>
        </button>
      </div>
      {open && (
        <CleanPreviewSheet
          title={tr('lx.blurry.title')}
          list={proposalPhotos}
          busy={busy}
          onClose={() => setOpen(false)}
          onTrash={ids => void go(ids, () => setOpen(false))}
        />
      )}
      <p className="lx-hint">{tr('lx.clean.safe')}</p>
    </section>
  );
}
