import { useFirstAlbumFree } from '../lumin/firstAlbum';
import { useMemo } from 'react';
import { useLxPhotos } from '../lumin/useLxPhotos';
import { useStore, type PhotoView, type PremiumReason } from '../state/store';
import { Icon } from '../lumin/icons';
import { Thumb } from '../lumin/Thumb';
import { firstLookOf } from '../lumin/lookData';
import { FacePhoto } from '../lumin/FacePhoto';
import { albumMonth, KID_STORY_READY } from '../lumin/pilotUi';
import { coverFrom } from '../lumin/todayPlan';
import { intlTag, plural, t } from '../i18n';
import '../lumin/v39-pilot.css';
import exampleA from '../assets/v38/exemplu-a.webp';
import exampleB from '../assets/v38/exemplu-b.webp';
import exampleC from '../assets/v38/exemplu-c.webp';
import exampleD from '../assets/v38/exemplu-d.webp';

/**
 * ui/ProVisuals.tsx
 * Cele patru lucruri pentru care se plătește, arătate pe pozele omului, în ordinea care i se potrivește: albumul lunii cu coperta lui,
 * dublura pe care o scoate singur Pilotul (cu motivul), ce pleacă într-o curățenie mare și colajul cu
 * și fără semnătură. Fiecare rând spune și ce e gratuit; seriile nu apar la curățenie, fiindcă sunt gratuite.
 */
const pic = (p: PhotoView | undefined) => p && <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />;

type Card = 'album' | 'auto' | 'cleanup' | 'create';
const FIRST: Partial<Record<PremiumReason, Card>> = { acceptAll: 'auto', album: 'album', film: 'create', cleanup: 'cleanup' };

export function ProVisuals({ reason, junk, checksLeft, kids }: { reason: PremiumReason | null; junk: readonly PhotoView[]; checksLeft: number; /** `null` = prea puține poze citite ca să știm. */ kids: boolean | null }) {
  const locale = useStore(s => s.locale);
  const photos = useLxPhotos();
  const firstFree = useFirstAlbumFree();
  const tr = (key: string, params?: Record<string, string | number>) => t(locale, key, params);
  const shots = useMemo(() => {
    const look = firstLookOf(photos);
    const kept = photos.filter(p => p.status === 'selected' && !p.aside).sort((a, b) => b.aiScore - a.aiScore);
    const real = photos.filter(p => !p.aside);
    const pool = kept.length >= 4 ? kept : real;
    return {
      series: look.series.find(x => x.drop.size > 0) ?? look.series[0] ?? null,
      month: albumMonth(photos),
      pool
    };
  }, [photos]);
  const fill = (i: number): PhotoView | undefined => shots.pool[i % Math.max(1, shots.pool.length)];
  const collage = (signed: boolean) => (
    <div className="v38p-mini-collage">
      {[0, 1, 2].map(i => <span key={i}>{pic(fill(i))}</span>)}
      {signed && <em>Cherrypic</em>}
    </div>
  );
  const month = shots.month;
  const pair = shots.series;
  const cards: Record<Card, JSX.Element> = {
    album: (
      <article key="album" className="v38p-vis">
        {month && <div aria-hidden="true"><AlbumCover month={month} /></div>}
        <h4>{tr('v39.pro.album.title')}</h4>
        <p>{tr('v39.pro.album.sub')}</p>
        {KID_STORY_READY && kids !== false && <p>{tr('v39.pro.kid')}</p>}
        <p className="v38p-cond">{tr(firstFree ? 'v39.pro.album.free' : 'v39.om.pro.used')}</p>
      </article>
    ),
    auto: (
      <article key="auto" className="v38p-vis">
        <div className="v38p-vis-art clean" aria-hidden="true">
          <span className="best">{pair ? pic(pair.best) : <img src={exampleA} alt="" />}<i><Icon name="check" size={16} /></i></span>
          {pair
            ? pair.others.slice(0, 3).map(p => <span key={p.id} className="out">{pic(p)}</span>)
            : [exampleB, exampleC, exampleD].map(src => <span key={src} className="out"><img src={src} alt="" /></span>)}
        </div>
        {!pair && <small className="v38p-vis-ex">{tr('v38.pro.fr.example')}</small>}
        <h4>{tr('v39.pro.pilot.title')}</h4>
        <p>{tr('v39.pro.pilot.sub')}</p>
        <p className="v38p-cond">{checksLeft > 0 ? tr(plural(checksLeft, 'v39.pro.pilot.cond.one', 'v39.pro.pilot.cond.other'), { count: checksLeft }) : tr('v39.pro.pilot.condDone')}</p>
      </article>
    ),
    cleanup: (
      <article key="cleanup" className="v38p-vis">
        {junk.length >= 4 && <div className="v39p-pages" aria-hidden="true">{junk.slice(0, 4).map(p => <span key={p.id}>{pic(p)}</span>)}</div>}
        <h4>{tr('v38.pro.vis.clean')}</h4>
        <p>{tr('v39.pro.clean.sub')}</p>
        <p className="v38p-cond">{junk.length > 0 ? tr(plural(junk.length, 'v39.pro.clean.now.one', 'v39.pro.clean.now.other'), { count: junk.length }) : tr('v39.pro.clean.none')}</p>
      </article>
    ),
    create: (
      <article key="create" className="v38p-vis">
        <div className="v38p-vis-art create" aria-hidden="true">
          <figure>{collage(true)}<figcaption>{tr('v38.pro.vis.free')}</figcaption></figure>
          <figure>{collage(false)}<figcaption>Pro</figcaption></figure>
          <figure><div className="v38p-mini-book">{[3, 4, 5, 6].map(i => <span key={i}>{pic(fill(i))}</span>)}</div><figcaption>{tr('v38.pro.vis.album')}</figcaption></figure>
        </div>
        <h4>{tr('v38.pro.in.create')}</h4>
        <p>{tr('v39.pro.create.sub')}</p>
      </article>
    )
  };
  // Cu copii în poze, întâi albumul și povestea lor; altfel, întâi ce face în locul omului în fiecare săptămână.
  const first = (reason && FIRST[reason]) || (kids ? 'album' : 'auto');
  const order: Card[] = [first, ...(['auto', 'album', 'cleanup', 'create'] as const).filter(c => c !== first)];
  return <section className="v38p-visuals" aria-label={tr('v38.pro.vis.title')}>{order.map(c => cards[c])}</section>;
}

/** Coperta albumului, pe o poză păstrată din luna aceea, și primele lui pagini. */
export function AlbumCover({ month }: { month: { at: number; photos: PhotoView[] } }) {
  const locale = useStore(s => s.locale);
  const cover = coverFrom(month.photos) ?? month.photos[0];
  const name = new Intl.DateTimeFormat(intlTag(locale), { month: 'long', year: 'numeric' }).format(month.at);
  const rest = month.photos.filter(p => p.id !== cover.id).sort((a, b) => b.aiScore - a.aiScore).slice(0, 4);
  return (
    <>
      <div className="v39p-cover"><FacePhoto photo={cover} full usable={.7} /><span className="v38p-shade" /><b>{name.charAt(0).toUpperCase() + name.slice(1)}</b></div>
      {rest.length === 4 && <div className="v39p-pages">{rest.map(p => <span key={p.id}>{pic(p)}</span>)}</div>}
    </>
  );
}
