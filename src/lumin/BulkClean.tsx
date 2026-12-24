import { useLayerA11y } from '../ui/useLayerA11y';
import { usePersistentKeep } from './persistentKeep';
import { Icon } from './icons';
import { CleanRow } from './CleanRow';
import { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { settleFreeCleanup, useStore, type PhotoView } from '../state/store';
import { formatBytes } from '../core/freedSpace';
import { isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { blurDefect, lowKeyWithLights } from '../core/qualityJudge';
import { useTr } from './context';
import { TrashReasonGrid } from './TrashReasonGrid';
import { useLx } from './lxStore';
import { photoTime } from './days';
import { useLxPhotos } from './useLxPhotos';

/**
 * lumin/BulkClean.tsx
 * Curățenie pe criterii: „capturile mai vechi de 3 luni”, „pozele neclare din
 * ultimul an”, „documentele de peste 6 luni”, „ce am pus la Nu azi”. Se vede
 * întâi ce pleacă (număr, spațiu, primele poze), apoi coșul galeriei — de unde
 * se pot recupera. Nimic păstrat de om nu intră.
 */
type Kind = 'screenshot' | 'blurry' | 'document' | 'rejected' | 'dark';
const KINDS: Kind[] = ['screenshot', 'blurry', 'dark', 'document', 'rejected'];
const AGES = [0, 1, 3, 6, 12] as const;
const MONTH = 30 * 86_400_000;

export function matchClean(p: PhotoView, kind: Kind, months: number, now = Date.now()): boolean {
  if (!p.mediaUri || p.status === 'selected') return false;
  if (months > 0 && photoTime(p) > now - months * MONTH) return false;
  switch (kind) {
    case 'screenshot': return p.aside === 'screenshot';
    case 'document': return p.aside === 'document';
    // Aceeași judecată ca motorul (core/qualityJudge.ts): un peisaj neted, noaptea sau un
    // subiect clar pe fundal topit nu ajung la coș ca „neclare”.
    case 'blurry': return !p.aside && p.personNames.length === 0 && p.subjectInFocus !== true && blurDefect(p);
    case 'rejected': return p.status === 'rejected';
    // Întunecată, nu noaptea cu luminile aprinse (orașul, focul de tabără, tortul cu lumânări).
    case 'dark': return !p.aside && p.personNames.length === 0 && p.exposure < 18 && !lowKeyWithLights(p);
  }
}

/**
 * „Spune ce să curăț”: o frază obișnuită → ce fel de poze și de când.
 * Fără AI online: cuvinte-cheie în română și engleză. Exemple:
 * „șterge capturile mai vechi de o lună”, „pozele mișcate și întunecate de anul trecut”.
 */
export function parseCleanCommand(text: string): { kinds: Kind[]; months: number | null } {
  const t = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const kinds: Kind[] = [];
  const add = (k: Kind, re: RegExp) => { if (re.test(t) && !kinds.includes(k)) kinds.push(k); };
  add('screenshot', /captur|screenshot|ecran/);
  add('blurry', /miscat|neclar|blur|ratat|tremurat/);
  add('dark', /intunecat|negre|intuneric|dark/);
  add('document', /document|bon|acte|chitant|factur|receipt/);
  add('rejected', /nu azi|respins|refuzat|rejected/);
  let months: number | null = null;
  const num = (w: string) => (/^\d+$/.test(w) ? Number(w) : /^(o|un|una|a)$/.test(w) ? 1 : /^(doua|doi)$/.test(w) ? 2 : /^trei$/.test(w) ? 3 : /^sase$/.test(w) ? 6 : 1);
  const m = /(?:mai vechi de|de peste|older than|peste)\s+(\w+)?\s*(zi|zile|saptaman|luni|luna|an|ani|day|week|month|year)/.exec(t);
  if (m) {
    const n = num(m[1] ?? '1');
    const u = m[2];
    months = /^an|year/.test(u) ? n * 12 : /saptaman|week/.test(u) ? Math.max(0, Math.round(n / 4)) : /^zi|day/.test(u) ? 0 : n;
  } else if (/anul trecut|last year/.test(t)) months = 12;
  else if (/(toate|oricand|all)/.test(t)) months = 0;
  return { kinds, months };
}

export function BulkCleanButton() {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  if (!isNativeMediaLibraryAvailable()) return null;
  return (
    <>
      <CleanRow icon="filter" title={tr('lx.bulk.open')} sub={tr('v40.viteza.bulk.sub')} onClick={() => setOpen(true)} />
      {open && <BulkCleanSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function BulkCleanSheet({ onClose }: { onClose: () => void }) {
  const tr = useTr();
  const layerRef = useLayerA11y<HTMLDivElement>();
  // Foaia își numește dialogul după titlu (Muse val 11, K4-7).
  const titleId = useId();
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const trashPhotos = useStore(s => s.trashPhotos);
  const [kinds, setKinds] = useState<Kind[]>(['screenshot']);
  const [months, setMonths] = useState<number>(3);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const [understood, setUnderstood] = useState<boolean | null>(null);
  const toggle = (k: Kind) => setKinds(v => (v.includes(k) ? (v.length > 1 ? v.filter(x => x !== k) : v) : [...v, k]));
  const apply = () => {
    const r = parseCleanCommand(said);
    if (r.kinds.length) setKinds(r.kinds);
    if (r.months !== null) setMonths(AGES.reduce((best, a) => (Math.abs(a - r.months!) < Math.abs(best - r.months!) ? a : best), AGES[0]));
    setUnderstood(r.kinds.length > 0);
  };
  const list = useMemo(() => photos.filter(p => kinds.some(k => matchClean(p, k, months))), [photos, kinds, months]);
  // Motivele și „păstreaz-o”, ca în celelalte foi (val 9, Y1-5). Alt criteriu = alt lot.
  // Ținute pe disc la fiecare atingere (val 15, C-23); alt criteriu = alt lot, cruțările lui revin.
  const { keep, toggle: toggleKeep, forget } = usePersistentKeep(list.map(p => p.id));
  const going = list.filter(p => !keep.has(p.id));
  const size = going.reduce((s, p) => s + (p.sizeBytes ?? 0), 0);
  const cancel = () => { forget(); onClose(); };
  const kindNames = kinds.map(k => tr(`lx.bulk.kind.${k}`)).join(', ');
  const go = async () => {
    const setStatus = useStore.getState().setStatus;
    for (const id of keep) if (list.some(p => p.id === id)) void setStatus(id, 'selected');
    forget();
    if (!going.length) { if (keep.size) onClose(); return; }
    // Numai poze de la „Nu păstrez”: gratuit, oricât, ca peste tot.
    const free = going.every(p => p.status === 'rejected' && !p.aside);
    if (!free && useStore.getState().gatePremium('cleanup')) return;
    setBusy(true);
    let used = 0;
    try {
      const r = await trashPhotos(going.map(p => p.id));
      used = r.cancelled ? 0 : r.deleted;
      onClose();
    } finally { setBusy(false); if (!free) settleFreeCleanup(used); }
  };
  return createPortal(
    <div ref={layerRef} className="lx lx-sheet-wrap rc" role="dialog" aria-labelledby={titleId} aria-modal="true" onClick={cancel}>
      <div className="lx-sheet" onClick={e => e.stopPropagation()}>
        <h2 id={titleId}>{tr('lx.bulk.title')}</h2>
        <form className="lx-say" onSubmit={e => { e.preventDefault(); apply(); }}>
          <input value={said} onChange={e => { setSaid(e.target.value); setUnderstood(null); }} placeholder={tr('lx.bulk.sayPlaceholder')} aria-label={tr('lx.bulk.sayPlaceholder')} />
          <button className="lx-btn primary small" type="submit" disabled={!said.trim()}>{tr('lx.bulk.sayGo')}</button>
        </form>
        {understood === false && <p className="lx-hint">{tr('lx.bulk.sayNo')}</p>}
        <p className="lx-hint">{tr('lx.bulk.what')}</p>
        <div className="lx-chips">
          {KINDS.map(k => <button key={k} className={kinds.includes(k) ? 'lx-chip-btn on' : 'lx-chip-btn'} onClick={() => toggle(k)}>{tr(`lx.bulk.kind.${k}`)}</button>)}
        </div>
        <p className="lx-hint">{tr('lx.bulk.older')}</p>
        <div className="lx-chips">
          {AGES.map(m => <button key={m} className={months === m ? 'lx-chip-btn on' : 'lx-chip-btn'} onClick={() => setMonths(m)}>{m === 0 ? tr('lx.bulk.any') : tr('lx.bulk.months', { count: m })}</button>)}
        </div>
        <b>{tr('lx.bulk.count', { count: going.length, size: formatBytes(size, locale) })}</b>
        <p className="lx-hint">{months > 0
          ? tr('lx.bulk.leavingOlder', { kinds: kindNames, age: tr('lx.bulk.months', { count: months }) })
          : tr('lx.bulk.leavingAny', { kinds: kindNames })}</p>
        {list.length > 0 && (
          <TrashReasonGrid list={list} keep={keep} onToggleKeep={toggleKeep} onOpen={i => useLx.getState().openViewer(list.map(x => x.id), i)} />
        )}
        {keep.size > 0 && <p className="lx-hint">{tr('lx.trashCheck.keeping', { count: keep.size })}</p>}
        <div className="lx-decide-actions">
          <button className="lx-btn ghost" onClick={cancel}>{tr('lx.enhance.cancel')}</button>
          {going.length > 0 || !list.length
            ? <button className="lx-btn danger" disabled={!list.length || busy} onClick={() => void go()}><Icon name="trash" size={16} /> {tr('lx.bulk.go', { count: going.length })}</button>
            : <button className="lx-btn primary" disabled={busy} onClick={() => void go()}>{tr('lx.trashCheck.keepAll')}</button>}
        </div>
        <p className="lx-hint">{tr('lx.clean.safe')}</p>
      </div>
    </div>,
    document.body
  );
}
