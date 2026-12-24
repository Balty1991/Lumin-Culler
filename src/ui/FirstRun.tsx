import { useEffect, useRef, useState } from 'react';
import { HowItWorks } from './HowItWorks';
import { useStore } from '../state/store';
import { isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { useModalFocusTrap } from './useModalFocusTrap';
import { LocaleToggle } from './LocaleToggle';
import { t } from '../i18n';
import '../lumin/v38-pro.css';
import exampleA from '../assets/v38/exemplu-a.webp';
import exampleB from '../assets/v38/exemplu-b.webp';
import exampleC from '../assets/v38/exemplu-c.webp';
import exampleD from '../assets/v38/exemplu-d.webp';
import { isClipPlatform } from '../core/clip/clipEngine';
import { dataMode, setDataMode, type DataMode } from '../lumin/dataMode';
import { Icon } from '../lumin/icons';
import { useLx } from '../lumin/lxStore';
import { galleryReadEstimate, readWholeGallery, stopGalleryReader } from '../lumin/galleryReader';
import { allowGalleryPrompt } from '../core/nativeMediaLibrary';
import { ENGINES, ESSENTIAL_ENGINES, engineReady, essentialMb, refreshEngines, useEngines } from '../lumin/engines';


/**
 * ui/FirstRun.tsx
 * Prima deschidere, într-un singur loc (înlocuiește bun-venitul în 6 pași și
 * ecranul de configurare): două ecrane, apoi antrenamentul din ui/TasteQuiz.tsx.
 *
 * 1. Ce face, arătat: patru cadre aproape la fel, unul rămâne.
 * 2. Accesul la poze, explicat înaintea dialogului Android, și rețeaua pentru AI-ul descărcat o dată.
 * Apoi direct „Prima privire” (lumin/SampleFlow.tsx), cu pozele lui.
 * Strictețea nu se mai cere la pornire (un ecran în plus înaintea valorii, Muse val 12, L1-9):
 * se alege din Setări.
 *
 * Gustul NU se învață aici, pe poze străine: oamenii își aleg pozele după
 * amintire și după cine e în ele, nu după calitate (vezi
 * reports/Direcție Lumin AI de sortare.md). Se învață imediat după import,
 * pe perechi din galeria lor, cu AI-ul ghicind înainte de fiecare răspuns.
 *
 * Reapare cât timp biblioteca e goală și nu rulează un import: cine a închis
 * selectorul fără să aleagă nimic nu ajunge într-o aplicație goală și mută.
 */
export function FirstRun({ onPickManually }: { onPickManually: () => void }) {
  const welcomeSeen = useStore(s => s.welcomeSeen);
  const dismissWelcome = useStore(s => s.dismissWelcome);
  // Doar „biblioteca e goală?” contează aici: un selector boolean nu mai redesenează
  // ecranul la fiecare lot de poze adăugat, ci doar când gol/plu se schimbă.
  const libraryEmpty = useStore(s => s.photos.length === 0);
  const progress = useStore(s => s.progress);
  const locale = useStore(s => s.locale);
  const tr = (key: string, params?: Record<string, string | number>) => t(locale, key, params);
  const [step, setStep] = useState(welcomeSeen ? 2 : 0);
  const [later, setLater] = useState(false);
  const [demo, setDemo] = useState(false);
  const [network, setNetwork] = useState<DataMode>('any');
  const ref = useRef<HTMLDivElement>(null);
  const open = !later && (!welcomeSeen || (libraryEmpty && !progress));
  useModalFocusTrap(ref, open);
  // L1-7: la prima pornire AI-ul de bază (CLIP) încă nu e descărcat — nu promitem „câteva secunde”.
  const engines = useEngines();
  const essentialReady = ENGINES.filter(e => ESSENTIAL_ENGINES.includes(e.id)).every(e => engineReady(e, engines.have));
  useEffect(() => { void refreshEngines().catch(() => undefined); }, []);
  if (!open) return null;

  const native = isNativeMediaLibraryAvailable();
  const askNetwork = native && isClipPlatform() && !essentialReady && dataMode() === null;
  const pick = () => {
    // A ales să aleagă singur: galeria întreagă nu se mai citește de la sine (o pornește
    // oricând cu „Continuă citirea” pe Azi).
    stopGalleryReader();
    allowGalleryPrompt();
    dismissWelcome();
    // Alegerea de mână nu are import în fundal: notificările se cer abia după primul
    // ritual terminat, când omul știe la ce folosesc (raportul de cercetare).
    onPickManually();
  };
  const auto = async () => {
    // Nimic nu pornește singur cât omul încă răspunde la dialogul Android.
    stopGalleryReader();
    allowGalleryPrompt();
    // Rețeaua se alege pe ecranul ăsta: fereastra separată (EnginesIntro) era al treilea ecran până
    // la prima poză. Prima privire nu așteaptă descărcarea.
    if (askNetwork) {
      setDataMode(network);
      void import('../lumin/clipBackfill').then(m => m.startClipBackfill(network === 'any')).catch(() => undefined);
    }
    dismissWelcome();
    setLater(true);
    // Ecranul „Prima privire” se deschide abia după răspunsul la dialogul Android (cererea listei de
    // aici îl arată): dialogul cădea altfel peste progres. Estimarea pentru restul galeriei stă pe
    // cardul rezultatului, unde omul chiar hotărăște dacă o pornește.
    await galleryReadEstimate();
    useLx.getState().setWorkMode(true);
    // Notificările NU se mai cer aici (Muse val 17, D7): trei cereri înainte de orice valoare, iar
    // un refuz timpuriu e definitiv. Se cer la „Analizează toată galeria”, când motivul e concret
    // (lumin/fullReadStart.ts).
    void readWholeGallery(true);
  };
  // „Mai târziu” înseamnă chiar mai târziu (raportat: „am dat mai târziu și a început să
  // adauge toată galeria”): nimic nu se citește singur până nu pornește omul citirea.
  const skip = () => { stopGalleryReader(); dismissWelcome(); setLater(true); };

  return (
    <div className="v3-screen fr rc" role="dialog" aria-modal="true" aria-label={tr('fr.title')} data-back-exit={step === 0 && !demo ? '' : undefined} ref={ref} tabIndex={-1}>
      <div className={step === 0 ? 'v38p-fr is-hero' : 'v38p-fr'}>
        <span className="sr-only" role="status" aria-live="polite">{tr('welcome.progress', { current: step === 0 ? 1 : 2, total: 2 })}</span>

        {step === 0 && (
          <section className="v38p-fr-intro" key="intro">
            {/* Aceeași scenă ca „Prima privire”: patru cadre aproape la fel, una rămâne. Pozele sunt un
                exemplu generat, spus pe ecran; ale omului apar după ce dă accesul. */}
            <img className="v38p-full" src={exampleA} alt="" />
            <span className="v38p-shade" aria-hidden="true" />
            <div className="v38p-top">
              <span className="v38p-brand"><img src="icon-192.png" alt="" />Cherrypic</span>
              <LocaleToggle />
            </div>
            <div className="v38p-over">
              <span className="v38p-tag">{tr('v38.pro.fr.example')}</span>
              <h1 className="v38p-h1">{tr('v38.pro.fr.title')}</h1>
              <div className="v38p-frames" aria-hidden="true">
                <span className="is-best"><img src={exampleA} alt="" /><i><Icon name="check" size={16} /></i></span>
                {[exampleB, exampleC, exampleD].map(src => <span key={src} className="is-out"><img src={src} alt="" /></span>)}
              </div>
              <p className="v38p-sub">{tr('v38.pro.fr.sub')}</p>
              <button className="v38p-cta" onClick={() => setStep(2)}>{tr('v38.pro.fr.start')}</button>
              <button className="v38p-link" onClick={() => setDemo(true)}>{tr('fr.demo.open')}</button>
            </div>
            {demo && <HowItWorks tr={tr} onClose={() => setDemo(false)} />}
          </section>
        )}

        {step === 2 && (
          <section className="v38p-fr-photos" key="photos">
            <div className="v38p-top plain">
              <button className="v38p-round plain" data-back onClick={() => setStep(0)} aria-label={tr('v38.pro.fr.back')}><span aria-hidden="true">‹</span></button>
              <button className="v38p-textbtn" onClick={skip}>{tr('fr.later')}</button>
            </div>
            <h2 className="v38p-h1 dark">{tr(native ? 'v38.pro.fr.photosTitle' : 'v38.pro.fr.pickTitle')}</h2>
            {/* Prima frică a unui om nou (testul cu un om de 64 de ani): „îmi șterge pozele?”.
                Spus și pe ecranul unde dă acces la galerie, nu doar pe primul. */}
            <ul className="v38p-points">
              <li><Icon name="faces" size={24} /><span><b>{tr(native ? 'v38.pro.fr.p1' : 'v38.pro.fr.p1pick')}</b>{tr(native ? 'v38.pro.fr.p1sub' : 'fr.photos.leadPick')}</span></li>
              <li><Icon name="lock" size={24} /><span><b>{tr('v38.pro.fr.p2')}</b>{tr('v38.pro.fr.p2sub')}</span></li>
              <li><Icon name="heart" size={24} /><span><b>{tr('v38.pro.fr.p3')}</b>{tr('v38.pro.fr.p3sub')}</span></li>
            </ul>
            {native && <p className="v38p-note">{tr('v38.pro.fr.android')}</p>}
            {askNetwork && (
              <fieldset className="v38p-net">
                <legend>{tr('v38.pro.fr.net', { mb: Math.round(essentialMb() / 10) * 10 })}</legend>
                {(['any', 'wifi'] as const).map(m => (
                  <label key={m} className={network === m ? 'on' : ''}>
                    <input type="radio" name="fr-net" checked={network === m} onChange={() => setNetwork(m)} />
                    {tr(m === 'any' ? 'v38.pro.fr.netAny' : 'lx.intro.wifi')}
                  </label>
                ))}
              </fieldset>
            )}
            <div className="v38p-foot">
              {/* Pe telefon, principalul e citirea galeriei (de la cele noi); alegerea manuală rămâne a doua. */}
              {native ? (
                <>
                  <button className="v38p-cta" onClick={() => void auto()}>{tr('v38.pro.fr.go')}</button>
                  <button className="v38p-link dark" onClick={pick}>{tr('setup.pick')}</button>
                </>
              ) : <button className="v38p-cta" onClick={pick}>{tr('setup.pick')}</button>}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
