import { useEffect, useMemo, useState } from 'react';
import { intlTag } from '../i18n';
import { useStore, type PhotoView } from '../state/store';
import { CleanRow } from './CleanRow';
import { useTr } from './context';
import { photoTime } from './days';
import { capitalizeFirst, monthLabel } from './format';
import { doneByAi, type GalleryOrder, type OrderMonth, type OrderYear } from './galleryOrder';
import { Icon } from './icons';
import { useLx } from './lxStore';
import { monthQuestions } from './minuteBatch';
import { NO_WEEK, readPilotDone } from './offerFit';
import { usePilotUi } from './pilotUi';
import { Thumb } from './Thumb';
import './v41-ordine.css';

/**
 * lumin/OrderMap.tsx
 * Harta galeriei din „Ordine”: anii, iar în anul deschis lunile lui, fiecare cu poza ei. O lună în ordine e
 * întreagă și bifată; una deschisă e stinsă, cu numărul pozelor de ales pe ea, iar atingerea deschide chiar
 * întrebările ei. Un singur an deschis: zece ani de miniaturi deodată erau un perete, nu o privire.
 */
const YEARS = 4;

/** Întrebările lunii (cel mult un minut); restul se închide la final (pastMonth.ts). */
export function sortMonth(photos: readonly PhotoView[], start: number, locale: string): void {
  useLx.getState().openSort(monthQuestions(photos, start), monthLabel(start, locale), false, true, start);
}

export function OrderMap({ order, photos }: { order: GalleryOrder; photos: readonly PhotoView[] }) {
  const tr = useTr();
  const first = order.next && new Date(order.next.start).getFullYear();
  /** `undefined` = anul lunii care urmează (sau cel mai nou cu luni încheiate); `null` = omul le-a strâns pe toate. */
  const [picked, setPicked] = useState<number | null | undefined>(undefined);
  const [all, setAll] = useState(false);
  const { years } = order;
  if (years.reduce((n, y) => n + y.months.length, 0) < 2) return null;
  const open = picked === undefined ? first ?? (years.find(y => y.past > 0) ?? years[0]).year : picked;
  // Anul deschis se vede mereu, chiar dacă e mai vechi decât cei arătați.
  const shown = all ? years : years.filter((y, i) => i < YEARS || y.year === open);
  return (
    <section className="v41o-map">
      <h2>{tr('v41.order.months')}</h2>
      {shown.map(y => <YearRow key={y.year} y={y} photos={photos} open={y.year === open} sure={order.sure} onToggle={() => setPicked(y.year === open ? null : y.year)} />)}
      {shown.length < years.length && <button type="button" className="v41o-more" onClick={() => setAll(true)}>{tr('v41.order.years', { count: years.length })}</button>}
    </section>
  );
}

function YearRow({ y, photos, open, sure, onToggle }: { y: OrderYear; photos: readonly PhotoView[]; open: boolean; sure: boolean; onToggle: () => void }) {
  const tr = useTr();
  const ask = y.months.reduce((n, m) => n + m.ask, 0);
  const whole = sure && y.past > 0 && y.done === y.past;
  return (
    <div className={open ? 'v41o-year open' : 'v41o-year'}>
      <button type="button" aria-expanded={open} onClick={onToggle}>
        <b>{y.year}</b>
        <span>{whole ? tr('v41.order.yearDone') : sure && y.done > 0 ? tr('v41.order.yearSome', { done: y.done, count: y.past }) : ask > 0 ? tr('v41.order.ask', { count: ask }) : y.past === 0 ? tr('v41.order.state.now') : ''}</span>
        {whole && <Icon name="check" size={20} />}
        <i aria-hidden="true">›</i>
      </button>
      {open && <div className="v41o-months">{y.months.map(m => <MonthTile key={m.start} m={m} photos={photos} />)}</div>}
    </div>
  );
}

function MonthTile({ m, photos }: { m: OrderMonth; photos: readonly PhotoView[] }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const lx = useLx.getState();
  const name = capitalizeFirst(new Date(m.start).toLocaleDateString(intlTag(locale), { month: 'short' }).replace('.', ''));
  const said = m.state === 'open' ? tr('v41.order.ask', { count: m.ask }) : m.state === 'seen' ? '' : tr(`v41.order.state.${m.state}`);
  const go = () => {
    if (m.state === 'open') { sortMonth(photos, m.start, locale); return; }
    // Necitită: în Galerie, la „Cât e sortat”, stă butonul care o citește.
    if (m.state === 'unread' || m.state === 'part' || !m.cover) { lx.setTab('days'); lx.setGalleryView('months'); return; }
    const month = new Date(m.start), end = new Date(month.getFullYear(), month.getMonth() + 1, 1).getTime();
    const list = photos.filter(p => !p.aside && p.status !== 'rejected' && photoTime(p) >= m.start && photoTime(p) < end).map(p => p.id);
    if (list.length) lx.openViewer(list, Math.max(0, list.indexOf(m.cover.id)));
    else lx.openViewer([m.cover.id], 0);
  };
  return (
    <button type="button" className={`v41o-month ${m.state}`} onClick={go} aria-label={[monthLabel(m.start, locale), said].filter(Boolean).join(', ')}>
      <span className="v41o-pic" aria-hidden="true">
        {m.cover && <Thumb id={m.cover.id} lqip={m.cover.lqip} edits={m.cover.edits} />}
        {m.state === 'open' && <b>{m.ask}<small>{tr('v41.order.toChoose')}</small></b>}
        {(m.state === 'unread' || m.state === 'part') && <small>{said}</small>}
        {m.state === 'done' && <em><Icon name="check" size={16} /></em>}
      </span>
      <span aria-hidden="true">{name}</span>
    </button>
  );
}

/** Ce ține AI-ul în ordine singur: hotărârile lui, de văzut dintr-o atingere. Săptămâna asta Pilotul a hotărât ceva: raportul lui. */
export function KeptByAi({ photos }: { photos: readonly PhotoView[] }) {
  const tr = useTr();
  const [week, setWeek] = useState(NO_WEEK);
  useEffect(() => { let alive = true; void readPilotDone().then(w => { if (alive) setWeek(w); }); return () => { alive = false; }; }, [photos.length]);
  const ai = useMemo(() => doneByAi(photos), [photos]);
  if (ai.kept + ai.dropped === 0) return null;
  const pilot = week.keep + week.drop;
  return (
    <div className="v40v-list">
      <CleanRow icon="sparkle" title={tr('v41.order.ai', { count: ai.kept + ai.dropped })}
        sub={pilot > 0 ? tr('v41.order.aiWeek', { count: pilot }) : <span className="v41o-parts">{[ai.kept > 0 && tr('v41.order.aiKept', { count: ai.kept }), ai.dropped > 0 && tr('v41.order.aiOut', { count: ai.dropped }), ai.aside > 0 && tr('v41.order.aiAside', { count: ai.aside })].filter(Boolean).map(x => <span key={String(x)}>{x}</span>)}</span>}
        onClick={() => (pilot > 0 ? usePilotUi.getState().show('report', 'week') : useLx.getState().setTab('ai'))} />
    </div>
  );
}
