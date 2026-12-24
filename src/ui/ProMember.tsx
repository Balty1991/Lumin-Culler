import { useEffect, useState, type ReactNode } from 'react';
import { useStore, type PhotoView, type PremiumReason } from '../state/store';
import type { PremiumPlan } from '../core/billing';
import { formatBytes } from '../core/freedSpace';
import { SUBSCRIPTIONS_URL } from '../core/storeListing';
import { intlTag, t } from '../i18n';
import { decideRestIfAllowed } from '../lumin/autoSort';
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
 * Nimic nu pornește singur: „Decid tot” e un comutator apăsat de om, iar frâna lui de siguranță
 * (câte refuzuri verificate mai lipsesc) e scrisă lângă el.
 */
const WELCOME_KEY = 'v38.pro.welcome';
/** Pus la apăsarea butonului de plată, ca bun-venitul să apară și când plata se confirmă mai târziu. */
export function markProWelcome(): void { try { localStorage.setItem(WELCOME_KEY, '1'); } catch { /* fără stocare */ } }
export function clearProWelcome(): void { try { localStorage.removeItem(WELCOME_KEY); } catch { /* fără stocare */ } }
function proWelcomePending(): boolean { try { return localStorage.getItem(WELCOME_KEY) === '1'; } catch { return false; } }

export function ProMember({ reason, hero, junk, unsureCount, autoCondition, plan, onClose, children }: {
  reason: PremiumReason | null; hero: PhotoView | null; junk: { count: number; bytes: number };
  unsureCount: number; autoCondition: string | null; plan: PremiumPlan | null; onClose: () => void; children?: ReactNode;
}) {
  const locale = useStore(s => s.locale);
  const setOpen = useStore(s => s.setPremiumOpen);
  const tr = (key: string, params?: Record<string, string | number>) => t(locale, key, params);
  // Citit o dată și șters: a doua deschidere e ecranul obișnuit de abonat.
  const [welcome] = useState(proWelcomePending);
  useEffect(clearProWelcome, []);
  const [autonomy, setAutonomy] = useState(() => readAutonomy());
  const autoOn = autonomy === 'all';
  const setAuto = (on: boolean) => { const a = on ? 'all' : 'sure'; writeAutonomy(a); setAutonomy(a); };
  /**
   * CALEA INAPOI: cine lovea o poarta, platea si primea confirmarea... si atat; functia pentru care
   * tocmai platise trebuia cautata din nou in meniu. Vezi ui/premiumResume.ts.
   */
  const resume = resumeFor(reason);
  const go = (run: () => void) => { setOpen(false); run(); };
  const studio = () => useLx.getState().setTab('brain');
  const clean = () => useLx.getState().setTab('clean');
  const count = (n: number) => n.toLocaleString(intlTag(locale));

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
          <h3 className="v38p-h1">{tr(welcome ? 'v38.pro.in.welcome' : 'premium.lead.active')}</h3>
          {welcome && <p className="v38p-sub">{tr('v38.pro.in.welcomeSub')}</p>}
        </div>
      </header>

      <TrialStatusLine plan={plan} />
      <TrialReminderRow />

      {resume
        ? <button className="v38p-cta" onClick={() => go(() => {
            resume.run(useStore.getState());
            if (resume.nav === 'albumCard') requestAnimationFrame(() => document.getElementById('rc-year-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
          })}>{tr(resume.labelKey)}</button>
        : junk.count >= 3 && <button className="v38p-cta" onClick={() => go(clean)}>
            {tr(junk.bytes >= 1e6 ? 'v38.pro.in.cleanSize' : 'v38.pro.in.clean', { count: junk.count, size: formatBytes(junk.bytes, locale) })}
          </button>}

      <section className="v38p-rows" aria-label={tr('v38.pro.in.functions')}>
        {row('target', tr('premium.cp.pillar.pilot'), autoOn ? autoCondition ?? tr('premium.auto.on') : tr('v38.pro.vis.autoSub'),
          <button className="v38p-switch" role="switch" aria-checked={autoOn} aria-label={tr('premium.auto.turnOn')} onClick={() => setAuto(!autoOn)}><i /></button>,
          autoOn && !autoCondition && unsureCount > 0
            // Confirmarea cu numărul de poze o cere chiar decideRestIfAllowed, aceeași ca în Galerie.
            ? <button className="v38p-link dark left" onClick={() => go(() => void decideRestIfAllowed('library'))}>{tr('v38.pro.in.decide', { count: count(unsureCount) })}</button>
            : null)}
        {row('broom', tr('v38.pro.vis.clean'), tr('v38.pro.in.cleanSub'), <button className="v38p-mini-btn" onClick={() => go(clean)}>{tr('v38.pro.in.open')}</button>)}
        {row('film', tr('v38.pro.in.create'), tr('v38.pro.in.createSub'), <button className="v38p-mini-btn" onClick={() => go(studio)}>{tr('v38.pro.in.open')}</button>)}
        {row('book', tr('v38.pro.vis.album'), tr('v38.pro.in.albumSub'), <button className="v38p-mini-btn" onClick={() => go(studio)}>{tr('v38.pro.in.open')}</button>)}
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
