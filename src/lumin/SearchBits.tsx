import './v40-cauta.css';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { clipSearch, clipSearchReady } from '../core/clip/clipSearch';
import { isClipPlatform } from '../core/clip/clipEngine';
import { getLoadedPlaceIndex, loadPlaceIndex } from '../core/placeNames';
import { plural } from '../i18n';
import { useStore, type PhotoView } from '../state/store';
import { readBirthdays } from './birthdays';
import { cloudSearchText, readVerdicts } from './cloud';
import { useTr } from './context';
import { Icon } from './icons';
import { useLx } from './lxStore';
import { addVisual, asksSomething, find, hints, wantsVisual, warmSearch, without, type Found, type Part, type SearchContext } from './smartSearch';
import { Thumb } from './Thumb';

/**
 * lumin/SearchBits.tsx
 * Căutarea din Galerie: ce a înțeles (etichete care se scot cu o atingere), rezultatele și golul
 * care spune ce s-ar găsi altfel. Logica e în smartSearch.ts, aceeași cu a Asistentului.
 */
export interface GallerySearch {
  /** Null cât nu s-a cerut nimic de căutat (câmp gol, o literă). */
  found: Found | null;
  /** Căutarea după cum arată pozele încă lucrează. */
  busy: boolean;
  ctx: SearchContext;
}

export function useGallerySearch(photos: PhotoView[], query: string): GallerySearch {
  const locale = useStore(s => s.locale);
  const q = useDeferredValue(query);
  const active = !!query.trim();
  // Lista de localități (din aplicație) se citește la prima căutare; numele locurilor merg de atunci.
  const [places, setPlaces] = useState(() => !!getLoadedPlaceIndex());
  useEffect(() => {
    if (!active || places) return;
    let alive = true;
    void loadPlaceIndex().then(i => { if (alive && i) setPlaces(true); });
    return () => { alive = false; };
  }, [active, places]);
  // Și ce a văzut AI-ul online în poză, unde omul l-a folosit.
  const pool = useMemo(() => {
    const v = active ? readVerdicts() : {};
    return Object.keys(v).length ? photos.map(p => (v[p.id] ? { ...p, aiDescription: `${p.aiDescription ?? ''} ${cloudSearchText(p.id, v)}` } : p)) : photos;
  }, [photos, active]);
  const ctx = useMemo<SearchContext>(() => ({ locale, birthdays: active ? readBirthdays() : {} }), [locale, active]);
  // `places` în dependențe: aceeași cerere se reia când locurile au nume.
  const text = useMemo(() => {
    if (!q.trim()) return null;
    const f = find(q, pool, ctx);
    return asksSomething(f.u) ? f : null;
  }, [q, pool, ctx, places]); // eslint-disable-line react-hooks/exhaustive-deps
  const subject = text && wantsVisual(text) ? text.u.subject : '';
  const [visual, setVisual] = useState<{ q: string; ids: string[] } | null>(null);
  useEffect(() => {
    if (!subject) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      void clipSearch(subject).catch(() => [] as string[]).then(ids => { if (alive) setVisual({ q: subject, ids }); });
    }, 350);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [subject]);
  const found = useMemo(() => (text && subject && visual?.q === subject ? addVisual(text, visual.ids, pool) : text), [text, subject, visual, pool]);
  return { found, busy: !!subject && visual?.q !== subject, ctx };
}

/** Pregătește textele pozelor când omul atinge câmpul, pe bucăți: prima literă răspunde pe loc. */
export function warmGallerySearch(photos: readonly PhotoView[]): void {
  void loadPlaceIndex().then(() => warmSearch(photos));
}

const chipText = (p: Part, tr: ReturnType<typeof useTr>) => (p.not ? tr('v40.cauta.without', { what: p.label }) : p.label);

/** „Mia × · tort × · 2025 ×”: ce a înțeles; o atingere scoate partea aceea din cerere. */
export function Understood({ found, onQuery }: { found: Found; onQuery: (q: string) => void }) {
  const tr = useTr();
  if (!found.u.parts.length) return null;
  return (
    <div className="v40-parts" role="group" aria-label={tr('v40.cauta.understood')}>
      {found.u.parts.map((p, i) => (
        <button key={`${p.kind}-${p.label}-${i}`} className={`v40-part ${p.kind}${p.missing ? ' missing' : ''}`} onClick={() => onQuery(without(found.u, p))}
          aria-label={tr('v40.cauta.remove', { what: chipText(p, tr) })}>
          {p.kind === 'person' && <Icon name="faces" size={16} />}
          <span>{chipText(p, tr)}</span>
          <Icon name="x" size={14} />
        </button>
      ))}
    </div>
  );
}

/** Nimic găsit: de ce, și ce s-ar găsi fără o parte din cerere (numărat, cu poze). */
export function SearchNothing({ found, photos, ctx, query, onQuery, asked }: { /** În Asistent, cererea e deja titlul răspunsului. */ asked?: boolean; found: Found | null; photos: readonly PhotoView[]; ctx: SearchContext; query: string; onQuery: (q: string) => void }) {
  const tr = useTr();
  const list = useMemo(() => (found ? hints(found, photos, ctx) : []), [found, photos, ctx]);
  const [noEngine, setNoEngine] = useState(false);
  useEffect(() => { if (isClipPlatform()) void clipSearchReady().then(ok => setNoEngine(!ok)); }, []);
  const kin = found?.u.parts.find(p => p.kin);
  return (
    <div className="v40-none">
      <h2>{kin ? tr('v40.cauta.kin.title', { name: kin.label }) : asked ? tr(list.length ? 'v40.ask.noneAll' : 'v40.ask.none') : tr('lx.search.noneTitle', { query })}</h2>
      <p>{kin ? tr('v40.cauta.kin.sub') : list.length ? tr('v40.cauta.none.close') : tr('v40.cauta.none.sub')}</p>
      {kin && <button className="lx-btn primary v40-main" onClick={() => { useLx.getState().setTab('days'); useLx.getState().setGalleryView('people'); }}>{tr('v40.cauta.kin.go')}</button>}
      <HintRows list={list} onQuery={onQuery} />
      {noEngine && !kin && !list.length && <small>{tr('v40.cauta.none.engine')}</small>}
    </div>
  );
}

export function HintRows({ list, onQuery }: { list: ReturnType<typeof hints>; onQuery: (q: string) => void }) {
  const tr = useTr();
  if (!list.length) return null;
  return (
    <div className="v40-hints">
      {list.map(h => (
        <button key={h.query} onClick={() => onQuery(h.query)}>
          <span className="v40-hint-pics" aria-hidden="true">{h.photos.map(p => <Thumb key={p.id} id={p.id} lqip={p.lqip} edits={p.edits} />)}</span>
          <span className="v40-hint-text"><b>{h.query}</b><small>{tr(plural(h.count, 'v40.cauta.photos.one', 'v40.cauta.photos'), { count: h.count })}</small></span>
          <span aria-hidden="true">›</span>
        </button>
      ))}
    </div>
  );
}
