import { useMemo } from 'react';
import { useStore, type PhotoView, type PremiumReason } from '../state/store';
import { Icon } from '../lumin/icons';
import { Thumb } from '../lumin/Thumb';
import { firstLookOf } from '../lumin/lookData';
import { t } from '../i18n';
import exampleA from '../assets/v38/exemplu-a.webp';
import exampleB from '../assets/v38/exemplu-b.webp';
import exampleC from '../assets/v38/exemplu-c.webp';
import exampleD from '../assets/v38/exemplu-d.webp';

/**
 * ui/ProVisuals.tsx
 * Cele trei lucruri pentru care se plătește, arătate pe pozele omului: seria care se golește, pozele
 * nesigure care trec singure la „Nu păstrez” (cele cu oameni nu) și colajul cu și fără semnătură.
 * Fără o serie de-a lui, seria-exemplu de la prima pornire, etichetată; fără poze nesigure, doar textul.
 */
const pic = (p: PhotoView | undefined) => p && <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />;

type Card = 'cleanup' | 'auto' | 'create';
const FIRST: Partial<Record<PremiumReason, Card>> = { acceptAll: 'auto', film: 'create', album: 'create' };

export function ProVisuals({ reason, unsureIds, autoCondition }: { reason: PremiumReason | null; unsureIds: readonly string[]; autoCondition: string | null }) {
  const locale = useStore(s => s.locale);
  const photos = useStore(s => s.photos);
  const tr = (key: string, params?: Record<string, string | number>) => t(locale, key, params);
  const shots = useMemo(() => {
    const look = firstLookOf(photos);
    const byId = new Map(photos.map(p => [p.id, p]));
    const kept = photos.filter(p => p.status === 'selected' && !p.aside).sort((a, b) => b.aiScore - a.aiScore);
    const real = photos.filter(p => !p.aside);
    const pool = kept.length >= 4 ? kept : real;
    return {
      series: look.series.find(x => x.drop.size > 0) ?? look.series[0] ?? null,
      unsure: unsureIds.slice(0, 3).map(id => byId.get(id)).filter((p): p is PhotoView => !!p),
      person: real.find(p => (p.faceCount ?? 0) > 0),
      pool
    };
  }, [photos, unsureIds]);
  const fill = (i: number): PhotoView | undefined => shots.pool[i % Math.max(1, shots.pool.length)];
  const collage = (signed: boolean) => (
    <div className="v38p-mini-collage">
      {[0, 1, 2].map(i => <span key={i}>{pic(fill(i))}</span>)}
      {signed && <em>Cherrypic</em>}
    </div>
  );
  const cards: Record<Card, JSX.Element> = {
    cleanup: (
      <article key="cleanup" className="v38p-vis">
        <div className="v38p-vis-art clean" aria-hidden="true">
          <span className="best">{shots.series ? pic(shots.series.best) : <img src={exampleA} alt="" />}<i><Icon name="check" size={16} /></i></span>
          {shots.series
            ? shots.series.others.slice(0, 3).map(p => <span key={p.id} className="out">{pic(p)}</span>)
            : [exampleB, exampleC, exampleD].map(src => <span key={src} className="out"><img src={src} alt="" /></span>)}
        </div>
        {!shots.series && <small className="v38p-vis-ex">{tr('v38.pro.fr.example')}</small>}
        <h4>{tr('v38.pro.vis.clean')}</h4>
        <p>{tr('v38.pro.vis.cleanSub')}</p>
      </article>
    ),
    auto: (
      <article key="auto" className="v38p-vis">
        {shots.unsure.length > 0 && <div className="v38p-vis-art auto" aria-hidden="true">
          <div className="pile">{shots.unsure.map((p, i) => <span key={p.id} className={`out n${i}`}>{pic(p)}</span>)}</div>
          <span className="arrow">→</span>
          <small>{tr('lx.notToday')}</small>
          {shots.person && <div className="mine"><span className="best">{pic(shots.person)}</span><small>{tr('v38.pro.vis.autoPeople')}</small></div>}
        </div>}
        <h4>{tr('premium.cp.pillar.pilot')}</h4>
        <p>{tr('v38.pro.vis.autoSub')}</p>
        {autoCondition && <p className="v38p-cond">{autoCondition}</p>}
      </article>
    ),
    create: (
      <article key="create" className="v38p-vis">
        <div className="v38p-vis-art create" aria-hidden="true">
          <figure>{collage(true)}<figcaption>{tr('v38.pro.vis.free')}</figcaption></figure>
          <figure>{collage(false)}<figcaption>Pro</figcaption></figure>
          <figure><div className="v38p-mini-book">{[3, 4, 5, 6].map(i => <span key={i}>{pic(fill(i))}</span>)}</div><figcaption>{tr('v38.pro.vis.album')}</figcaption></figure>
        </div>
        <h4>{tr('v38.pro.vis.create')}</h4>
        <p>{tr('v38.pro.vis.createSub')}</p>
      </article>
    )
  };
  const first = (reason && FIRST[reason]) || 'cleanup';
  const order: Card[] = [first, ...(['cleanup', 'auto', 'create'] as const).filter(c => c !== first)];
  return <section className="v38p-visuals" aria-label={tr('v38.pro.vis.title')}>{order.map(c => cards[c])}</section>;
}
