import { useEffect, useState } from 'react';
import { useStore, type PhotoView } from '../state/store';
import { setRuleOff, type ReasonRule } from '../core/learning/reasons';
import { translateSceneTag } from '../core/sceneTagLabels';
import { baseLocale } from '../i18n';
import { useTr } from './context';
import { useLessons } from './learning';
import { useLx } from './lxStore';
import { readPortrait, ruleOff, type NextPattern, type Pattern, type Portrait as PortraitData } from './portrait';
import { Thumb } from './Thumb';

/**
 * lumin/Portrait.tsx
 * „Ce păstrezi” / „Ce lași”: gustul omului, spus prin pozele lui (tiparele vin din lumin/portrait.ts).
 * „Nu e așa” folosește drumurile care există: o regulă din motive se oprește, iar la restul se deschide sortarea cu
 * poze de același fel, ca alegerile lui să schimbe tiparul. O poză atinsă se deschide mare, unde se poate răzgândi.
 */
const big = (p: Pattern) => p.kind !== 'rule' && p.photos.length > 0;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Sub atâtea poze, o corectură prin sortare n-ar muta nimic. */
const MIN_MORE = 3;

export function Portrait({ photos }: { photos: PhotoView[] }) {
  const tr = useTr();
  const lessons = useLessons();
  const locale = useStore(s => s.locale);
  const strictness = useStore(s => s.cullingStrictness);
  const openSort = useLx(s => s.openSort);
  const [data, setData] = useState<PortraitData | null>(null);
  const [, redraw] = useState(0);

  // După ce s-a desenat ecranul, și o dată la mai multe schimbări la rând: citește jurnalul alegerilor și galeria.
  useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(() => void readPortrait(photos, strictness).then(p => { if (alive) setData(p); }).catch(() => {}), 200);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [photos, lessons, strictness]);

  if (!data) return null;
  const { keep, drop, next } = data;
  const tag = (k: string) => translateSceneTag(k, baseLocale(locale));
  const nameOf = (p: Pick<Pattern, 'kind' | 'key' | 'same'>) => p.kind === 'person' ? p.key : p.kind === 'subject' ? cap(tag(p.key))
    : p.kind === 'habit' ? tr('v41.gust.habit', { same: p.same }) : p.kind === 'rule' ? tr(`v41.rule.${p.key}`) : tr(`v41.gust.${p.key}`);

  const card = (p: Pattern, side: 'keep' | 'drop') => {
    // O regulă e un întrerupător: rând scurt, cu o singură poză mică.
    const name = nameOf(p), off = p.kind === 'rule' && ruleOff(p.key), shown = p.kind === 'rule' ? p.photos.slice(0, 1) : p.photos, pics = shown.length;
    const fact = p.kind === 'rule' ? (off ? tr('v41.gust.ruleOff') : `${tr(`v41.rule.${p.key}.sub`)} ${tr('v41.gust.said', { total: p.total })}`)
      : p.kind === 'habit' ? tr(`v41.gust.habit.${p.key}`, { total: p.total }) : tr(`v41.gust.${side}.fact`, { same: p.same, total: p.total });
    const fix = p.kind === 'rule' ? () => { setRuleOff(p.key as ReasonRule, !off); redraw(n => n + 1); }
      : p.more.length >= MIN_MORE ? () => openSort(p.more, tr('v41.gust.sort', { name })) : null;
    const no = tr(off ? 'v41.gust.ruleOn' : 'v40.alege.not.btn');
    return (
      <li key={p.id} className={`${big(p) ? 'v41-gust-card' : 'v41-gust-line'}${off ? ' off' : ''}`}>
        {pics > 0 && (
          <button className={`v41-gust-pics n${pics}`} aria-label={tr('v41.gust.see', { name })} onClick={() => useLx.getState().openViewer(p.photos.map(x => x.id))}>
            {shown.map(x => <Thumb key={x.id} id={x.id} lqip={x.lqip} edits={x.edits} />)}
          </button>
        )}
        <div><b>{name}</b><p>{fact}</p></div>
        {fix && <button className="v41-gust-no" aria-label={`${no}: ${name}`} onClick={fix}>{no}</button>}
      </li>
    );
  };
  const side = (list: Pattern[], key: 'keep' | 'drop') => {
    if (!list.length) return null;
    const pics = list.filter(big), lines = list.filter(p => !big(p));
    return (
      <section className={`v38-ai-block v41-gust ${key}`}>
        <h3>{tr(`v41.gust.${key}`)}</h3>
        {pics.length > 0 && <ul className={pics.length > 1 ? 'v41-gust-row' : 'v41-gust-row one'}>{pics.map(p => card(p, key))}</ul>}
        {lines.length > 0 && <ul className="v41-gust-lines">{lines.map(p => card(p, key))}</ul>}
      </section>
    );
  };
  const none = !keep.length && !drop.length;
  const ask = (n: NextPattern) => {
    const name = n.kind === 'person' ? n.key : tag(n.key);
    return (
      <button className="v41-gust-next" onClick={() => openSort(n.ids, tr('v41.gust.sort', { name }))}>
        <span className="pics" aria-hidden="true">{n.ids.slice(0, 3).map(id => <Thumb key={id} id={id} />)}</span>
        <span>{tr(`v41.gust.next.${n.kind}`, { left: n.left, name })} <u>{tr('v41.gust.next.go')}</u></span>
      </button>
    );
  };

  return (
    <>
      {side(keep, 'keep')}
      {side(drop, 'drop')}
      {(none || next) && (
        <section className="v38-ai-block v41-gust-more">
          {none && <h3>{tr('v41.gust.title')}</h3>}
          {none && !next && <p>{tr('v41.gust.none')}</p>}
          {next && ask(next)}
        </section>
      )}
    </>
  );
}
