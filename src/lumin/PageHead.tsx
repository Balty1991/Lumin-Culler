import { useLx } from './lxStore';
import { useTr } from './context';
import { haptic } from '../core/device';

/**
 * lumin/PageHead.tsx
 * Bucățile comune ale antetelor: rândul de sub titlu care spune la ce folosește
 * ecranul (cerut: „nu e clar ce arată fiecare pagină”) și rotița Setărilor, în
 * același loc pe fiecare ecran principal.
 */
export function PageIntro({ textKey }: { textKey: string }) {
  const tr = useTr();
  return <p className="lx-page-sub">{tr(textKey)}</p>;
}

export function GearIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  );
}

/** Rotița Setărilor în rândul antetului (Galeria are sus căutarea, deci nu poate sta plutitoare). */
export function SettingsGear() {
  const tr = useTr();
  return (
    <button className="lx-icon-btn lx-gear-inline" onClick={() => { haptic('tick'); useLx.getState().setTab('settings'); }} aria-label={tr('lx.nav.settings')}>
      <GearIcon />
    </button>
  );
}
