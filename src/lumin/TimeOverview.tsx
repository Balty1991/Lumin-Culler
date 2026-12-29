import { useEffect, useMemo, useRef, useState } from 'react';
import type { PhotoView } from '../state/store';
import { useStore } from '../state/store';
import { useTr } from './context';
import { Thumb } from './Thumb';
import { photoTime } from './days';
import { capitalizeFirst } from './format';
import { intlTag } from '../i18n';
import './v38-galerie.css';

/**
 * lumin/TimeOverview.tsx
 * Galeria văzută de departe: pe ani sau pe luni, fiecare cu o copertă și cifrele ei. Atingi anul →
 * lunile lui; atingi luna → pozele ei în perete. O singură trecere peste listă, memorată; cărțile se
 * montează pe tranșe (la zece ani de poze sunt peste o sută de luni).
 */
export type Scale = 'years' | 'months' | 'days' | 'all';

export interface TimeCard { start: number; count: number; kept: number; cover: PhotoView }

/** Coperta: întâi păstratele, apoi cele cu oameni, apoi scorul (raportat: „cea mai bună” era un fierbător). */
const rank = (p: PhotoView) => (p.status === 'selected' ? 4 : p.status === 'rejected' ? 0 : 2) + ((p.faceCount ?? 0) > 0 ? 1 : 0);
export function betterCover(a: PhotoView, b: PhotoView): boolean {
  const d = rank(a) - rank(b);
  return d > 0 || (d === 0 && (!!a.facesPending === !!b.facesPending ? a.aiScore > b.aiScore : !a.facesPending));
}

export function timeCards(list: readonly PhotoView[], by: 'years' | 'months'): TimeCard[] {
  const out = new Map<number, TimeCard>();
  for (const p of list) {
    const d = new Date(photoTime(p));
    const start = new Date(d.getFullYear(), by === 'years' ? 0 : d.getMonth(), 1).getTime();
    const c = out.get(start);
    if (!c) { out.set(start, { start, count: 1, kept: p.status === 'selected' ? 1 : 0, cover: p }); continue; }
    c.count++;
    if (p.status === 'selected') c.kept++;
    if (betterCover(p, c.cover)) c.cover = p;
  }
  return [...out.values()].sort((a, b) => b.start - a.start);
}

const PAGE = 24;

export function TimeOverview({ list, scale, focus, onPick }: {
  list: readonly PhotoView[];
  scale: 'years' | 'months';
  /** Luna (sau anul) de care vii: ecranul se deschide acolo, nu sus. */
  focus: number | null;
  onPick: (start: number) => void;
}) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const cards = useMemo(() => timeCards(list, scale), [list, scale]);
  // La luni, `focus` poate fi începutul unui an: prima carte de atunci încolo (listă descrescătoare).
  const target = useMemo(() => {
    if (focus === null) return -1;
    const year = new Date(focus).getFullYear();
    const exact = cards.findIndex(c => c.start === focus);
    return exact >= 0 ? exact : cards.findIndex(c => new Date(c.start).getFullYear() === year);
  }, [cards, focus]);
  const [shown, setShown] = useState(() => Math.max(PAGE, target + PAGE));
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (target <= 0) return;
    root.current?.querySelector(`[data-start="${cards[target]?.start}"]`)?.scrollIntoView({ block: 'center' });
    // Doar la deschidere: după aceea omul derulează singur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = end.current;
    if (!el || shown >= cards.length) return;
    if (typeof IntersectionObserver === 'undefined') { setShown(cards.length); return; }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) setShown(n => n + PAGE); }, { rootMargin: '800px' });
    io.observe(el);
    return () => io.disconnect();
  }, [shown, cards.length]);

  const card = (c: TimeCard, label: string) => (
    <button key={c.start} type="button" className="v38-time-card" data-start={c.start} onClick={() => onPick(c.start)}>
      <Thumb id={c.cover.id} lqip={c.cover.lqip} edits={c.cover.edits} />
      <span className="v38-time-text"><b>{label}</b><small>{tr('lx.wall.monthMeta', { count: c.count, kept: c.kept })}</small></span>
    </button>
  );
  const view = cards.slice(0, shown);
  const years = scale === 'years' ? [] : [...new Set(view.map(c => new Date(c.start).getFullYear()))];
  return (
    <div ref={root} className={`v38-time ${scale}`}>
      {scale === 'years'
        ? view.map(c => card(c, String(new Date(c.start).getFullYear())))
        : years.map(y => (
          <section key={y}>
            <h2>{y}</h2>
            <div>{view.filter(c => new Date(c.start).getFullYear() === y)
              .map(c => card(c, capitalizeFirst(new Date(c.start).toLocaleDateString(intlTag(locale), { month: 'long' }))))}</div>
          </section>
        ))}
      {shown < cards.length && <div ref={end} aria-hidden="true" style={{ height: 1 }} />}
    </div>
  );
}

/** „Ani · Luni · Zile · Toate”: la îndemâna degetului, deasupra barei de jos. */
export function ScaleBar({ scale, onScale }: { scale: Scale; onScale: (s: Scale) => void }) {
  const tr = useTr();
  return (
    <div className="v38-scale" role="group" aria-label={tr('v38.gal.scale.label')}>
      {(['years', 'months', 'days', 'all'] as Scale[]).map(s => (
        <button key={s} type="button" aria-pressed={scale === s} className={scale === s ? 'on' : ''} onClick={() => onScale(s)}>{tr(`v38.gal.scale.${s}`)}</button>
      ))}
    </div>
  );
}
