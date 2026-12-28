import { learningLine, learningNow, useLearning } from './learning';
import { useMemo, useState } from 'react';
import { autonomyOfferFor, readOfferSnooze, snoozeOffer } from './autonomyOffer';
import { useStore } from '../state/store';
import { plural } from '../i18n';
import type { PilotRules } from '../core/pilot';
import { decideRestIfAllowed, pilotCheckIds, pilotRules } from './autoSort';
import { usePilotUi } from './pilotUi';
import { useTr } from './context';
import { CleanRow } from './CleanRow';
import { Orb } from './Orb';
import { formatBytes, freedSummary, readAutonomy, readSafety, readTwin, writeAutonomy, MIN_REJECTS, type Autonomy } from './twin';
import { renderFreedCard, shareCard } from './shareCards';
import { paywallSilenced } from './paywallMoment';

/**
 * lumin/Twin.tsx
 * Piesele „Copiei tale”: cât de bine te imită (inelul cu procentul), cât îi
 * dai voie să facă singură și cât spațiu a eliberat.
 */
export function TwinHero({ compact = false }: { compact?: boolean }) {
  const tr = useTr();
  const twin = readTwin();
  const learning = useLearning();
  const p = twin.percent;
  return (
    <section className={compact ? 'lx-twin compact' : 'lx-twin'}>
      <div className="lx-twin-ring" style={{ ['--p' as string]: `${p ?? 0}` }}>
        <Orb mood={p === null ? 'think' : 'idle'} size={compact ? 64 : 96} />
      </div>
      <div className="lx-twin-text">
        <span className="lx-eyebrow">{tr('lx.twin.eyebrow')}</span>
        <b>{learning && learning.left > 0 ? tr('v40.alege.learn.count', { done: learning.done, need: learning.need }) : p === null ? tr('lx.twin.learning') : tr('lx.twin.percent', { percent: p })}</b>
        <span>{learning && learning.left > 0 ? learningLine(learning, tr) : tr(`lx.twin.level.${twin.level}`)}</span>
        {twin.trend !== null && twin.trend > 0 && <span className="lx-twin-trend">▲ {tr('lx.twin.trend', { points: twin.trend })}</span>}
      </div>
    </section>
  );
}

/** Siguranța, în cuvinte: cât de des ai fost de acord cu ce a scos AI-ul și câți dragi ai salvat. */
export function SafetyLine() {
  const tr = useTr();
  const s = readSafety();
  if (s.rejectPrecision === null) return <p className="lx-hint lx-safety">{tr('lx.safety.learning', { count: s.rejects, need: MIN_REJECTS })}</p>;
  return (
    <p className={s.safe ? 'lx-hint lx-safety ok' : 'lx-hint lx-safety warn'}>
      {tr('lx.safety.precision', { percent: Math.round(s.rejectPrecision * 100), count: s.rejects })}
      {' '}{s.peopleRescued > 0 ? tr('lx.safety.rescued', { count: s.peopleRescued }) : tr('lx.safety.noneLost')}
      {!s.safe && <> {tr('lx.safety.brake')}</>}
    </p>
  );
}

const LEVELS: Autonomy[] = ['suggest', 'sure', 'all'];

export function AutonomyPicker() {
  const tr = useTr();
  const premiumLocked = useStore(s => s.premiumLocked);
  const gatePremium = useStore(s => s.gatePremium);
  const [value, setValue] = useState<Autonomy>(readAutonomy);
  const choose = (a: Autonomy) => {
    if (a === 'all' && premiumLocked && gatePremium('acceptAll')) return;
    writeAutonomy(a);
    setValue(a);
    if (a === 'all') void decideRestIfAllowed().catch(() => 0);
  };
  // Ce face acum și ce lipsește, măsurat pe verificările omului (core/pilot.ts).
  const rules = pilotRules();
  const allSub = autonomyAllSub(value, premiumLocked, rules, tr);
  const canCheck = value === 'all' && !premiumLocked && !rules.ready && pilotCheckIds().length > 0;
  return (
    <div className="lx-autonomy" role="radiogroup" aria-label={tr('lx.twin.autonomy')}>
      {LEVELS.map(a => (
        <button key={a} role="radio" aria-checked={value === a} className={value === a ? 'lx-auto-opt on' : 'lx-auto-opt'} onClick={() => choose(a)}>
          <b>{tr(`lx.twin.auto.${a}`)}{a === 'all' && premiumLocked && <span className="lx-pro">PRO</span>}</b>
          <small>{a === 'all' ? allSub : tr(`lx.twin.auto.${a}.sub`)}</small>
        </button>
      ))}
      {canCheck && <button className="lx-btn ghost wide" onClick={() => usePilotUi.getState().show('check')}>{tr('v39.pro.set.check')}</button>}
    </div>
  );
}

/** Oferta de acum, sau `null`. Azi întreabă aici dacă are ce pune în rândurile liniștite. */
export function autonomyOfferNow(premiumLocked: boolean): ReturnType<typeof autonomyOfferFor> {
  const twin = readTwin();
  // „Te cunosc destul de bine (83%)” lângă „încă 7 alegeri” se bătea cap în cap: întâi alegerile.
  if ((learningNow()?.goal ?? 'done') === 'sort') return null;
  const offer = autonomyOfferFor({
    percent: twin.percent, decisions: twin.decisions, safe: readSafety().safe,
    autonomy: readAutonomy(), snoozedUntil: readOfferSnooze(), now: Date.now(),
  });
  // Cardul care duce la ofertă tace și el după un refuz (Muse val 3, T2-7, regula R4).
  return offer && offer.pro && premiumLocked && paywallSilenced() ? null : offer;
}

/**
 * Autonomia câștigată, pe Azi: când copia te nimerește des și sigur, îți
 * propune pasul următor. „Mai târziu” o amână 7 zile; la „tot” nu mai apare.
 */
export function AutonomyOfferCard() {
  const tr = useTr();
  const premiumLocked = useStore(s => s.premiumLocked);
  const [hidden, setHidden] = useState(false);
  const offer = useMemo(() => autonomyOfferNow(premiumLocked), [premiumLocked]);
  // Întrebat la fiecare desenare: refuzul de adineauri îl ascunde pe loc.
  if (!offer || hidden || (offer.pro && premiumLocked && paywallSilenced())) return null;
  const accept = () => {
    const st = useStore.getState();
    // Pilotul Pro: fără abonament se deschide ecranul Pro și cardul rămâne.
    if (offer.pro && st.premiumLocked && st.gatePremium('acceptAll')) return;
    writeAutonomy(offer.to);
    if (offer.to === 'all') { void decideRestIfAllowed().catch(() => 0); if (pilotRules().missing > 0 && pilotCheckIds().length) usePilotUi.getState().show('check'); }
    else useStore.setState({ notice: tr(`lx.twin.auto.${offer.to}.sub`) });
    setHidden(true);
  };
  return (
    <section className="lx-card lx-auto-result" role="status">
      <span className="lx-eyebrow">{tr('lx.twin.offer.eyebrow')}</span>
      <b>{tr(`lx.twin.offer.${offer.to}`, { percent: offer.percent })}</b>
      {offer.pro && <span>{tr('lx.twin.offer.allSub')}</span>}
      <div className="lx-decide-actions">
        <button className="lx-btn primary" onClick={accept}>
          {tr('lx.twin.offer.yes')}{offer.pro && premiumLocked && <b className="lx-pro">PRO</b>}
        </button>
        <button className="lx-btn ghost" onClick={() => { snoozeOffer(); setHidden(true); }}>{tr('lx.twin.offer.later')}</button>
      </div>
    </section>
  );
}

export function FreedCard() {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const { month, total } = freedSummary();
  if (total <= 0) return null;
  return (
    <CleanRow icon="broom" title={tr('lx.freed.month', { size: formatBytes(month, locale) })}
      sub={<>{tr('lx.freed.total', { size: formatBytes(total, locale) })}<u>{tr('lx.freed.share')}</u></>}
      onClick={() => {
        const size = formatBytes(total, locale);
        const detail = tr('lx.freed.total', { size });
        void renderFreedCard(size, detail, tr('lx.share.cta')).then(blob => {
          if (blob) void shareCard(blob, `cherrypic-eliberat-${Date.now()}.jpg`, detail, tr('lx.share.cta'));
        });
      }} />
  );
}

/** Sub-textul Pilotului Pro: pauza (fără Pro), ce face acum și ce îi mai lipsește, sau regula lui. */
export function autonomyAllSub(value: Autonomy, premiumLocked: boolean, rules: PilotRules, tr: (key: string, params?: Record<string, string | number>) => string): string {
  if (value !== 'all') return tr('v39.pro.set.sub');
  if (premiumLocked) return tr('lx.twin.auto.all.paused');
  // Același număr ca pe Azi și în „AI-ul tău” (lumin/learning.ts).
  const left = Math.max(rules.missing, learningNow()?.left ?? 0);
  // Dovada pentru cei dragi e separată: poate fi gata înaintea celorlalte.
  const life = rules.life.at !== null ? ` ${tr('v41.pro.pilot.life')}` : '';
  if (rules.missing > 0) return tr(plural(left, 'v39.pro.pilot.onA.one', 'v39.pro.pilot.onA.other'), { count: left }) + life;
  return tr(!rules.ready ? 'v39.pro.pilot.onANot' : rules.keep.at === null ? 'v39.pro.pilot.onDrop' : rules.drop.at === null ? 'v39.pro.pilot.onKeep' : 'v39.pro.pilot.onBoth') + life;
}
