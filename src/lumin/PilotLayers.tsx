import { lazy, Suspense } from 'react';
import { usePilotUi } from './pilotUi';

const PilotCheck = lazy(() => import('./PilotCheck').then(m => ({ default: m.PilotCheck })));
const PilotReport = lazy(() => import('./PilotReport').then(m => ({ default: m.PilotReport })));
const BlindTest = lazy(() => import('./BlindTest').then(m => ({ default: m.BlindTest })));
const Lesson = lazy(() => import('./Lesson').then(m => ({ default: m.Lesson })));
const LikesSheet = lazy(() => import('./LikesSheet').then(m => ({ default: m.LikesSheet })));

/** Ecranele Pilotului Pro și ale dovezii, montate o singură dată în LuminApp; se încarcă abia la deschidere. */
export function PilotLayers() {
  const open = usePilotUi(s => s.open);
  if (!open) return null;
  return <Suspense fallback={null}>{open === 'check' ? <PilotCheck /> : open === 'blind' ? <BlindTest /> : open === 'lesson' ? <Lesson /> : open === 'likes' ? <LikesSheet /> : <PilotReport />}</Suspense>;
}
