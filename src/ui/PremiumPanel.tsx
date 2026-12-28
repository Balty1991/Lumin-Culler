import { useFirstAlbumFree } from '../lumin/firstAlbum';
import '../lumin/v38-pro.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLxPhotos } from '../lumin/useLxPhotos';
import { useStore } from '../state/store';
import { useModalFocusTrap } from './useModalFocusTrap';
import { refreshEntitlement, refreshEntitlementAnswer, markPaymentPending, paymentPending } from '../core/entitlement';
import { isBillingAvailable, queryPremiumPriceAnswer, queryPlansAnswer, queryActiveProductAnswer, startSubscription, type PremiumPlan } from '../core/billing';
import { annualSavingsPercent, perMonthPrice, defaultPlanId, resolvePlan, planSwitchOffer } from '../core/premiumPlans';
import { t, plural, intlTag } from '../i18n';
import { LifetimeProof } from './LifetimeProof';
import { ProMember, clearProWelcome, markProWelcome } from './ProMember';
import { ProVisuals } from './ProVisuals';
import { readFreeCleanupStatus } from '../lumin/freeCleanupStatus';
import { FREE_DAILY, cloudAvailable } from '../lumin/cloud';
import { formatBytes } from '../core/freedSpace';
import { clearPaywallContext, logPaywall, purchaseEvent, readPaywallContext, trialDaysLeft, trialEndAt } from '../lumin/paywallMoment';
import { Icon } from '../lumin/icons';
import { dropExpectedTrial, expectTrial, scheduleTrialReminder, settleTrialFromPlay, trialEndSub, trialReminderTime } from '../lumin/trialReminder';
import { checkNotificationAccess } from '../core/nativeNotifications';
import { FacePhoto } from '../lumin/FacePhoto';
import { libraryUnsureIds, pilotRules, pilotWeek, type PilotWeek } from '../lumin/autoSort';
import { kidsInPhotos, weekLine, WEEK_MIN } from '../lumin/offerFit';
import { bytesOf, cleanCategories, isFreeKind, useCopies } from '../lumin/cleanCategories';
import { albumMonth } from '../lumin/pilotUi';

/**
 * ui/PremiumPanel.tsx
 * Ecranul "Premium".
 *
 * Are TREI stari, si asta e tot rostul lui:
 *  1. abonat            -> confirmare + de unde se gestioneaza abonamentul;
 *  2. neabonat, cu plata disponibila -> pretul real de la Play + butonul de cumparare;
 *  3. neabonat, fara plata disponibila (web/PWA, produs neconfigurat inca)
 *                       -> "in curand", si nu se cere nimic.
 *
 * Starea 1 lipsea cu totul (bug gasit la audit): cine platise deschidea ecranul
 * si vedea in continuare "Aboneaza-te — <pret lunar>", fara nicio confirmare ca e
 * deja abonat. In cel mai bun caz il speria, in cel mai rau il trimitea intr-un
 * al doilea flux de cumparare, unde Play il oprea cu o eroare tehnica.
 *
 * Asezarea (3.8): sus, poza omului si ce ar face Pro in locul lui, cu cifrele ultimelor 7 zile (4.1); dedesubt,
 * lucrurile care se platesc, aratate pe pozele lui (ProVisuals), in ordinea care i se potriveste. Planurile sunt imediat sub poza, iar
 * jos ramane o bara ingusta cu „Nu acum” si, dupa alegere, butonul de plata. Starea de abonat e in ProMember.tsx.
 *
 * De ce citeste starea din store si nu direct din entitlement.ts: acolo
 * raspunsul e sincron, deci React n-ar afla ca s-a schimbat imediat dupa
 * cumparare. Vezi AppState.premium.
 */
export function PremiumPanel() {
  const open = useStore(s => s.premiumOpen);
  const setOpen = useStore(s => s.setPremiumOpen);
  const locale = useStore(s => s.locale);
  const tr = (key: string, params?: Record<string, string | number>) => t(locale, key, params);
  const premium = useStore(s => s.premium);
  const premiumReason = useStore(s => s.premiumReason);
  const photos = useLxPhotos();
  const firstFree = useFirstAlbumFree();
  // Redesign C: sus, o poză păstrată de omul ăsta (cu oameni, dacă are) — Pro vinde
  // liniștea pentru pozele LUI, nu o listă de funcții. Fără păstrate, nu apare nimic.
  const heroPhoto = useMemo(() => {
    const people = (p: (typeof photos)[number]) => Number((p.faceCount ?? 0) > 0);
    return photos.filter(p => p.status === 'selected' && !p.aside)
      .reduce<(typeof photos)[number] | null>((best, p) => (!best || people(p) > people(best) || (people(p) === people(best) && p.aiScore > best.aiScore) ? p : best), null);
  }, [photos]);
  // Pozele nesigure fără oameni sau animale: din ele învață Pilotul Pro și doar pe ele le poate hotărî.
  const waitingCount = useMemo(() => libraryUnsureIds(photos).length, [photos]);
  const kids = useMemo(() => kidsInPhotos(photos), [photos]);
  // Primul lucru spus: câte poze din ultimele 7 zile le-ar lua Pilotul de pe umerii lui. Socotit la deschidere, cu regulile adevărate.
  const [week, setWeek] = useState<PilotWeek | null>(null);
  useEffect(() => {
    if (!open || premium) return;
    let alive = true;
    void pilotWeek(photos).then(w => { if (alive) setWeek(w); }).catch(() => undefined);
    return () => { alive = false; };
  }, [open, premium, photos]);
  // Mărimea reală a galeriei, nu doar pozele citite (Muse val 17, D10): după prima privire, „150 de
  // poze” făcea oferta să pară croită pentru o galerie mică. O interogare a galeriei, la deschidere.
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (premium) return;
    let alive = true;
    void import('../lumin/galleryReader').then(m => m.galleryReadEstimate()).then(e => { if (alive && e) setUnread(e.count); }).catch(() => undefined);
    return () => { alive = false; };
  }, [premium]);
  // Doar ce cere chiar poarta curățeniei mari: copii identice, neclare, capturi vechi. Seriile și ce e la
  // „Nu păstrez” sunt gratuite în Curățenie, deci nu au ce căuta în argumentul pentru Pro.
  const { dupes } = useCopies(photos);
  const junk = useMemo(() => cleanCategories(photos, dupes).filter(c => !isFreeKind(c.kind)).flatMap(c => c.list), [photos, dupes]);
  const junkBytes = useMemo(() => bytesOf(junk), [junk]);
  const cleanupStatus = readFreeCleanupStatus();
  const containerRef = useRef<HTMLDivElement>(null);
  useModalFocusTrap(containerRef, open);
  /** null = inca nu stim (Play n-a raspuns, produs neconfigurat, web) — NU inventam un pret. */
  const [price, setPrice] = useState<string | null>(null);
  /**
   * Planurile chiar cumparabile ACUM, in ordinea in care le-a dat partea nativa
   * (lunar, apoi anual). Lista goala = acelasi lucru ca un pret absent: produse
   * neconfigurate in Play Console, sau build nesemnat.
   */
  const [plans, setPlans] = useState<PremiumPlan[]>([]);
  /** Ce plan e bifat. null pana vin planurile; apoi cel propus de defaultPlanId. */
  const [pickedPlanId, setPickedPlanId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // O plată în curs, cunoscută dintr-o sesiune trecută, rămâne spusă (T6-2).
  const [pending, setPending] = useState(() => paymentPending());
  /**
   * Rezultatul ultimei restaurari: null = n-a cerut-o inca in sesiunea asta.
   * 'error' e separat de 'none' deliberat: „Play n-a raspuns" nu are voie sa
   * sune ca „nu ai niciun abonament" — a doua propozitie, spusa gresit, il
   * poate trimite pe om sa plateasca a doua oara.
   */
  const [restored, setRestored] = useState<'none' | 'found' | 'error' | null>(null);
  /**
   * Produsul activ acum, cand Play il raporteaza (vezi queryActiveProductAnswer).
   * null = neabonat, Pro pe viata, sau inca necunoscut — in toate trei,
   * planSwitchOffer nu ofera nicio trecere, si asta e raspunsul corect.
   */
  const [activeProductId, setActiveProductId] = useState<string | null>(null);
  // Play n-a răspuns nici la preț, nici la planuri (fără internet, serviciul Play oprit):
  // nu e „nu există plată pe telefon” — e „nu am putut ajunge la Google Play”, cu reîncercare
  // (raport Muse val 1, R10-2: oferta mințea exact în momentul intenției de cumpărare).
  const [playSilent, setPlaySilent] = useState(false);
  const [reload, setReload] = useState(0);
  /** Cât Play n-a răspuns încă, se spune „se încarcă”, nu „nu există o cale de plată”. */
  const [loadingPlans, setLoadingPlans] = useState(true);
  /** Mementoul probei se promite înainte de plată doar dacă telefonul îl poate arăta. */
  const [canRemind, setCanRemind] = useState(false);

  useEffect(() => {
    if (!open) { setFailed(false); setPending(false); setRestored(null); return; }
    let alive = true;
    setPlaySilent(false);
    setLoadingPlans(true);
    const priceAnswer = queryPremiumPriceAnswer();
    void priceAnswer.then(({ price: p }) => { if (alive) setPrice(p); });
    void queryActiveProductAnswer().then(({ answered, productId }) => {
      if (alive && answered) setActiveProductId(productId);
    });
    void checkNotificationAccess().then(a => { if (alive) setCanRemind(a === 'granted'); });
    void Promise.all([queryPlansAnswer(), priceAnswer]).then(([{ answered, plans: list }, pa]) => {
      if (!alive) return;
      setLoadingPlans(false);
      setPlaySilent(!answered && !pa.answered);
      setPlans(list);
      // Bifarea se reface la fiecare deschidere, nu se pastreaza intre ele: un
      // plan retras din Play Console sau o oferta expirata ar fi lasat butonul
      // legat de un id pe care partea nativa il respinge. Vezi si resolvePlan.
      // Niciun plan bifat din oficiu când sunt mai multe (decizia lui Alin, Muse val 15 B-6): omul
      // vede prețurile și alege singur — planul scump pre-bifat e pe lista „fără trucuri”.
      setPickedPlanId(list.length > 1 ? null : defaultPlanId(list));
    });
    // Reintrebam Play de fiecare data cand se deschide ecranul: intre timp
    // abonamentul poate fi expirat, anulat sau cumparat pe alt dispozitiv, iar
    // asta e exact ecranul pe care utilizatorul vine sa afle care e situatia.
    void refreshEntitlement();
    // Contextul e al momentului care a deschis panoul: rămas în stocare, apărea și la deschideri fără legătură.
    return () => { alive = false; clearPaywallContext(); };
  }, [open, reload]);

  useEffect(() => {
    if (!open) return;
    // Numai oferta se numără; un abonat care își deschide ecranul nu e „ofertă afișată”.
    if (!useStore.getState().premium) logPaywall('paywall_shown', premiumReason ?? 'menu');
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!useStore.getState().premium) logPaywall('paywall_dismissed', premiumReason ?? 'menu');
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen, premiumReason]);

  /**
   * Planul pe care apasa butonul. `resolvePlan` cade pe implicit daca id-ul
   * bifat nu mai e in lista — vezi core/premiumPlans.ts.
   */
  const mustChoose = plans.length > 1;
  const picked = mustChoose ? plans.find(p => p.id === pickedPlanId) ?? null : resolvePlan(plans, pickedPlanId);
  // Toate căile de închidere (X, fundal, Escape, „Nu acum”) se numără ca respingere
  // a ofertei; înainte, X-ul și fundalul nu lăsau nicio urmă (Muse val 2, S6-7).
  const dismiss = (source: string = premiumReason ?? 'menu') => { if (!premium) logPaywall('paywall_dismissed', source); setOpen(false); };
  /**
   * Trecerea pe anual, oferita DOAR abonatului lunar activ (planSwitchOffer
   * decide; aici doar o citim). Butonul ei cere anualul prin acelasi
   * startSubscription ca o cumparare noua — inlocuirea cu proratare o face
   * partea nativa, nu ecranul.
   */
  const switchOffer = premium ? planSwitchOffer(activeProductId, plans) : null;
  /** Reperul fata de care se citeste economia: primul plan, adica lunarul. */
  const referencePlan = plans[0] ?? null;

  // Câte verificări mai cere etapa B a Pilotului, spus și înainte de plată.
  const checksLeft = open ? pilotRules().missing : 0;

  const context = premium ? '' : readPaywallContext();
  // Un singur lucru spus întâi: ce face Pro în locul omului. Curățenia, doar când a venit de acolo; albumul, când
  // l-a cerut sau când are copii în poze și Pilotul n-are încă ce lua săptămâna asta.
  const albumFirst = premiumReason === 'album' || (premiumReason !== 'acceptAll' && !!kids && (week?.alone ?? 0) < WEEK_MIN);
  const weekly = premiumReason !== 'cleanup' && !albumFirst && week && week.alone >= WEEK_MIN ? week : null;
  const personal = context ? null
    : premiumReason === 'cleanup' && cleanupStatus.state === 'used' ? 'cleanup'
    : premiumReason === 'cleanup' && junk.length >= 3 ? 'junk'
    : premiumReason !== 'cleanup' && !albumFirst && checksLeft > 0 && waitingCount >= Math.max(5, checksLeft) ? 'waiting' : 'gallery';
  /** Doar dacă Play dă proba acestui cont, la planul anual. */
  const trialPlan = plans.find(p => p.periodDays > 31 && (p.trialDays ?? 0) > 0) ?? null;
  const canBuy = isBillingAvailable() && !!(picked ?? (price || plans.length > 0));

  if (!open) return null;

  const buy = async () => {
    setBusy(true); setFailed(false); setPending(false);
    const plan = picked;
    // Ținută minte înainte de fluxul Play: dacă plata se confirmă abia mai târziu, proba tot se notează.
    if (plan?.trialDays) expectTrial(plan.id, plan.trialDays); else dropExpectedTrial();
    markProWelcome();
    try {
      const outcome = await startSubscription(plan?.id);
      if (outcome === 'purchased') {
        // Anunțat și pentru cititorul de ecran: butonul apăsat dispare (Muse val 11, K4-8).
        useStore.getState().setNotice(tr('premium.a11y.active'));
        if (plan?.trialDays) {
          // O probă pornită nu e încă o cumpărare: numărate amândouă, raportul umfla vânzările.
          dropExpectedTrial();
          logPaywall('trial_started', plan.id, Date.now(), plan.trialDays);
          scheduleTrialReminder({ title: tr('lx.trialEnd.title', { count: 2 }), body: trialEndSub(tr, locale) });
        } else {
          const ev = purchaseEvent(plan?.id);
          if (ev) logPaywall(ev, plan?.id ?? '');
        }
        await refreshEntitlement();
      } else if (outcome === 'cancelled') { dropExpectedTrial(); clearProWelcome(); logPaywall('purchase_cancelled', plan?.id ?? ''); }
      else if (outcome === 'pending') { markPaymentPending(); setPending(true); }
      // Un eșec după deschiderea fluxului (ex. ecranul Play închis de sistem) poate
      // ascunde o plată reușită: întâi reîntrebăm Play (Muse val 3, T6-1).
      else if (outcome === 'unavailable') {
        if (await refreshEntitlement()) await settleTrialFromPlay().catch(() => false);
        else setFailed(true);
      }
    } finally { setBusy(false); }
  };

  const switchPlan = async () => {
    if (!switchOffer) return;
    setBusy(true); setFailed(false); setPending(false);
    try {
      const outcome = await startSubscription(switchOffer.plan.id);
      if (outcome === 'purchased') {
        const ev = purchaseEvent(switchOffer.plan.id);
        if (ev) logPaywall(ev, switchOffer.plan.id);
        await refreshEntitlement();
        const again = await queryActiveProductAnswer();
        if (again.answered) setActiveProductId(again.productId);
      } else if (outcome === 'pending') { markPaymentPending(); setPending(true); }
      else if (outcome === 'unavailable') { if (!(await refreshEntitlement())) setFailed(true); }
    } finally { setBusy(false); }
  };

  const status = <>
    {failed && <p className="v38p-note" role="alert">{tr('premium.failed')}</p>}
    {pending && <p className="v38p-note" role="status">{tr('premium.pending')}</p>}
  </>;

  if (premium) {
    return (
      <div className="detail premium-layer" onClick={e => { if (e.target === e.currentTarget) dismiss(); }}>
        <div className="detail-inner narrow v38p-pro" ref={containerRef} role="dialog" aria-modal="true" aria-label={tr('premium.title')} tabIndex={-1}>
          <ProMember
            reason={premiumReason} hero={heroPhoto} junk={junk} junkBytes={junkBytes}
            plan={plans.find(p => p.id === activeProductId) ?? null} onClose={() => dismiss()}
          >
            {/* Trecerea pe anual, doar pentru abonatul lunar (switchOffer e
                null in orice alta stare). Textul spune exact ce se intampla cu
                banii: diferenta o calculeaza Google Play din zilele deja
                platite — aplicatia nu promite nicio cifra a ei. Dupa o trecere
                reusita reintrebam planul activ, ca randul sa dispara singur:
                omul e anual acum, n-are unde trece a doua oara. */}
            {switchOffer && (
              <section className="v38p-row col">
                <span><b>{tr('premium.switch.title')}</b><small>{tr('premium.switch.sub')}</small></span>
                <button className="v38p-second" disabled={busy} onClick={() => void switchPlan()}>
                  {busy ? tr('premium.subscribing') : tr('premium.switch.cta', { price: switchOffer.plan.price })}
                </button>
                {status}
              </section>
            )}
          </ProMember>
        </div>
      </div>
    );
  }

  const day = (at: number) => new Intl.DateTimeFormat(intlTag(locale), { day: 'numeric', month: 'long' }).format(at);
  const month = albumMonth(photos);
  const headline = personal === 'junk' || (personal === 'cleanup' && junk.length >= 3)
    ? tr(junkBytes >= 1e6 ? 'v39.pro.hero.junkSize' : 'v39.pro.hero.junk', { count: junk.length, size: formatBytes(junkBytes, locale).replace(' ', '\u00a0') })
    : premiumReason === 'cleanup' ? tr('v38.pro.vis.clean')
    : albumFirst ? tr('v39.pro.hero.album')
    : weekly ? tr('v41.offer.week', { count: weekly.alone })
    : tr('v41.offer.hero');
  const line = context ? context
    : personal === 'cleanup' && cleanupStatus.state === 'used'
      // La poarta de curățenie (Muse val 15, B-3): de ce e oprită acum și când revine gratuit.
      ? tr('premium.personalCleanupUsed', { date: day(cleanupStatus.refreshOn.getTime()) })
    : personal === 'junk' ? tr('v38.pro.hero.junkFree')
    : premiumReason === 'cleanup' && !junk.length ? tr('v39.pro.clean.none')
    : weekly ? weekLine(weekly, !!kids, tr)
    : personal === 'waiting' ? tr('v39.pro.hero.pilotLine', { count: waitingCount, left: checksLeft === 1 ? tr('v41.week.one') : checksLeft })
    : premiumReason !== 'cleanup' && !albumFirst ? tr('v41.offer.line')
    // Mereu un rând cu cifrele lui, și în ziua 1 (B-4): fără el, panoul putea fi complet generic.
    : month ? tr(firstFree ? 'v39.pro.hero.albumLine' : 'v39.om.pro.albumLine', { count: month.photos.length, month: new Intl.DateTimeFormat(intlTag(locale), { month: 'long' }).format(month.at) })
    : photos.length > 0 && unread > 0
      ? tr(firstFree ? 'v39.pro.hero.partRead' : 'v39.om.pro.partRead', { read: photos.length.toLocaleString(intlTag(locale)), total: (photos.length + unread).toLocaleString(intlTag(locale)) })
    : tr(firstFree ? 'v39.pro.hero.albumFree' : 'v39.om.pro.album');

  return (
    <div className="detail premium-layer" onClick={e => { if (e.target === e.currentTarget) dismiss(); }}>
      <div
        className="detail-inner narrow v38p-pro" ref={containerRef}
        role="dialog" aria-modal="true" aria-label={tr('premium.title')} tabIndex={-1}
      >
        <div className="v38p-pro-scroll">
          <header className={heroPhoto ? 'v38p-pro-hero' : 'v38p-pro-hero plain'}>
            {heroPhoto && <><FacePhoto photo={heroPhoto} full usable={.58} /><span className="v38p-shade" aria-hidden="true" /></>}
            <div className="v38p-top">
              <span className="v38p-topline">{tr('premium.title')}</span>
              <button className={heroPhoto ? 'v38p-round' : 'v38p-round plain'} onClick={() => dismiss()} aria-label={tr('detail.close')}><Icon name="x" size={22} /></button>
            </div>
            {/* Titlul e mereu despre galeria lui, nu despre ce a apasat: „Ai vrut sa prezinti selectia”
                ii repeta inapoi gestul si a fost respins de trei ori. Motivul doar pune in fata, mai
                jos, placa functiei cerute (ProVisuals). */}
            <div className="v38p-over">
              <h3 className="v38p-h1">{headline}</h3>
              <p className="v38p-sub">{line}</p>
            </div>
          </header>

          {/* Planurile stau in pagina, imediat sub poza: blocul lipit de sus acoperea jumatate din ecran la
              derulare (raportat cu filmare, 24 dec.). Conditiile apar sub ele la alegere, inaintea platii. */}
          <section className="v38p-pro-plans">
          {canBuy && (
            <>
              {plans.length > 1 && (
                <fieldset className="v38p-plans">
                  <legend className="sr-only">{tr('premium.plans.title')}</legend>
                  {plans.map(plan => {
                    const isPicked = plan.id === picked?.id;
                    const savings = referencePlan && referencePlan.id !== plan.id
                      ? annualSavingsPercent(referencePlan, plan) : null;
                    const monthly = perMonthPrice(plan, locale);
                    return (
                      <label key={plan.id} className={isPicked ? 'is-picked' : undefined}>
                        <input
                          type="radio" name="premium-plan" value={plan.id} checked={isPicked}
                          onChange={() => setPickedPlanId(plan.id)}
                        />
                        <b>
                          {tr(plan.periodDays === 0 ? 'premium.plan.lifetime' : plan.periodDays > 31 ? 'premium.plan.yearly' : 'premium.plan.monthly')}
                          {savings !== null && <i title={tr('premium.plan.saveTitle', { percent: savings })}>{tr('premium.plan.save', { percent: savings })}</i>}
                        </b>
                        <strong>{plan.price}</strong>
                        {monthly && <small>{tr('premium.plan.perMonth', { price: monthly })}</small>}
                        {plan.trialDays && (
                          <small>{tr(plural(plan.trialDays, 'premium.plan.trial.one', 'premium.plan.trial.other'), { count: plan.trialDays })}</small>
                        )}
                      </label>
                    );
                  })}
                </fieldset>
              )}
              {/* Randul de pret urmareste planul bifat, nu doar lunarul: altfel, cu
                  anualul ales, scria in continuare "<pret lunar> pe luna" sub un
                  buton care incaseaza <pret anual> o data pe an. */}
              {!(mustChoose && !picked) && (
                <p className="premium-price v38p-price">
                  {picked
                    ? tr(picked.periodDays === 0 ? 'premium.price.tagOnce' : picked.periodDays > 31 ? 'premium.price.tagYear' : 'premium.price.tag', { price: picked.price })
                    : tr('premium.price.tag', { price: price! })}
                </p>
              )}
              {picked ? (
                <p className="v38p-terms">
                  {picked.trialDays
                    // Perioada prețului și data primei plăți, spuse pe față (Muse val 3, T3-2/T3-3;
                    // R15-2 din valul 1): „{price}” singur se putea citi ca lunar la planul anual.
                    ? tr(plural(picked.trialDays,
                        picked.periodDays > 31 ? 'premium.renewal.trialYear.one' : 'premium.renewal.trialMonth.one',
                        picked.periodDays > 31 ? 'premium.renewal.trialYear.other' : 'premium.renewal.trialMonth.other'),
                        { count: picked.trialDays, price: picked.price, date: firstPaymentDate(picked.trialDays, locale) })
                    : tr(picked.periodDays === 0 ? 'premium.renewal.once' : picked.periodDays > 31 ? 'premium.renewal.yearly' : 'premium.renewal.monthly',
                        { price: picked.price })}
                </p>
              ) : !mustChoose && price && (
                // Starea de rezervă: Play a dat doar prețul (al lunarului, vezi
                // BillingPlugin.price), nu și planurile. Butonul cumpără lunarul,
                // deci condițiile lunarului rămân lipite de el (Muse val 1, R15-1).
                <p className="v38p-terms">{tr('premium.renewal.monthly', { price })}</p>
              )}
              {mustChoose && !picked && <p className="v38p-note center">{tr(trialPlan ? 'v38.pro.plan.hintTrial' : 'v38.pro.plan.hint')}</p>}
            </>
          )}
          {!canBuy && (!isBillingAvailable() ? <p className="v38p-note">{tr('premium.soon')}</p>
            : loadingPlans ? <p className="v38p-note" role="status">{tr('premium.loading')}</p>
            : playSilent ? (
              <div role="alert">
                <p className="v38p-note">{tr('premium.offline')}</p>
                <button className="v38p-second" onClick={() => setReload(n => n + 1)}>{tr('premium.retry')}</button>
              </div>
            ) : <p className="v38p-note">{tr('premium.soon')}</p>)}
          {status}
          </section>

          <ProVisuals reason={premiumReason} junk={junk} checksLeft={checksLeft} kids={kids} />

          {trialPlan && (
            <section className="v38p-timeline" aria-label={tr('v38.pro.time.title')}>
              <h4>{tr('v38.pro.time.title')}</h4>
              <ol>
                <li><b>{tr('v38.pro.time.today')}</b><span>{tr('v38.pro.time.todaySub')}</span></li>
                {canRemind && <li><b>{day(trialReminderTime(Date.now(), trialPlan.trialDays))}</b><span>{tr('v38.pro.time.remind')}</span></li>}
                <li><b>{day(Date.now() + trialPlan.trialDays! * 86_400_000)}</b><span>{tr('v38.pro.time.pay', { price: trialPlan.price })}</span></li>
              </ol>
            </section>
          )}

          {/* Dovada dinaintea cererii: singura parte care nu promite, ci raporteaza ce s-a intamplat deja
              pe telefonul asta. Se randeaza ca nimic sub doua sesiuni — vezi LifetimeProof. */}
          <LifetimeProof locale={locale} premium={false} />

          <section className="v38p-free">
            <h4>{tr('premium.section.free')}</h4>
            {/* Promisiunea publică: ce e gratuit azi nu se mută după paywall mâine. */}
            <p>{tr('premium.cp.promise.sub')}</p>
            <p>{tr('premium.cp.trust')}</p>
            {/* AI-ul online apare doar când serverul chiar e pornit în build: un
                abonament nu are voie să promită o funcție care nu există. */}
            {cloudAvailable() && <p><b>{tr('premium.cp.cloud.title', { n: FREE_DAILY.write })}</b> {tr('premium.cp.cloud.sub', { n: FREE_DAILY.write })}</p>}
            {isBillingAvailable() && <p>{tr('premium.cp.indie')}</p>}
          </section>

          {/* Restaurarea NU atarna de pret sau de planuri: cine si-a schimbat
              telefonul vine exact aici, iar daca interogarea de produse a
              esuat trecator, butonul de cumparare poate lipsi — dar omul
              acela a platit deja, si „in curand" ar fi o minciuna pentru el. */}
          {isBillingAvailable() && (
            <button
              className="v38p-link dark"
              disabled={busy}
              onClick={() => {
                setBusy(true); setRestored(null);
                void refreshEntitlementAnswer()
                  .then(({ answered, active }) => {
                    if (active) logPaywall('restore_found', 'restore');
                    setRestored(!answered ? 'error' : active ? 'found' : 'none');
                  })
                  .finally(() => setBusy(false));
              }}
            >
              {tr('premium.restore')}
            </button>
          )}
          {restored === 'none' && <p className="v38p-note" role="status">{tr('premium.restore.none')}</p>}
          {restored === 'error' && <p className="v38p-note" role="alert">{tr('premium.restore.error')}</p>}
        </div>

        {/* Bara ingusta: „Nu acum” mereu, iar butonul de plata abia dupa ce omul a ales un plan. Un buton
            stins aici parea stricat (aceeasi filmare). */}
        <div className="v38p-pro-bar">
          <button className="v38p-notnow" onClick={() => dismiss('not_now')}>{canBuy && (!(mustChoose && !picked) || trialPlan) ? tr('v38.pro.sign.no') : tr('premium.notNow')}</button>
          {/* Nu bifează nimic dinainte: omul apasă, vede planul ales și condițiile lui, abia apoi poate plăti. */}
          {canBuy && mustChoose && !picked && trialPlan && (
            <button className="v38p-cta" onClick={() => {
              setPickedPlanId(trialPlan.id);
              containerRef.current?.querySelector('.v38p-pro-plans')?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
            }}>{tr('v38.pro.plan.showTrial')}</button>
          )}
          {canBuy && !(mustChoose && !picked) && (
            <button className="v38p-cta" disabled={busy} onClick={() => void buy()}>
                {busy
                  ? tr('premium.subscribing')
                  : picked?.trialDays
                    ? tr(picked.periodDays > 31 ? 'premium.subscribe.trialYear' : 'premium.subscribe.trialMonth', { price: picked.price, count: picked.trialDays })
                    : picked?.periodDays === 0
                      ? tr('premium.subscribe.once', { price: picked.price })
                      : tr('premium.subscribe', { price: picked?.price ?? price! })}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Starea probei pentru abonat (Muse val 10): AB-P1 — din ziua 1, zilele rămase, data primei
 * plăți și prețul planului activ (fără preț dacă Play n-a răspuns); AB-P4 — 7 zile după
 * sfârșitul probei, o linie că abonamentul e activ. Doar informare, fără nicio cerere.
 */
export function TrialStatusLine({ plan, now = Date.now() }: { plan: PremiumPlan | null; now?: number }) {
  const locale = useStore(s => s.locale);
  const tr = (key: string, params?: Record<string, string | number>) => t(locale, key, params);
  const end = trialEndAt();
  if (end === null) return null;
  const date = new Intl.DateTimeFormat(intlTag(locale), { day: 'numeric', month: 'long', year: 'numeric' }).format(end);
  const left = trialDaysLeft(now);
  if (left !== null) {
    const price = plan ? ' ' + tr(plan.periodDays >= 365 ? 'premium.trialLine.priceYear' : 'premium.trialLine.priceMonth', { price: plan.price }) : '';
    return <p className="v38p-note strong">{tr(left === 1 ? 'premium.trialLine.one' : 'premium.trialLine.other', { count: left, date })}{price}</p>;
  }
  if (now >= end && now - end <= 7 * 86_400_000) return <p className="v38p-note strong">{tr('premium.trialDone', { date })}</p>;
  return null;
}

/** Data primei plăți după probă, în limba omului (calculată pe telefon din zilele probei date de Play). */
export function firstPaymentDate(trialDays: number, locale: string, now = Date.now()): string {
  return new Intl.DateTimeFormat(intlTag(locale), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(now + trialDays * 86_400_000));
}
