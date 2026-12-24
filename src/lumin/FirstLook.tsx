import './v38-pro.css';
import { useMemo, useState } from 'react';
import { useStore, type PhotoView } from '../state/store';
import { plural } from '../i18n';
import { formatBytes } from '../core/freedSpace';
import { useTr } from './context';
import { useLx } from './lxStore';
import { Icon } from './icons';
import { FacePhoto } from './FacePhoto';
import { Thumb } from './Thumb';
import { WhoIsThis } from './WhoIsThis';
import { personalWhy, useWhyContext } from './why';
import { firstLookOf, seriesEdge, type LookSeries } from './lookData';

/**
 * lumin/FirstLook.tsx
 * Finalul primei citiri: pozele omului, nu un raport. O serie de-a lui, cu cadrul pe care l-ar păstra
 * AI-ul mare pe ecran și motivul lui; celelalte cadre sunt dedesubt și se pot deschide, cu motivul
 * pentru care ar pleca. Nimic nu se hotărăște de aici: butonul duce la câteva alegeri de verificat.
 */
export function SeriesStrip({ series, shownId, onShow }: { series: LookSeries; shownId: string; onShow: (id: string) => void }) {
  const tr = useTr();
  const list = [series.best, ...series.others].slice(0, 5);
  return (
    <div className="v38p-frames" role="group" aria-label={tr('v38.pro.look.frames', { count: series.size })}>
      {list.map((p, i) => (
        <button key={p.id} className={i === 0 ? 'is-best' : 'is-out'} aria-pressed={p.id === shownId} onClick={() => onShow(p.id)}
          aria-label={`${tr(i === 0 ? 'v38.pro.look.keep' : series.drop.has(p.id) ? 'v38.pro.look.drop' : 'v38.pro.look.ask')}, ${i + 1}`}>
          <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
          {i === 0 && <i aria-hidden="true"><Icon name="check" size={16} /></i>}
        </button>
      ))}
    </div>
  );
}

/** Seria deschisă acum și cadrul privit; comună ecranului mare și cardului de pe Azi. */
export function useLook(photos: readonly PhotoView[]) {
  const data = useMemo(() => firstLookOf(photos), [photos]);
  const [index, setIndex] = useState(0);
  const [shownId, setShownId] = useState<string | null>(null);
  const series = data.series.length ? data.series[index % data.series.length] : null;
  const pool = series ? [series.best, ...series.others] : data.best;
  const shown = pool.find(p => p.id === shownId) ?? pool[0] ?? photos[0] ?? null;
  const next = () => { setIndex(i => i + 1); setShownId(null); };
  return { data, series, shown, show: setShownId, next, index: data.series.length ? index % data.series.length : 0 };
}

/** Două rânduri pe un telefon îngust: motivele în plus cad întregi, nu tăiate cu puncte. */
const REASON_CHARS = 84;
export function shortReason(text: string): string {
  if (text.length <= REASON_CHARS) return text;
  const at = text.lastIndexOf(',', REASON_CHARS);
  return at > 20 ? `${text.slice(0, at)}.` : text;
}

export function useLookReason(shown: PhotoView | null, series: LookSeries | null): { keep: boolean; verdict: string; reason: string } {
  const tr = useTr();
  const why = useWhyContext();
  if (!shown) return { keep: true, verdict: '', reason: '' };
  const keep = !series || shown.id === series.best.id;
  // Titlul spune deja „am ales una din serie”, iar verdictul e scris deasupra: aici rămâne doar motivul.
  const full = personalWhy(shown, keep && series ? { ...why, groupBest: undefined } : why, tr, keep ? null : series?.best);
  const cut = full.indexOf(': ');
  const own = cut > 0 && cut < 40 ? full.slice(cut + 2) : full;
  // Întâi ce o deosebește de celelalte cadre: motivul care e adevărat la toată seria nu spune de ce pe asta.
  const edge = keep && series ? seriesEdge(series.best, series.others) : null;
  const only = edge ? tr(edge.kind === 'eyes'
    ? (!edge.all ? shown.faceCount > 1 ? plural(edge.count, 'v40.test.edge.eyes.one', 'v40.test.edge.eyes') : plural(edge.count, 'v40.test.edge.eyes1.one', 'v40.test.edge.eyes1') : shown.faceCount > 1 ? 'v40.test.edge.eyesOnly' : 'v40.test.edge.eyesOnlyOne')
    : edge.all ? 'v40.test.edge.sharpOnly' : plural(edge.count, 'v40.test.edge.sharp.one', 'v40.test.edge.sharp'), { count: edge.count }) : '';
  const reason = only || shortReason(own);
  // Un cadru cu alți oameni nu e o dublură: AI-ul nu l-ar scoate singur, deci nici aici nu spune asta.
  const verdict = tr(keep ? 'v38.pro.look.keep' : series?.drop.has(shown.id) ? 'v38.pro.look.drop' : 'v38.pro.look.ask');
  return { keep, verdict, reason: reason.charAt(0).toUpperCase() + reason.slice(1) };
}

export function FirstLook({ photos, sampling, guessCount, onGuess, onClose }: {
  photos: readonly PhotoView[]; sampling: boolean; guessCount: number; onGuess: () => void; onClose: () => void;
}) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const premiumLocked = useStore(s => s.premiumLocked);
  const { data, series, shown, show, next, index } = useLook(photos);
  const { keep, verdict, reason } = useLookReason(shown, series);
  if (!shown) return null;
  const extras = data.extras.length;
  return (
    <div className="v38p-look">
      <div className="v38p-look-hero">
        <FacePhoto key={shown.id} photo={shown} full usable={.85} className="v38p-fade" />
        <span className="v38p-shade" aria-hidden="true" />
        <SeeBig ids={(series ? [series.best, ...series.others] : data.best).map(p => p.id)} id={shown.id} />
        <div className="v38p-top">
          <span className="v38p-topline">{tr(sampling ? 'lx.sample.eyebrow' : 'lx.work.done')}</span>
          <button className="v38p-round" onClick={onClose} aria-label={tr('lx.work.see')}><Icon name="x" size={22} /></button>
        </div>
        <div className="v38p-over">
          <div className="v38p-verdict-row">
            <span className={keep ? 'v38p-verdict' : 'v38p-verdict out'}>{verdict}</span>
            {data.series.length > 1 && (
              <button className="v38p-glass" onClick={next}>{tr('v38.pro.look.next', { index: index + 1, total: data.series.length })} <span aria-hidden="true">›</span></button>
            )}
          </div>
          {/* Titlul e descoperirea, iar motivul e sub ea: „Din 4 aproape la fel, am ales una”. */}
          <h2 className="v38p-h1">{series ? tr('v38.pro.look.title', { count: series.size }) : tr(plural(data.best.length, 'v38.pro.look.titleBest.one', 'v38.pro.look.titleBest.other'), { count: data.best.length })}</h2>
          <p className="v38p-sub" aria-live="polite">{reason}</p>
          {series
            ? <SeriesStrip series={series} shownId={shown.id} onShow={show} />
            : data.best.length > 1 && (
              <div className="v38p-frames">
                {data.best.map((p, i) => (
                  <button key={p.id} className="is-plain" aria-pressed={p.id === shown.id} aria-label={`${tr('v38.pro.look.keep')}, ${i + 1}`} onClick={() => show(p.id)}>
                    <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
                  </button>
                ))}
              </div>
            )}
          {extras > 0 && (
            <p className="v38p-fact">
              {data.bytes >= 1e6
                ? tr(plural(extras, 'v38.pro.look.extrasSize.one', 'v38.pro.look.extrasSize.other'), { count: extras, total: photos.length, size: formatBytes(data.bytes, locale).replace(' ', '\u00a0') })
                : tr(plural(extras, 'v38.pro.look.extras.one', 'v38.pro.look.extras.other'), { count: extras, total: photos.length })}{' '}
              {tr('v38.pro.look.safe')}
            </p>
          )}
          {guessCount > 0
            ? <button className="v38p-cta" onClick={onGuess}>{tr('v38.pro.look.guess', { count: guessCount })}</button>
            : <button className="v38p-cta" onClick={onClose}>{tr('lx.work.see')}</button>}
          {premiumLocked && <ProHintLink />}
        </div>
      </div>
      {/* „Cine e ea?”: fața văzută cel mai des, numită dintr-un cuvânt. Pe Azi era jos, nevăzut (raportat). */}
      <div className="v38p-look-who"><WhoIsThis /></div>
    </div>
  );
}

/** Atingerea pozei mari din „Prima privire” o deschide pe tot ecranul (poza zboară din locul ei). */
export function SeeBig({ ids, id }: { ids: readonly string[]; id: string }) {
  const tr = useTr();
  const list = ids.includes(id) ? [...ids] : [id, ...ids];
  return <button className="v40-hit" onClick={() => useLx.getState().openViewer(list, list.indexOf(id))} aria-label={tr('v38.azi.seePhoto')} />;
}

/** Drumul discret spre Pro din prima sesiune: un link, nicio fereastră deschisă singură. */
export function ProHintLink({ dark }: { dark?: boolean }) {
  const tr = useTr();
  return (
    <button className={dark ? 'v38p-link dark' : 'v38p-link'} onClick={() => useStore.getState().setPremiumOpen(true)}>
      {tr('v38.pro.look.free')} <u>{tr('v38.pro.look.seePro')}</u>
    </button>
  );
}
