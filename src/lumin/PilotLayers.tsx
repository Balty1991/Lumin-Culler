import { lazy, Suspense } from 'react';
import { usePilotUi } from './pilotUi';

const PilotCheck = lazy(() => import('./PilotCheck').then(m => ({ default: m.PilotCheck })));
const PilotReport = lazy(() => import('./PilotReport').then(m => ({ default: m.PilotReport })));

/** Ecranele Pilotului Pro, montate o singură dată în LuminApp; se încarcă abia la deschidere. */
export function PilotLayers() {
  const open = usePilotUi(s => s.open);
  if (!open) return null;
  return <Suspense fallback={null}>{open === 'check' ? <PilotCheck /> : <PilotReport />}</Suspense>;
}
