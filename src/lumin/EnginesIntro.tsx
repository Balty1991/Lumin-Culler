import './v38-pro.css';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { isClipPlatform } from '../core/clip/clipEngine';
import { useStore } from '../state/store';
import { useTr } from './context';
import { useLx } from './lxStore';
import { dataMode, deferEnginesPrompt, setDataMode, type DataMode } from './dataMode';
import { ENGINES, essentialMb, ENGINES_READY_EVENT } from './engines';

let laterThisRun = false;

/**
 * După instalare, ca permisiunile de Galerie și notificări: o fereastră care cere
 * descărcarea motoarelor AI (cât, ce primești, pe ce rețea). Cerut: „să știe
 * utilizatorii după instalare să activeze și să descarce imediat pachetele”.
 * „Mai târziu” o amână până la următoarea pornire. Drumul obișnuit nu mai trece pe aici (3.8): rețeaua
 * se alege pe ecranul de început; rămâne pentru cine a sărit peste el sau și-a ales singur pozele.
 */
export function EnginesIntro() {
  const tr = useTr();
  const welcomeSeen = useStore(s => s.welcomeSeen);
  const [chosen, setChosen] = useState(dataMode());
  const [later, setLater] = useState(laterThisRun);
  // Alegerea făcută pe ecranul de început (FirstRun) contează: fereastra nu mai apare a doua oară.
  if (chosen || dataMode() || later || !welcomeSeen || !isClipPlatform()) return null;
  // Doar ce trebuie înainte de prima privire; restul vine în fundal (descărcarea în trepte).
  const mb = essentialMb();
  const pick = (m: DataMode) => {
    setDataMode(m);
    setChosen(m);
    void import('./clipBackfill').then(x => x.startClipBackfill(m === 'any'));
    // Descărcarea și prima citire pe ecranul „Lucrez la galeria ta”, nu ascunse pe Azi.
    if (m === 'any') useLx.getState().setWorkMode(true);
    // Citirea încercată înainte de alegere stătea blocată pe motoare: o repornim pe loc. Pe date
    // mobile cu „Doar pe Wi-Fi” pornește cu modelele din aplicație (Muse val 12, L1-2).
    window.dispatchEvent(new Event(ENGINES_READY_EVENT));
  };
  return createPortal(
    <div className="lx rc v38p-sheet-layer" role="dialog" aria-modal="true" aria-labelledby="v38p-eng-title">
      <div className="v38p-sheet">
        <h2 className="v38p-h1 small dark" id="v38p-eng-title">{tr('lx.intro.title')}</h2>
        <p className="v38p-note">{tr('v38.pro.eng.body', { mb: Math.round(mb / 10) * 10 })}</p>
        {/* „Acum” rămâne prima alegere: nu toată lumea are Wi-Fi (cerut de om). */}
        <button className="v38p-cta" onClick={() => pick('any')}>{tr('lx.intro.any')}</button>
        <button className="v38p-second" onClick={() => pick('wifi')}>{tr('lx.intro.wifi')}</button>
        <button className="v38p-link dark" data-back onClick={() => { laterThisRun = true; deferEnginesPrompt(); setLater(true); window.dispatchEvent(new Event(ENGINES_READY_EVENT)); }}>{tr('lx.intro.later')}</button>
      </div>
    </div>,
    document.body
  );
}
