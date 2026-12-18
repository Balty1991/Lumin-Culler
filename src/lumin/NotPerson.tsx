/**
 * lumin/NotPerson.tsx
 * „Nu e Angi” chiar unde vezi greșeala (cerut: „un buton să corectezi când greșește persoana,
 * să nu fii nevoit să te întorci în galerie”). Aceeași corectură ca în albumul persoanei:
 * numele pleacă de pe poza asta și de pe fețele care seamănă cu ea; opțional, spui cine e de fapt.
 */
import { useState } from 'react';
import { useStore } from '../state/store';
import { useLx } from './lxStore';
import { useTr } from './context';

export function NotPerson({ name, photoId, className }: { name: string; photoId: string; className?: string }) {
  const tr = useTr();
  const [busy, setBusy] = useState(false);
  const fix = async () => {
    const st = useStore.getState();
    const who = (await st.askPrompt(tr('lx.people.notHimAsk', { name }), '', { confirmLabel: tr('lx.people.notHim', { name })}));
    if (who === null) return;
    const newName = who.trim() || undefined;
    setBusy(true);
    try {
      const more = newName ? [] : await import('./faceIdentity').then(m => m.photosLikeRejected(name, [photoId])).catch(() => [] as string[]);
      await st.correctPersonFaces(name, [...new Set([photoId, ...more])], newName);
      useLx.getState().bumpFaces();
      st.setNotice(tr(newName ? 'lx.people.fixedAs' : 'lx.people.fixed', { name, other: newName ?? '' }));
    } finally { setBusy(false); }
  };
  return (
    <button type="button" className={className ?? 'lx-chip lx-notperson'} disabled={busy} onClick={() => void fix()}>
      {tr('lx.people.notHim', { name })}
    </button>
  );
}
