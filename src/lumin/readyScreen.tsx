import { memo, type ComponentType } from 'react';

/**
 * lumin/readyScreen.tsx
 * Un ecran adus separat (ca `lazy`), care se poate cere din timp și, odată adus, se desenează direct,
 * fără să mai treacă prin ecranul de așteptare. `lazy` îl arăta o clipă și când codul era deja aici.
 */
export type ReadyScreen = ComponentType & { load: () => Promise<unknown> };

export function readyScreen(bring: () => Promise<ComponentType>): ReadyScreen {
  let Screen: ComponentType | null = null;
  let coming: Promise<unknown> | null = null;
  let failed: unknown = null;
  const load = () => {
    // Un eșec (fișier lipsă după o actualizare) nu se ține minte: următoarea deschidere încearcă din nou.
    coming ??= bring().then(c => { Screen = memo(c); failed = null; }, e => { coming = null; failed = e; throw e; });
    return coming;
  };
  const Ready = () => {
    if (Screen) return <Screen />;
    // Eroarea ajunge la plasa de erori a aplicației, ca la `lazy`.
    if (failed) { const e = failed; failed = null; throw e; }
    // React așteaptă promisiunea și încearcă din nou (Suspense).
    throw load().catch(() => undefined);
  };
  return Object.assign(memo(Ready) as unknown as ComponentType, { load });
}

/** Cât poate rămâne pe ecran fila veche: după atât, mai bine așteptarea fățișă decât o atingere fără răspuns. */
export const SCREEN_WAIT_MS = 400;
export function waitScreen(screen: ReadyScreen | undefined): Promise<unknown> {
  if (!screen) return Promise.resolve();
  return Promise.race([screen.load().catch(() => undefined), new Promise(r => setTimeout(r, SCREEN_WAIT_MS))]);
}
