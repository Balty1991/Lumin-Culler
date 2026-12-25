/**
 * lumin/FaceCheck.tsx
 * „E Ada?” — verificare rapidă a fețelor numite de aplicație, cele mai nesigure întâi.
 * Da = fața devine reper (recunoașterea învață); Nu = iese din album și nu mai e pusă
 * la omul ăsta. Raportat de mai multe ori: „încă încurcă persoanele”.
 */
import { useEffect, useState } from 'react';
import { FaceThumb } from './FaceThumb';
import { plural } from '../i18n';
import { useStore } from '../state/store';
import { useTr } from './context';
import { useLx } from './lxStore';
import { confirmFace, unsureFaces, type UnsureFace } from './faceIdentity';
import { vibrate } from '../ui/haptics';

/**
 * Fața, mare și clară: întâi din miniatură, apoi din poza de 1440 px, la densitatea ecranului
 * (raportat cu captură: „ar merge niște miniaturi mai clare” — se decupa din miniatura de 256 px).
 */
function FaceCrop({ face }: { face: UnsureFace }) {
  return <FaceThumb key={`${face.photoId}:${face.faceIndex}`} photoId={face.photoId} box={face.box} size={208} sourceSize={1440} className="v40-face" />;
}

export function FaceCheckButton({ name }: { name: string }) {
  const tr = useTr();
  const [faces, setFaces] = useState<UnsureFace[] | null>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const faceVersion = useLx(s => s.faceVersion);
  useEffect(() => {
    let alive = true;
    void unsureFaces(name).then(f => { if (alive) setFaces(f); }).catch(() => {});
    return () => { alive = false; };
  }, [name, faceVersion]);
  if (!faces?.length && !open) return null;
  const face = faces?.[at];
  const next = () => {
    if (!faces || at + 1 >= faces.length) { setOpen(false); setAt(0); useLx.getState().bumpFaces(); return; }
    setAt(at + 1);
  };
  const answer = async (yes: boolean) => {
    if (!face || busy) return;
    setBusy(true);
    vibrate(8);
    try {
      if (yes) await confirmFace(face.photoId, face.faceIndex);
      else await useStore.getState().correctPersonFaces(name, [face.photoId]);
    } finally { setBusy(false); }
    next();
  };
  if (!open) {
    return (
      <button className="lx-row button" onClick={() => { setAt(0); setOpen(true); }}>
        <span><b>{tr('v40.check.title')}</b><small>{tr(plural(faces!.length, 'v40.check.sub.one', 'v40.check.sub'), { name, count: faces!.length })}</small></span>
        <span className="lx-chev" aria-hidden="true">›</span>
      </button>
    );
  }
  return (
    <section className="v40-who" aria-live="polite">
      {face ? (
        <>
          <FaceCrop face={face} />
          <h2>{tr('v40.who.is', { name })}</h2>
          <p>{at + 1} / {faces!.length}</p>
          <div className="v40-yesno">
            <button className="lx-btn ghost" disabled={busy} onClick={() => void answer(false)}>{tr('lx.faceCheck.no')}</button>
            <button className="lx-btn primary" disabled={busy} onClick={() => void answer(true)}>{tr('lx.faceCheck.yes')}</button>
          </div>
          <button className="v40-act" onClick={() => { setOpen(false); setAt(0); useLx.getState().bumpFaces(); }}>{tr('lx.faceCheck.later')}</button>
        </>
      ) : null}
    </section>
  );
}
