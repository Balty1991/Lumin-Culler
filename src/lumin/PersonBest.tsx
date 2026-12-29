import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { db } from '../core/db';
import { favoriteNativePhotosChecked } from '../core/nativeMediaLibrary';
import { intlTag } from '../i18n';
import { useStore, type PhotoView } from '../state/store';
import { useLayerA11y } from '../ui/useLayerA11y';
import { canBeBest, markBest, pickBest, readBest, SHORTLIST, type BestFact, type Mine } from './bestOf';
import { CollageButton } from './CollageSheet';
import { useTr } from './context';
import { photoTime } from './days';
import { portraitScore } from './faces';
import { Icon } from './icons';
import { useLx } from './lxStore';
import { readShapes } from './monthAlbumStore';
import { canMakePhoneAlbums, copyToPhoneAlbum } from './phoneAlbums';
import { Thumb } from './Thumb';

/**
 * lumin/PersonBest.tsx
 * „Cele mai bune cu Mia” pe pagina omului: alegerea vie (bestOf.ts) și foaia în care omul fixează sau scoate poze.
 */
export interface Best { picks: PhotoView[]; mine: Mine; mark: (id: string, as: 'pin' | 'out' | null) => void }

const NONE: ReadonlySet<string> = new Set();
const NO_FACTS: ReadonlyMap<string, BestFact> = new Map();

/** Fața lui din fiecare poză și amprenta pozei: o citire, doar pentru cele de pe lista scurtă. */
async function readFacts(name: string, ids: readonly string[]): Promise<ReadonlyMap<string, BestFact>> {
  const [shapes, rows] = await Promise.all([readShapes(ids), db.analyses.bulkGet([...ids]).catch(() => [])]);
  const out = new Map<string, BestFact>(shapes);
  const id = useStore.getState().persons.find(p => p.name === name)?.id;
  for (const a of rows) {
    const his = a?.faces?.find(f => id !== undefined && f.personId === id);
    if (a && his) out.set(a.photoId, { ar: 1, ...out.get(a.photoId), face: portraitScore(his, a.faces.map(f => f.box)) });
  }
  return out;
}

/** Se vede din prima cu ce e pe ecran; favoritele din telefon și verificarea din bază o așază imediat după. */
export function useBest(name: string, list: readonly PhotoView[]): Best {
  const [mine, setMine] = useState<Mine>(() => readBest(name));
  // Doi oameni uniți sau o listă nouă: ce a ales omul se recitește.
  useEffect(() => { setMine(readBest(name)); }, [name, list]);
  const [loved, setLoved] = useState(NONE);
  const [facts, setFacts] = useState(NO_FACTS);
  const able = useMemo(() => list.filter(canBeBest), [list]);
  useEffect(() => {
    let alive = true;
    const byUri = new Map(able.flatMap(p => (p.mediaUri ? [[p.mediaUri, p.id] as const] : [])));
    void favoriteNativePhotosChecked([...byUri.keys()]).then(l => { if (alive && l?.length) setLoved(new Set(l.map(u => byUri.get(u)!))); });
    return () => { alive = false; };
  }, [able.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const short = useMemo(() => pickBest(list, { ...mine, loved, max: SHORTLIST }), [list, mine, loved]);
  const key = short.map(p => p.id).join();
  useEffect(() => {
    if (!key) return;
    let alive = true;
    void readFacts(name, key.split(',')).then(f => { if (alive) setFacts(f); });
    return () => { alive = false; };
  }, [name, key]);
  const picks = useMemo(() => pickBest(short, { ...mine, loved, facts }), [short, mine, loved, facts]);
  return { picks, mine, mark: (id, as) => setMine(markBest(name, id, as)) };
}

/** Sub atâtea poze nu e o selecție; dacă omul a umblat la ea, rămâne la vedere ca să poată da înapoi. */
const MIN_BEST = 3;

export function PersonBest({ name, list, best }: { name: string; list: PhotoView[]; best: Best }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const [editing, setEditing] = useState(false);
  const { picks, mine } = best;
  if (picks.length < MIN_BEST && !mine.pin.length && !mine.out.length) return null;
  const title = tr('v40.om.best', { name });
  const day = (p: PhotoView) => new Date(photoTime(p)).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <section className="v40-chapter" aria-label={title}>
      <h2>{title}</h2>
      <p className="v41-best-say">{tr(picks.length ? 'v41.best.sub' : 'v41.best.none')}</p>
      {picks.length > 0 && (
        <div className="v40-days">
          {picks.map((p, i) => (
            <button key={p.id} onClick={() => useLx.getState().openViewer(picks.map(x => x.id), i)} aria-label={mine.pin.includes(p.id) ? `${day(p)} · ${tr('v41.best.pin')}` : day(p)}>
              <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
              {mine.pin.includes(p.id) && <span className="v41-pinned" aria-hidden="true"><Icon name="flag" size={16} /></span>}
            </button>
          ))}
        </div>
      )}
      <div className="v40-make">
        <button className="lx-btn ghost small" onClick={() => setEditing(true)}>{tr('v41.best.edit')}</button>
        <CollageButton className="lx-btn ghost small" photos={picks} title={name} subtitle="" />
        {canMakePhoneAlbums() && picks.length > 0 && <button className="lx-btn ghost small" onClick={() => void copyToPhoneAlbum(title, picks)}>{tr('v40.ask.album')}</button>}
      </div>
      {editing && <BestSheet title={title} list={list} best={best} day={day} onClose={() => setEditing(false)} />}
    </section>
  );
}

function BestSheet({ title, list, best: { picks, mine, mark }, day, onClose }: { title: string; list: PhotoView[]; best: Best; day: (p: PhotoView) => string; onClose: () => void }) {
  const tr = useTr();
  const ref = useLayerA11y<HTMLDivElement>();
  const grid = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState('');
  const out = useMemo(() => { const ids = new Set(mine.out); return list.filter(p => ids.has(p.id)); }, [list, mine]);
  // Butonul apăsat pleacă odată cu poza: focusul rămâne în foaie, nu se pierde sub ea.
  const act = (id: string, as: 'out' | null) => {
    mark(id, as);
    setSaid(tr(as ? 'v41.best.removed' : 'v41.best.back'));
    grid.current?.focus({ preventScroll: true });
  };
  return createPortal(
    <div ref={ref} className="lx lx-sheet-wrap rc" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="lx-sheet v40-sheet" onClick={e => e.stopPropagation()}>
        <header><h2>{title}</h2><button className="v40-round" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button></header>
        <p>{tr('v41.best.how')}</p>
        <div ref={grid} tabIndex={-1} className="v41-best-grid" role="group" aria-label={title}>
          {picks.map(p => {
            const on = mine.pin.includes(p.id);
            return (
              <div key={p.id} role="group" aria-label={day(p)}>
                <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
                <button className={on ? 'v41-pin on' : 'v41-pin'} aria-pressed={on} aria-label={`${tr('v41.best.pin')} · ${day(p)}`} onClick={() => mark(p.id, on ? null : 'pin')}>{on && <Icon name="check" size={16} />}{tr('v41.best.pin')}</button>
                <button className="v40-round" aria-label={`${tr('v41.best.remove')} · ${day(p)}`} onClick={() => act(p.id, 'out')}><Icon name="x" size={20} /></button>
              </div>
            );
          })}
        </div>
        {out.length > 0 && <>
          <h3>{tr('v41.best.outs')}</h3>
          <div className="v41-outs">
            {out.map(p => <button key={p.id} aria-label={`${tr('v41.best.putBack')} · ${day(p)}`} onClick={() => act(p.id, null)}><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /><Icon name="reset" size={20} /></button>)}
          </div>
        </>}
        <p className="sr-only" role="status">{said}</p>
      </div>
    </div>,
    document.body
  );
}
