import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLxPhotos } from '../lumin/useLxPhotos';
import { useStore, type PhotoView, type PremiumReason } from '../state/store';
import type { PremiumPlan } from '../core/billing';
import { formatBytes } from '../core/freedSpace';
import { SUBSCRIPTIONS_URL } from '../core/storeListing';
import { intlTag, plural, t } from '../i18n';
import { decideRestIfAllowed, pilotCheckIds, pilotLibraryPlan, pilotRules } from '../lumin/autoSort';
import { albumMonth, openMonthAlbum, usePilotUi } from '../lumin/pilotUi';
import { NO_WEEK, readPilotDone, weekDoneLine, type PilotDone } from '../lumin/offerFit';
import { Icon, type IconName } from '../lumin/icons';
import { useLx } from '../lumin/lxStore';
import { FacePhoto } from '../lumin/FacePhoto';
import { readAutonomy, writeAutonomy } from '../lumin/twin';
import { LifetimeProof } from './LifetimeProof';
import { resumeFor } from './premiumResume';
import { ProThisMonth } from './ProThisMonth';
import { TrialReminderRow } from './TrialReminderRow';
import { TrialStatusLine } from './PremiumPanel';

/**
 * ui/ProMember.tsx
 * Ecranul Pro pentru cine a plătit. Imediat după cumpărare e un bun-venit care pornește funcțiile;
 * mai târziu, locul unde se vede ce a făcut Pro și de unde se gestionează abonamentul.
 *
 * Nimic nu pornește singur: Pilotul e un comutator apăsat de om. Lângă el scrie exact ce face acum
 * (dublurile, din prima zi) și ce mai lipsește ca să hotărască și pozele nesigure.
 */
const WELCOME_KEY = 'v38.pro.welcome';
/** Pus la apăsarea butonului de plată, ca bun-venitul să apară și când plata se confirmă mai târziu. */
export function markProWelcome(): void { try { localStorage.setItem(WELCOME_KEY, '1'); } catch { /* fără stocare */ } }
export function clearProWelcome(): void { try { localStorage.removeItem(WELCOME_KEY); } catch { /* fără stocare */ } }
function proWelcomePending(): boolean { try { return localStorage.getItem(WELCOME_KEY) === '1'; } catch { return false; } }

export function ProMember({ reason, hero, junk, junkBytes, plan, onClose, children }: {
  reason: PremiumReason | null; hero: PhotoView | null; junk: readonly PhotoView[]; junkBytes: number;
  plan: PremiumPlan | null; onClose: () => void; children?: ReactNode;
}) {
  const locale = useStore(s => s.locale);
  const setOpen = useStore(s => s.setPremiumOpen);
  const tr = (key: string, params?: Record<string, string | number>) => t(locale, key, params);
  // Citit o dată și șters: a doua deschidere e ecranul obișnuit de abonat.
  const [welcome] = useState(proWelcomePending);
  useEffect(clearProWelcome, []);
  const [autonomy, setAutonomy] = useState(() => readAutonomy());
  const autoOn = autonomy === 'all';
  /** Ce a făcut pe loc comutatorul: câte dubluri a scos la pornire (`null` = nepornit acum). */
  const [made, setMade] = useState<number | null>(null);
  const setAuto = (on: boolean) => {
    const a = on ? 'all' : 'sure';
    writeAutonomy(a); setAutonomy(a); setMade(null);
    if (on) void decideRestIfAllowed().then(setMade).catch(() => undefined);
  };
  const photos = useLxPhotos();
  /** Ce a hotărât Pilotul pentru el în ultimele 7 zile: primul lucru de pe ecran, ca să știe ce primește. */
  const [done, setDone] = useState<PilotDone>(NO_WEEK);
  useEffect(() => { let alive = true; void readPilotDone().then(d => { if (alive) setDone(d); }); return () => { alive = false; }; }, [photos]);
  const did = done.keep + done.drop;
  const pilot = useMemo(() => ({ rules: pilotRules(), toCheck: pilotCheckIds().length, plan: pilotLibraryPlan() }), [photos, autonomy]); // eslint-disable-line react-hooks/exhaustive-deps
  const month = useMemo(() => albumMonth(photos), [photos]);
  const needsChecks = pilot.rules.missing > 0 && pilot.toCheck > 0;
  const toDecide = pilot.plan.keep + pilot.plan.drop;
  const pilotNow = pilot.rules.ready ? tr(pilot.rules.keep.at === null ? 'v39.pro.pilot.onDrop' : pilot.rules.drop.at === null ? 'v39.pro.pilot.onKeep' : 'v39.pro.pilot.onBoth')
    : needsChecks ? tr(plural(pilot.rules.missing, 'v39.pro.pilot.onA.one', 'v39.pro.pilot.onA.other'), { count: pilot.rules.missing })
    : tr(pilot.rules.missing > 0 ? 'v39.pro.pilot.onAFew' : 'v39.pro.pilot.onANot');
  // Ca în Setări (TwinParts.tsx): altfel „încă te întreb” stătea lângă „Hotărăște acum 12 poze”.
  const pilotSub = !autoOn ? tr('v39.pro.pilot.off') : pilot.rules.life.at === null ? pilotNow : `${pilotNow} ${tr('v41.pro.pilot.life')}`;
  /**
   * CALEA INAPOI: cine lovea o poarta, platea si primea confirmarea... si atat; functia pentru care
   * tocmai platise trebuia cautata din nou in meniu. Vezi ui/premiumResume.ts.
   */
  // „Decid tot” și albumul au drumul lor mai jos: butonul principal chiar pornește ceva, nu doar închide ecranul.
  const resume = reason === 'acceptAll' ? null : resumeFor(reason);
  const go = (run: () => void) => { setOpen(false); run(); };
  const studio = () => useLx.getState().setTab('brain');
  const clean = () => useLx.getState().setTab('clean');
  const check = () => usePilotUi.getState().show('check');
  const album = () => openMonthAlbum(photos);
  const monthName = month && new Intl.DateTimeFormat(intlTag(locale), { month: 'long' }).format(month.at);

  const row = (icon: IconName, title: string, sub: string, action?: ReactNode, extra?: ReactNode) => (
    <div className="v38p-row">
      <i aria-hidden="true"><Icon name={icon} size={24} /></i>
      <span><b>{title}</b><small>{sub}</small>{extra}</span>
      {action}
    </div>
  );

  return (
    <div className="v38p-pro-scroll member">
      <header className={hero ? 'v38p-pro-hero' : 'v38p-pro-hero plain'}>
        {hero && <><FacePhoto photo={hero} full usable={.72} /><span className="v38p-shade" aria-hidden="true" /></>}
        <div className="v38p-top">
          <span className="v38p-topline">{tr('premium.title')}</span>
          <button className={hero ? 'v38p-round' : 'v38p-round plain'} onClick={onClose} aria-label={tr('detail.close')}><Icon name="x" size={22} /></button>
        </div>
        <div className="v38p-over">
          <h3 className="v38p-h1">{welcome ? tr('v38.pro.in.welcome') : did > 0 ? tr(plural(did, 'v41.offer.did.one', 'v41.offer.did.other'), { count: did }) : tr('premium.lead.active')}</h3>
          {welcome ? <p className="v38p-sub">{tr('v38.pro.in.welcomeSub')}</p>
            : did > 0 ? <p className="v38p-sub">{weekDoneLine(done, tr)}</p>
            // Spus pe față și când n-a avut ce face; după „Pune totul înapoi” sau lângă „Hotărăște acum” ar fi fals.
            : autoOn && done.read && !done.back && !toDecide && <p className="v38p-sub">{tr('v41.offer.didNone')}</p>}
        </div>
      </header>

      <TrialStatusLine plan={plan} />
      <TrialReminderRow />
      {!welcome && did > 0 && <button className="v38p-second" onClick={() => go(() => usePilotUi.getState().show('report', 'week'))}>{tr('v39.pro.pilot.see')}</button>}

      {resume
        ? <button className="v38p-cta" onClick={() => go(() => {
            resume.run(useStore.getState());
            if (resume.nav === 'albumCard') requestAnimationFrame(() => document.getElementById('rc-year-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
          })}>{tr(resume.labelKey)}</button>
        : needsChecks
          ? <button className="v38p-cta" onClick={() => go(check)}>{tr(plural(Math.min(pilot.rules.missing, pilot.toCheck), 'v39.pro.go.check.one', 'v39.pro.go.check.other'), { count: Math.min(pilot.rules.missing, pilot.toCheck) })}</button>
          : <button className="v38p-cta" onClick={() => go(album)}>{monthName ? tr('v39.pro.go.albumOf', { month: monthName }) : tr('v39.pro.go.album')}</button>}

      <section className="v38p-rows" aria-label={tr('v38.pro.in.functions')}>
        {row('book', tr('v39.pro.album.title'), tr('v39.pro.album.inSub'), <button className="v38p-mini-btn" onClick={() => go(album)}>{tr('v38.pro.in.open')}</button>)}
        {row('target', tr('v39.pro.pilot.name'), pilotSub,
          <button className="v38p-switch" role="switch" aria-checked={autoOn} aria-label={tr('v39.pro.pilot.turnOn')} onClick={() => setAuto(!autoOn)}><i /></button>,
          <>
            {made !== null && <small role="status">{made > 0 ? tr(plural(made, 'v39.pro.pilot.made.one', 'v39.pro.pilot.made.other'), { count: made }) : tr('v39.pro.pilot.madeNone')}</small>}
            {made !== null && made > 0 && <button className="v38p-link dark left" onClick={() => go(() => usePilotUi.getState().show('report'))}>{tr('v39.pro.pilot.see')}</button>}
            {needsChecks && (resume || autoOn) && <button className="v38p-link dark left" onClick={() => go(check)}>{tr('v39.pro.pilot.check')}</button>}
            {/* Confirmarea cu cifrele ei o cere chiar decideRestIfAllowed, aceeași ca în Galerie. */}
            {autoOn && toDecide > 0 && <button className="v38p-link dark left" onClick={() => go(() => void decideRestIfAllowed('library'))}>{tr(plural(toDecide, 'v39.pro.pilot.decide.one', 'v39.pro.pilot.decide.other'), { count: toDecide })}</button>}
          </>)}
        {row('broom', tr('v38.pro.vis.clean'), junk.length > 0
          ? tr(plural(junk.length, 'v39.pro.clean.in.one', 'v39.pro.clean.in.other'), { count: junk.length, size: formatBytes(junkBytes, locale) })
          : tr('v39.pro.clean.inNone'), junk.length > 0 && <button className="v38p-mini-btn" onClick={() => go(clean)}>{tr('v38.pro.in.open')}</button>)}
        {row('film', tr('v38.pro.in.create'), tr('v38.pro.in.createSub'), <button className="v38p-mini-btn" onClick={() => go(studio)}>{tr('v38.pro.in.open')}</button>)}
        {row('collage', tr('v39.pro.year.title'), tr('v39.pro.year.sub'), <button className="v38p-mini-btn" onClick={() => go(studio)}>{tr('v38.pro.in.open')}</button>)}
      </section>

      <ProThisMonth variant="panel" />
      {children}
      <LifetimeProof locale={locale} premium />
      {/* Anularea se face DOAR din Google Play: aplicatia n-are cum s-o faca in locul lui. */}
      <p className="v38p-note" role="status">{tr('premium.manage')}</p>
      <a className="v38p-link dark" href={SUBSCRIPTIONS_URL} target="_blank" rel="noreferrer">{tr('lx.trialEnd.manage')}</a>
    </div>
  );
}
