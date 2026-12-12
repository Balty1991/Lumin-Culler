import { useMemo, useState } from 'react';
import { useLxPhotos } from './useLxPhotos';
import { findBlurryCleanups } from '../core/blurryClean';
import { formatBytes } from '../core/freedSpace';
import { isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { settleFreeCleanup, useStore } from '../state/store';
import { useTr } from './context';

/**
 * lumin/BlurryClean.tsx
 * „Poze neclare": propune cadrele ratate clar (mult sub linia de defect a
 * aplicației) care au un frate mai clar în aceeași serie — selecția și toate
 * protecțiile sunt în core/blurryClean.ts. Ca la celelalte unelte: se vede
 * întâi ce pleacă, ștergerea trece prin confirmarea Android și ajunge în
 * coșul galeriei (restaurabil 30 de zile). Nu șterge nimic singură.
 */
export function BlurryClean() {
  const tr = useTr();
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const trashPhotos = useStore(s => s.trashPhotos);
  const [busy, setBusy] = useState(false);

  const proposals = useMemo(() => findBlurryCleanups(photos), [photos]);

  if (!isNativeMediaLibraryAvailable()) return null;
  if (!proposals.length) return null;

  const size = proposals.reduce((s, p) => s + p.sizeBytes, 0);
  const go = async () => {
    if (useStore.getState().gatePremium('cleanup')) return;
    setBusy(true);
    let used = false;
    try {
      const r = await trashPhotos(proposals.map(p => p.id));
      used = !r.cancelled && r.deleted > 0;
    } finally { setBusy(false); settleFreeCleanup(used); }
  };

  return (
    <section className="lx-section">
      {/* Redesign C+D, etapa 0 (P4): unealta e o PLACĂ (.rc-tile) — placa
          întreagă e butonul și face exact ce făcea butonul rândului: același
          go(), aceeași poartă Premium, același coș prin dialogul Android.
          Cifra mare e numărul de propuneri; explicația rândului rămâne
          subtextul plăcii. Titlul rândului a devenit eticheta plăcii. */}
      <div className="rc-tiles">
        <button type="button" className="rc-tile" disabled={busy} onClick={() => void go()}>
          <span className="rc-num">{proposals.length}</span>
          <span className="rc-lab">{tr('lx.blurry.title')}</span>
          <span className="rc-sub">{tr('lx.blurry.detail', { size: formatBytes(size, locale) })}</span>
        </button>
      </div>
      <p className="lx-hint">{tr('lx.clean.safe')}</p>
    </section>
  );
}
