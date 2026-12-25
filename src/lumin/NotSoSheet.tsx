import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLayerA11y } from '../ui/useLayerA11y';
import { useStore, type PhotoView } from '../state/store';
import { useTr } from './context';
import { Icon } from './icons';
import { usePersonFix } from './NotPerson';
import { claimsOf, countFix, fixClaim, leanOf, undoFix, type Claim } from './notSoFix';
import { membersOf } from './seriesIndex';
import './v40-alege.css';

/**
 * lumin/NotSoSheet.tsx
 * „Nu e așa?”: ce a spus AI-ul despre poza asta, rând cu rând, fiecare cu „Nu e așa”. Corectat pe loc, cu „Anulează”.
 * Rândul „e bună / nu e bună” e hotărârea obișnuită a omului (`onVerdict`), deci învață ca orice alegere.
 */
export function NotSoSheet({ photo, sentence, onVerdict, onFixed, onClose }: {
  photo: PhotoView;
  /** Motivul întreg, cum l-a scris AI-ul: de aici se ia ce a afirmat. */
  sentence: string;
  onVerdict: (keep: boolean) => void;
  onFixed?: (id: string) => void;
  onClose: () => void;
}) {
  const tr = useTr();
  const layer = useLayerA11y<HTMLDivElement>();
  const photos = useStore(s => s.photos);
  const fixPerson = usePersonFix();
  // Ținute de la deschidere: rândul corectat rămâne la vedere, cu „Anulează”, chiar dacă AI-ul nu-l mai spune.
  const [claims] = useState<Claim[]>(() => claimsOf({ ...photo, sentence }, photo.groupId ? membersOf(photos, photo.groupId).length : 0, tr));
  const [people] = useState(() => [...new Set(photo.personNames)]);
  const [lean] = useState(() => leanOf(photo));
  const [done, setDone] = useState<ReadonlyMap<string, Awaited<ReturnType<typeof fixClaim>>>>(new Map());
  const [busy, setBusy] = useState(false);
  const last = useMemo(() => [...done.keys()].pop(), [done]);

  const run = async (work: () => Promise<void>) => { if (busy) return; setBusy(true); try { await work(); } finally { setBusy(false); } };
  const fix = (kind: Claim['kind']) => run(async () => {
    const before = await fixClaim(photo.id, kind);
    if (!before) return;
    setDone(m => new Map(m).set(kind, before));
    onFixed?.(photo.id);
  });
  // Doar ultima se anulează: starea de dinainte e a ei.
  const undo = (kind: string) => run(async () => {
    const before = done.get(kind);
    if (!before) return;
    await undoFix(photo.id, before);
    setDone(m => { const n = new Map(m); n.delete(kind); return n; });
    onFixed?.(photo.id);
  });
  const person = (name: string) => run(async () => { if (await fixPerson(name, photo.id)) { countFix('person'); setDone(m => new Map(m).set(`om:${name}`, null)); onFixed?.(photo.id); } });
  const verdict = (keep: boolean) => { countFix(keep ? 'keep' : 'drop'); onVerdict(keep); onClose(); };

  const row = (key: string, text: string, act: () => void) => (
    <li key={key} className={done.has(key) ? 'done' : undefined}>
      <span>{text}</span>
      {done.has(key)
        ? done.get(key) && last === key ? <button type="button" disabled={busy} onClick={() => void undo(key)}>{tr('v40.alege.not.undo')}</button> : <em>{tr('v40.alege.not.fixed')}</em>
        : <button type="button" disabled={busy} onClick={act} aria-label={`${tr('v40.alege.not.btn')}: ${text}`}>{tr('v40.alege.not.btn')}</button>}
    </li>
  );
  return createPortal(
    <div ref={layer} className="lx lx-sheet-wrap rc v40-not" role="dialog" aria-modal="true" aria-label={tr('v40.alege.not.title')} onClick={onClose}>
      <div className="lx-sheet" onClick={e => e.stopPropagation()}>
        <header>
          <h2>{tr('v40.alege.not.title')}</h2>
          <button type="button" className="v40-not-x" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
        </header>
        {claims.length + people.length === 0 && <p>{tr('v40.alege.not.none')}</p>}
        <ul>
          {claims.map(c => row(c.kind, c.text, () => void fix(c.kind)))}
          {people.map(n => row(`om:${n}`, tr('v40.alege.claim.person', { name: n }), () => void person(n)))}
        </ul>
        <div className="v40-not-verdict">
          {lean !== 'keep' && <button type="button" disabled={busy} onClick={() => verdict(true)}>{tr('v40.alege.not.good')}</button>}
          {lean !== 'drop' && <button type="button" disabled={busy} onClick={() => verdict(false)}>{tr('v40.alege.not.bad')}</button>}
        </div>
        {claims.length > 0 && <small role="status">{tr('v40.alege.not.only')}</small>}
      </div>
    </div>,
    document.body
  );
}
