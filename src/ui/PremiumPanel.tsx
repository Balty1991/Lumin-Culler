import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { useModalFocusTrap } from './useModalFocusTrap';
import { XIcon, StarIcon, CheckIcon } from './icons';
import { FREE_PHOTOS_PER_MONTH, FREE_ENROLLED_PERSONS, refreshEntitlement, refreshEntitlementAnswer, isExportCapEnforced, markPaymentPending, paymentPending } from '../core/entitlement';
import { isBillingAvailable, queryPremiumPriceAnswer, queryPlansAnswer, queryActiveProductAnswer, startSubscription, type PremiumPlan } from '../core/billing';
import { annualSavingsPercent, perMonthPrice, defaultPlanId, resolvePlan, planSwitchOffer } from '../core/premiumPlans';
import { t, plural, intlTag } from '../i18n';
import { LifetimeProof } from './LifetimeProof';
import { readFreeCleanupStatus } from '../lumin/freeCleanupStatus';
import { resumeFor } from './premiumResume';
import { ProThisMonth } from './ProThisMonth';
import { FREE_DAILY, cloudAvailable } from '../lumin/cloud';
import { seriesExtras } from '../lumin/LumiFeed';
import { formatBytes } from '../core/freedSpace';
import { clearPaywallContext, logPaywall, purchaseEvent, readPaywallContext, trialDaysLeft, trialEndAt } from '../lumin/paywallMoment';
import { SUBSCRIPTIONS_URL } from '../core/storeListing';
import { Icon } from '../lumin/icons';
import { scheduleTrialReminder, trialEndSub } from '../lumin/trialReminder';
import { Thumb } from '../lumin/Thumb';
import { libraryUnsureIds } from '../lumin/autoSort';
import { MIN_REJECTS, readAutonomy, readSafety, writeAutonomy } from '../lumin/twin';

const FREE_CLOUD_WRITES = FREE_DAILY.write;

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
 * Beneficiile listate sunt limitele REALE din entitlement.ts (plafonul de poze
 * scoase si numarul de persoane inrolabile), nu functii inventate.
 *
 * De ce citeste starea din store si nu direct din entitlement.ts: acolo
 * raspunsul e sincron, deci React n-ar afla ca s-a schimbat imediat dupa
 * cumparare. Vezi AppState.premium.
 */
export function PremiumPanel() {
  const open = useStore(s => s.premiumOpen);
  const setOpen = useStore(s => s.setPremiumOpen);
  const persons = useStore(s => s.persons);
  const locale = useStore(s => s.locale);
  const tr = (key: string, params?: Record<string, string | number>) => t(locale, key, params);
  const premium = useStore(s => s.premium);
  const premiumReason = useStore(s => s.premiumReason);
  // Redesign C: sus, o poză păstrată de omul ăsta (cu oameni, dacă are) — Pro vinde
  // liniștea pentru pozele LUI, nu o listă de funcții. Fără păstrate, nu apare nimic.
  const heroPhoto = useStore(s => {
    let best: (typeof s.photos)[number] | null = null;
    for (const p of s.photos) {
      if (p.status !== 'selected' || p.aside) continue;
      if (!best || Number((p.faceCount ?? 0) > 0) - Number((best.faceCount ?? 0) > 0) > 0
        || (Number((p.faceCount ?? 0) > 0) === Number((best.faceCount ?? 0) > 0) && p.aiScore > best.aiScore)) best = p;
    }
    return best;
  });
  // Ce ar curăța Pro pe galeria omului: serii, capturi vechi, pozele lăsate la „Nu azi”.
  const photos = useStore(s => s.photos);
  // Exact pozele pe care „Decid tot” le-ar hotărî: fără oameni, familie sau animale. Cifra veche număra
  // și pozele cu oameni, pe care Pro nu le atinge niciodată.
  const waitingCount = useMemo(() => (premium ? 0 : libraryUnsureIds(photos).length), [premium, photos]);
  // Mărimea reală a galeriei, nu doar pozele citite (Muse val 17, D10): după prima privire, „150 de
  // poze” făcea oferta să pară croită pentru o galerie mică. O interogare a galeriei, la deschidere.
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (premium) return;
    let alive = true;
    void import('../lumin/galleryReader').then(m => m.galleryReadEstimate()).then(e => { if (alive && e) setUnread(e.count); }).catch(() => undefined);
    return () => { alive = false; };
  }, [premium]);
  const junk = useMemo(() => {
    const old = Date.now() - 30 * 86_400_000;
    const ids = new Set<string>();
    for (const p of seriesExtras(photos).extras) ids.add(p.id);
    for (const p of photos) {
      if (!p.mediaUri || p.status === 'selected') continue;
      if (p.status === 'rejected' || (p.aside === 'screenshot' && (p.capturedAt ?? p.importedAt) < old)) ids.add(p.id);
    }
    const list = photos.filter(p => ids.has(p.id));
    return { count: list.length, bytes: list.reduce((n, p) => n + (p.sizeBytes ?? 0), 0) };
  }, [photos]);

  /**
   * Care rand din lista se marcheaza, pentru ce a apasat omul. Portile
   * contextuale (sapte in aplicatie) trimit motivul; aici devine un reper
   * vizual, nu o propozitie. Deschis din meniu, `premiumReason` e null si nu
   * se marcheaza nimic — nu exista un "implicit", fiindca n-a cerut nimic.
   */
  const highlightedPerk: string | null = premiumReason === null ? null : ({
    acceptAll: 'accept', cloud: 'cloud', film: 'film', styles: 'styles', cleanup: 'cleanup', album: 'album'
  } as Partial<Record<string, string>>)[premiumReason] ?? null;
  const photosUsed = useStore(s => s.photosUsedThisWindow);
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
  /** Schimbat la pornirea „Decid tot” de aici, ca rândul să se recitească. */
  const [autonomy, setAutonomyState] = useState(() => readAutonomy());

  useEffect(() => {
    if (!open) { setFailed(false); setPending(false); setRestored(null); return; }
    let alive = true;
    setPlaySilent(false);
    setLoadingPlans(true);
    setAutonomyState(readAutonomy());
    const priceAnswer = queryPremiumPriceAnswer();
    void priceAnswer.then(({ price: p }) => { if (alive) setPrice(p); });
    void queryActiveProductAnswer().then(({ answered, productId }) => {
      if (alive && answered) setActiveProductId(productId);
    });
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
    logPaywall('paywall_shown', premiumReason ?? 'menu');
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { logPaywall('paywall_dismissed', premiumReason ?? 'menu'); setOpen(false); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen, premiumReason]);

  /**
   * Planul pe care apasa butonul. `resolvePlan` cade pe implicit daca id-ul
   * bifat nu mai e in lista — vezi core/premiumPlans.ts.
   */
  const mustChoose = plans.length > 1;
  const picked = mustChoose ? plans.find(p => p.id === pickedPlanId) ?? null : resolvePlan(plans, pickedPlanId);
  /**
   * Ce se reia dupa plata. Se citeste si cand omul e DEJA abonat si a lovit o
   * poarta ramasa dintr-o stare veche — atunci e tot calea corecta inainte.
   */
  const resume = premium ? resumeFor(premiumReason) : null;
  // Toate cele patru căi de închidere (X, fundal, Escape, „Nu acum”) se numără ca respingere
  // a ofertei; înainte, X-ul și fundalul nu lăsau nicio urmă (Muse val 2, S6-7).
  const dismiss = () => { if (!premium) logPaywall('paywall_dismissed', premiumReason ?? 'menu'); setOpen(false); };
  /**
   * Trecerea pe anual, oferita DOAR abonatului lunar activ (planSwitchOffer
   * decide; aici doar o citim). Butonul ei cere anualul prin acelasi
   * startSubscription ca o cumparare noua — inlocuirea cu proratare o face
   * partea nativa, nu ecranul.
   */
  const switchOffer = premium ? planSwitchOffer(activeProductId, plans) : null;
  /** Reperul fata de care se citeste economia: primul plan, adica lunarul. */
  const referencePlan = plans[0] ?? null;

  // Condiția lui „Decid tot”, spusă și înainte de plată: fără dovezi că AI-ul te nimerește, nu pornește.
  const safety = open ? readSafety() : null;
  const autoCondition = !safety || safety.safe ? null
    : safety.rejects < MIN_REJECTS ? tr(plural(MIN_REJECTS - safety.rejects, 'premium.auto.needs.one', 'premium.auto.needs.other'), { count: MIN_REJECTS - safety.rejects })
    : tr('premium.auto.needsPrecision');

  const context = premium ? '' : readPaywallContext();
  // O singură propoziție personală înaintea planurilor; contextul momentului o înlocuiește.
  const personal = context ? null
    : premiumReason === 'cleanup' && cleanupStatus.state === 'used' ? 'cleanup'
    : waitingCount >= 5 ? 'waiting' : junk.count >= 3 ? 'junk' : 'gallery';
  /** Doar dacă Play dă proba acestui cont, la planul anual. */
  const trialPlan = plans.find(p => p.periodDays > 31 && (p.trialDays ?? 0) > 0) ?? null;

  if (!open) return null;

  return (
    <div className="detail premium-layer" onClick={e => { if (e.target === e.currentTarget) dismiss(); }}>
      <div
        className="detail-inner narrow" ref={containerRef}
        role="dialog" aria-modal="true" aria-label={tr('premium.title')} tabIndex={-1}
      >
        <header className="detail-head">
          <span>{tr('premium.title')}</span>
          <button className="ghost icon-btn" onClick={dismiss} aria-label={tr('detail.close')}>
            <XIcon />
          </button>
        </header>

        {!premium && heroPhoto && (
          <div className="rc-pro-hero" aria-hidden="true">
            <Thumb id={heroPhoto.id} lqip={heroPhoto.lqip} edits={heroPhoto.edits} />
            <span className="rc-pro-shade" />
          </div>
        )}
        <span className="premium-chip">
          <StarIcon className="inline-icon" aria-hidden="true" /> {tr(premium ? 'premium.chip.active' : 'premium.chip')}
        </span>
        {/* PENTRU CE E BUN `premiumReason`, dupa doua incercari gresite.

            A doua a fost sa-l facem TITLU. Utilizatorul l-a respins, si a avut
            dreptate: "Ai vrut sa prezinti selectia" ii repeta inapoi ce tocmai
            apasase — nu-i spunea nimic ce nu stia deja. Iar ca sa faca asta,
            impinsese in gri mic singura fraza care chiar spune ceva ("Triajul
            ramane gratuit, Premium e pentru ce faci cu rezultatul").

            (Prima incercare fusese o caseta gri cu bara de accent, sub titlu,
            plus "Vine la pachet cu restul de mai jos" — respinsa ca inestetica
            si cu o a doua propozitie care nu spunea nimic.)

            Semnalul era bun, locul era gresit. Titlul ramane mereu propunerea
            de valoare, iar contextul se muta pe FUNCTIA in cauza, mai jos:
            randul ei e marcat, deci ochiul cade pe ea fara nicio propozitie in
            plus. Vezi highlightedPerk.

            A TREIA incercare a fost si ea respinsa, si merita spus de ce: pe
            randul marcat se adaugase si o eticheta, "asta ai cerut". Adica
            exact propozitia in plus pe care paragraful de mai sus o declara
            gresita — scrisa la cateva randuri sub el, in acelasi fisier.
            Utilizatorul a respins-o cu aceeasi observatie ca la primele doua:
            nu-i spunea nimic ce nu stia deja, si nici nu ceruse sa i se spuna.

            Deci: DOAR marcarea randului. Fara nicio eticheta. Daca vreodata
            pare ca lipseste ceva acolo, raspunsul de trei ori incercat e ca nu
            lipseste. */}
        {/* Pro vinde liniștea, nu AI-ul (vezi reports/Abonamentul Pro Cherrypic.md):
            titlul e rezultatul pentru om, subtitlul spune cei doi piloni. */}
        <h3 className="premium-lead">{tr(premium ? 'premium.lead.active' : 'premium.cp.headline')}</h3>
        {premium && <TrialStatusLine plan={plans.find(p => p.id === activeProductId) ?? null} />}
        {premium && <ProThisMonth variant="panel" />}
        {!premium && <p className="premium-personal">{tr('premium.cp.subhead')}</p>}
        {/* Pe galeria omului, nu o listă de funcții: câte poze ar decide Lumi singură chiar acum. */}
        {!premium && personal === 'waiting' && <p className="premium-personal">{tr('premium.personal', { count: waitingCount })}</p>}
        {/* La poarta de curățenie (Muse val 15, B-3): de ce e oprită acum și când revine gratuit. */}
        {!premium && personal === 'cleanup' && cleanupStatus.state === 'used' && (
          <p className="premium-personal">{tr('premium.personalCleanupUsed', { date: cleanupStatus.refreshOn.toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' }) })}</p>
        )}
        {!premium && personal === 'junk' && <p className="premium-personal">{tr('premium.personalClean', { count: junk.count, size: formatBytes(junk.bytes, locale) })}</p>}
        {/* Mereu un rând cu cifrele lui, și în ziua 1 (B-4): fără el, panoul putea fi complet generic. */}
        {!premium && personal === 'gallery' && photos.length > 0 && (
          <p className="premium-personal">{unread > 0
            ? tr('premium.personalGalleryOf', { read: photos.length.toLocaleString(intlTag(locale)), total: (photos.length + unread).toLocaleString(intlTag(locale)) })
            : tr('premium.personalGallery', { total: photos.length.toLocaleString(intlTag(locale)) })}</p>
        )}
        {!premium && trialPlan && <p className="premium-personal">{tr('premium.trialTop', { count: trialPlan.trialDays! })}</p>}
        {/* Randul de pret urmareste planul bifat, nu doar lunarul: altfel, cu
            anualul ales, scria in continuare "<pret lunar> pe luna" deasupra unui
            buton care incaseaza <pret anual> o data pe an. */}
        {!premium && !(mustChoose && !picked) && (picked ?? price) && (
          <p className="premium-price">
            {picked
              ? tr(picked.periodDays === 0 ? 'premium.price.tagOnce' : picked.periodDays > 31 ? 'premium.price.tagYear' : 'premium.price.tag', { price: picked.price })
              : tr('premium.price.tag', { price: price! })}
          </p>
        )}
        {/* Variantele de plată, sus: omul vede lunar / anual și butonul fără să
            dea scroll prin beneficii. Condițiile rămân lipite de buton. */}
        {/* Contextul momentului (ce tocmai a primit omul), DEASUPRA cumpărării: era randat sub
            ea, deci cea mai personală propoziție venea după buton (Muse val 3, T3-4). */}
        {context && !premium && <p className="premium-personal">{context}</p>}
        {!premium && isBillingAvailable() && (picked ?? (price || plans.length > 0)) && (
          <div className="premium-buy">
            {plans.length > 1 && (
              <fieldset className="premium-plans">
                <legend className="premium-group-head">{tr('premium.plans.title')}</legend>
                <div className="premium-plans-grid">
                {plans.map(plan => {
                  const isPicked = plan.id === picked?.id;
                  const savings = referencePlan && referencePlan.id !== plan.id
                    ? annualSavingsPercent(referencePlan, plan) : null;
                  const monthly = perMonthPrice(plan, locale);
                  return (
                    <label key={plan.id} className={isPicked ? 'premium-plan is-picked' : 'premium-plan'}>
                      <input
                        type="radio" name="premium-plan" value={plan.id} checked={isPicked}
                        onChange={() => setPickedPlanId(plan.id)}
                      />
                      <span className="premium-plan-body">
                        <b>
                          {tr(plan.periodDays === 0 ? 'premium.plan.lifetime' : plan.periodDays > 31 ? 'premium.plan.yearly' : 'premium.plan.monthly')}
                          {savings !== null && (
                            <i className="premium-plan-save" title={tr('premium.plan.saveTitle', { percent: savings })}>
                              {tr('premium.plan.save', { percent: savings })}
                            </i>
                          )}
                        </b>
                        <span className="premium-plan-price">{plan.price}</span>
                        {monthly && <span className="premium-plan-permonth mono">{tr('premium.plan.perMonth', { price: monthly })}</span>}
                        {plan.trialDays && (
                          <span className="premium-plan-trial">
                            {tr(plural(plan.trialDays, 'premium.plan.trial.one', 'premium.plan.trial.other'), { count: plan.trialDays })}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
                </div>
              </fieldset>
            )}
            <button
              className="btn-accent big premium-subscribe"
              disabled={busy || (mustChoose && !picked)}
              onClick={() => {
                setBusy(true); setFailed(false); setPending(false);
                void startSubscription(picked?.id)
                  .then(async outcome => {
                    if (outcome === 'purchased') {
                      // Anunțat și pentru cititorul de ecran: butonul apăsat dispare (Muse val 11, K4-8).
                      useStore.getState().setNotice(tr('premium.a11y.active'));
                      if (picked?.trialDays) {
                        logPaywall('trial_started', picked.id, Date.now(), picked.trialDays);
                        scheduleTrialReminder({ title: tr('lx.trialEnd.title', { count: 2 }), body: trialEndSub(tr, locale) });
                      }
                      const ev = purchaseEvent(picked?.id);
                      if (ev) logPaywall(ev, picked?.id ?? '');
                      await refreshEntitlement();
                    } else if (outcome === 'cancelled') logPaywall('purchase_cancelled', picked?.id ?? '');
                    else if (outcome === 'pending') { markPaymentPending(); setPending(true); }
                    // Un eșec după deschiderea fluxului (ex. ecranul Play închis de sistem) poate
                    // ascunde o plată reușită: întâi reîntrebăm Play (Muse val 3, T6-1).
                    else if (outcome === 'unavailable') { if (!(await refreshEntitlement())) setFailed(true); }
                  })
                  .finally(() => setBusy(false));
              }}
            >
              {busy
                ? tr('premium.subscribing')
                : mustChoose && !picked
                  ? tr('premium.pickPlan')
                : picked?.trialDays
                  ? tr(picked.periodDays > 31 ? 'premium.subscribe.trialYear' : 'premium.subscribe.trialMonth', { price: picked.price, count: picked.trialDays })
                  : picked?.periodDays === 0
                    ? tr('premium.subscribe.once', { price: picked.price })
                    : tr('premium.subscribe', { price: picked?.price ?? price! })}
            </button>
            {picked && (
              <p className="premium-terms">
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
            )}
            {/* Liniștea lângă buton (B-5), sub condiții: deasupra, patru casete împingeau planurile în afara ecranului. */}
            <p className="premium-terms">{tr('premium.cp.trust')}</p>
            {/* Starea de rezervă: Play a dat doar prețul (al lunarului, vezi
                BillingPlugin.price), nu și planurile. Butonul cumpără lunarul,
                deci condițiile lunarului rămân lipite de el (Muse val 1, R15-1). */}
            {!picked && !mustChoose && price && (
              <p className="premium-terms">{tr('premium.renewal.monthly', { price })}</p>
            )}
            <button className="ghost premium-restore" onClick={() => { logPaywall('paywall_dismissed', 'not_now'); setOpen(false); }}>{tr('premium.notNow')}</button>
          </div>
        )}

        {/* Dovada inaintea cererii. Blocul se randeaza singur ca nimic atunci
            cand n-are destule date (sub doua sesiuni) — vezi LifetimeProof.
            Locul lui e SUS, imediat dupa pret: e singura parte din ecran care
            nu promite nimic, ci raporteaza ce s-a intamplat deja pe telefonul
            asta, si tocmai de-aia cantareste mai mult decat cele sapte
            beneficii de sub ea. */}
        <LifetimeProof locale={locale} premium={premium} />
        {!premium && !(isBillingAvailable() && (picked ?? (price || plans.length > 0))) && (
          <button className="ghost premium-restore" onClick={() => { logPaywall('paywall_dismissed', 'not_now'); setOpen(false); }}>{tr('premium.notNow')}</button>
        )}

        {/* Doi piloni, nu o listă de funcții. „AI decide tot” singur nu se vinde
            (gratuit decide deja pozele sigure); se vinde acțiunea în masă și
            filmul fără semnătură — tiparul care chiar se plătește în categorie. */}
        <section className="premium-group">
          <h4 className="premium-group-head">{tr('premium.cp.pillar.pilot')}</h4>
          <div className={highlightedPerk === 'auto' ? 'premium-perk is-wanted' : 'premium-perk'}>
            <i aria-hidden="true"><Icon name="sparkle" size={18} /></i>
            <span><b>{tr('premium.cp.auto.title')}</b><span>{tr('premium.cp.auto.sub')}</span>{autoCondition && <span>{autoCondition}</span>}</span>
          </div>
          <div className={highlightedPerk === 'accept' ? 'premium-perk is-wanted' : 'premium-perk'}>
            <i aria-hidden="true"><Icon name="check" size={18} /></i>
            <span><b>{tr('premium.cp.accept.title')}</b><span>{tr('premium.cp.accept.sub')}</span></span>
          </div>
          <div className={highlightedPerk === 'cleanup' ? 'premium-perk is-wanted' : 'premium-perk'}>
            <i aria-hidden="true"><Icon name="trash" size={18} /></i>
            <span><b>{tr('premium.cp.cleanup.title')}</b><span>{tr('premium.cp.cleanup.sub')}</span></span>
          </div>
          <div className="premium-perk">
            <i aria-hidden="true"><Icon name="clock" size={18} /></i>
            <span><b>{tr('premium.cp.weekly.title')}</b><span>{tr('premium.cp.weekly.sub')}</span></span>
          </div>
          {/* AI-ul online apare doar când serverul chiar e pornit în build: un
              abonament nu are voie să promită o funcție care nu există. */}
          {cloudAvailable() && (
            <div className={highlightedPerk === 'cloud' ? 'premium-perk is-wanted' : 'premium-perk'}>
              <i aria-hidden="true">☁</i>
              <span><b>{tr('premium.cp.cloud.title', { n: FREE_CLOUD_WRITES })}</b><span>{tr('premium.cp.cloud.sub', { n: FREE_CLOUD_WRITES })}</span></span>
            </div>
          )}
        </section>
        <section className="premium-group">
          <h4 className="premium-group-head">{tr('premium.cp.pillar.studio')}</h4>
          <div className={highlightedPerk === 'film' ? 'premium-perk is-wanted' : 'premium-perk'}>
            <i aria-hidden="true"><Icon name="film" size={18} /></i>
            <span><b>{tr('premium.cp.film.title')}</b><span>{tr('premium.cp.film.sub')}</span></span>
          </div>
          {/* „Stiluri avansate în editor” NU se vinde aici: editorul de stiluri nu
              are încă ecran (setEditAdjustments fără apelanți UI, raport val2-09).
              Pe ecranul de plată apare doar ce omul primește chiar acum. Când
              editorul există, rândul revine (cheile premium.cp.styles.* sunt păstrate). */}
          <div className={highlightedPerk === 'album' ? 'premium-perk is-wanted' : 'premium-perk'}>
            <i aria-hidden="true"><Icon name="copy" size={18} /></i>
            <span><b>{tr('premium.cp.album.title')}</b><span>{tr('premium.cp.album.sub')}</span></span>
          </div>
        </section>

        {/* Un abonat nu are de ce sa vada cat i-a mai ramas dintr-un plafon pe
            care nu-l mai are — vezi remainingFreePhotos(), care intoarce Infinity. */}
        <section className="premium-group premium-free">
          <h4 className="premium-group-head">{tr('premium.section.free')}</h4>
          <div className="premium-perk">
            <i aria-hidden="true"><CheckIcon /></i>
            <span>
              <b>{tr('premium.perk.local.title')}</b>
              <span>{tr('premium.perk.local.sub')}</span>
            </span>
          </div>
          {/* Motorul care invata, numit — si spus pe fata ca nu se plateste.
              Pana la runda asta, singura functie pe care n-o are niciun
              concurent mobil nu aparea nicaieri pe ecranul de vanzare, nici
              macar ca lucru gratuit. Un lucru fara nume nu se recomanda. */}
          <div className="premium-perk">
            <i aria-hidden="true"><CheckIcon /></i>
            <span>
              <b>{tr('premium.perk.engine.title', { name: tr('engine.name') })}</b>
              <span>{tr('premium.perk.engine.sub')}</span>
            </span>
          </div>
          {/* Promisiunea publică: ce e gratuit azi nu se mută după paywall mâine. */}
          <div className="premium-perk">
            <i aria-hidden="true"><CheckIcon /></i>
            <span>
              <b>{tr('premium.cp.promise.title')}</b>
              <span>{tr('premium.cp.promise.sub')}</span>
            </span>
          </div>
        </section>

        {/* Contorul de export a dispărut odată cu plafonul (isExportCapEnforced). */}
        {isExportCapEnforced() && <div className="premium-usage">
          {premium ? (
            <b>{tr('premium.usage.titlePremium', { count: photosUsed })}</b>
          ) : (
            <>
              <span className="premium-usage-label mono">{tr('premium.usage.label')}</span>
              <b>{tr('premium.usage.title', { count: photosUsed, limit: FREE_PHOTOS_PER_MONTH })}</b>
              {/* Bara e doar vizuala: cifrele exacte sunt deja in randul de
                  deasupra, iar o bara cu rol de progressbar intr-un card pe
                  care nimeni nu-l parcurge cu tastatura n-ar fi citita oricum. */}
              <span className="premium-usage-bar" aria-hidden="true">
                <span style={{ width: `${Math.min(100, Math.round((photosUsed / FREE_PHOTOS_PER_MONTH) * 100))}%` }} />
              </span>
              {/* "2 din 1 persoane inrolate" — raportat de utilizator dupa ce a
                  iesit din abonament. Plafonul isi face treaba (nu se mai poate
                  adauga nimeni, vezi canEnrollAnotherPersonFree), iar profilurile
                  facute deja raman ale lui cu buna stiinta: un abonament expirat
                  n-are voie sa ia ostatica munca omului, acelasi principiu ca la
                  dosarul privat. Doar propozitia era imposibila. */}
              <span>{persons.length > FREE_ENROLLED_PERSONS
                ? tr('premium.usage.persons.over', { count: persons.length, limit: FREE_ENROLLED_PERSONS })
                : tr('premium.usage.persons', { count: persons.length, limit: FREE_ENROLLED_PERSONS })}</span>
            </>
          )}
        </div>}

        {premium ? (
          /* Starea care lipsea complet: confirmare, si de unde se gestioneaza
             abonamentul. Anularea se face DOAR din Google Play — asa cere Play,
             si oricum aplicatia n-are cum s-o faca in locul lui. */
          <>
            {/* CALEA INAPOI, si e bugul cel mai scump din ecranul asta: cine
                lovea o poarta, platea, si primea confirmarea... si atat. Functia
                pentru care tocmai platise nu pornea; trebuia sa inchida ecranul
                si s-o caute din nou in meniu. Vezi ui/premiumResume.ts. */}
            {resume && (
              <button
                className="btn-accent big premium-resume"
                onClick={() => {
                  setOpen(false);
                  resume.run(useStore.getState());
                  if (resume.nav === 'albumCard') requestAnimationFrame(() => document.getElementById('rc-year-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
                }}
              >
                {tr(resume.labelKey)}
              </button>
            )}
            {/* Trecerea pe anual, doar pentru abonatul lunar (switchOffer e
                null in orice alta stare). Textul spune exact ce se intampla cu
                banii: diferenta o calculeaza Google Play din zilele deja
                platite — aplicatia nu promite nicio cifra a ei. Dupa o trecere
                reusita reintrebam planul activ, ca randul sa dispara singur:
                omul e anual acum, n-are unde trece a doua oara. */}
            {/* „Decid tot” e funcția pentru care se plătește, dar plata nu o pornea: trebuia găsită separat
                în Setări. Un buton, nu o pornire automată; frâna de siguranță rămâne și se spune. */}
            {autonomy !== 'all' && (
              <button className={resume ? 'ghost premium-restore' : 'btn-accent big premium-resume'} onClick={() => { writeAutonomy('all'); setAutonomyState('all'); }}>
                {tr('premium.auto.turnOn')}
              </button>
            )}
            {autonomy === 'all' && <p className="premium-soon" role="status">{autoCondition ?? tr('premium.auto.on')}</p>}
            {switchOffer && (
              <section className="premium-group">
                <div className="premium-perk">
                  <i aria-hidden="true"><Icon name="clock" size={18} /></i>
                  <span><b>{tr('premium.switch.title')}</b><span>{tr('premium.switch.sub')}</span></span>
                </div>
                <button
                  className="btn-accent big premium-subscribe"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true); setFailed(false); setPending(false);
                    void startSubscription(switchOffer.plan.id)
                      .then(async outcome => {
                        if (outcome === 'purchased') {
                          const ev = purchaseEvent(switchOffer.plan.id);
                          if (ev) logPaywall(ev, switchOffer.plan.id);
                          await refreshEntitlement();
                          const again = await queryActiveProductAnswer();
                          if (again.answered) setActiveProductId(again.productId);
                        } else if (outcome === 'pending') { markPaymentPending(); setPending(true); }
                        else if (outcome === 'unavailable') { if (!(await refreshEntitlement())) setFailed(true); }
                      })
                      .finally(() => setBusy(false));
                  }}
                >
                  {busy ? tr('premium.subscribing') : tr('premium.switch.cta', { price: switchOffer.plan.price })}
                </button>
                {failed && <p className="premium-soon" role="alert">{tr('premium.failed')}</p>}
                {pending && <p className="premium-soon" role="status">{tr('premium.pending')}</p>}
              </section>
            )}
            <p className="premium-soon" role="status">{tr('premium.manage')}</p>
            <a className="ghost premium-restore" href={SUBSCRIPTIONS_URL} target="_blank" rel="noreferrer">{tr('lx.trialEnd.manage')}</a>
          </>
        ) : isBillingAvailable() ? (
          <>
            {failed && <p className="premium-soon" role="alert">{tr('premium.failed')}</p>}
            {pending && <p className="premium-soon" role="status">{tr('premium.pending')}</p>}
            {/* Restaurarea NU atarna de pret sau de planuri: cine si-a schimbat
                telefonul vine exact aici, iar daca interogarea de produse a
                esuat trecator, butonul de cumparare poate lipsi — dar omul
                acela a platit deja, si „in curand" ar fi o minciuna pentru el. */}
            <button
              className="ghost premium-restore"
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
            {restored === 'none' && <p className="premium-soon" role="status">{tr('premium.restore.none')}</p>}
            {restored === 'error' && <p className="premium-soon" role="alert">{tr('premium.restore.error')}</p>}
            {!picked && !price && !plans.length && (loadingPlans ? <p className="premium-soon" role="status">{tr('premium.loading')}</p> : playSilent ? (
              <div className="premium-soon" role="alert">
                <p>{tr('premium.offline')}</p>
                <button className="ghost" onClick={() => setReload(n => n + 1)}>{tr('premium.retry')}</button>
              </div>
            ) : <p className="premium-soon">{tr('premium.soon')}</p>)}
            <p className="premium-soon">{tr('premium.cp.indie')}</p>
          </>
        ) : (
          <p className="premium-soon">{tr('premium.soon')}</p>
        )}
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
    return <p className="premium-personal premium-trial-line">{tr(left === 1 ? 'premium.trialLine.one' : 'premium.trialLine.other', { count: left, date })}{price}</p>;
  }
  if (now >= end && now - end <= 7 * 86_400_000) return <p className="premium-personal premium-trial-line">{tr('premium.trialDone', { date })}</p>;
  return null;
}

/** Data primei plăți după probă, în limba omului (calculată pe telefon din zilele probei date de Play). */
export function firstPaymentDate(trialDays: number, locale: string, now = Date.now()): string {
  return new Intl.DateTimeFormat(intlTag(locale), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(now + trialDays * 86_400_000));
}
