import { forwardRef, type PointerEventHandler, type ReactNode, type SyntheticEvent } from 'react';
import type { PhotoView } from '../state/store';
import { Thumb } from './Thumb';
import { correctGeo, type Fit } from './sortFit';

export interface StageSize { w: number; h: number }

/**
 * lumin/SortCard.tsx
 * O poză din pachetul de sortare, pe tot ecranul. Fundalul e previzualizarea de 24 px deja
 * ținută în memorie, întinsă și estompată: nicio imagine mare în plus, iar tragerea mișcă un
 * singur strat gata desenat.
 */
export const SortCard = forwardRef<HTMLDivElement, {
  photo: PhotoView; top: boolean; flying: boolean; dragging: boolean; fit: Fit;
  /** Dimensiunile s-au aflat (sau s-a aflat că lipsesc): până atunci se vede doar fundalul, nu un salt. */
  known: boolean;
  toggled: boolean; onGeo: () => void; transform?: string; intent: 'keep' | 'drop' | 'later' | null; children?: ReactNode;
  onPointerDown?: PointerEventHandler<HTMLElement>; onPointerMove?: PointerEventHandler<HTMLElement>;
  onPointerUp?: PointerEventHandler<HTMLElement>; onPointerCancel?: PointerEventHandler<HTMLElement>;
}>(function SortCard({ photo, top, flying, dragging, fit, known, toggled, onGeo, transform, intent, children, ...pointer }, ref) {
  // Imaginea chiar afișată are ultimul cuvânt (rotiri, decupaje); previzualizarea de 24 px nu e destul de exactă.
  const onLoad = (e: SyntheticEvent<HTMLElement>) => {
    const img = e.target as HTMLImageElement;
    if (!(img instanceof HTMLImageElement) || img.naturalWidth < 64 || !img.naturalHeight) return;
    if (correctGeo(photo.id, img.naturalWidth / img.naturalHeight)) onGeo();
  };
  return (
    <div ref={ref} className={`lx-card-photo v38s-card ${top ? 'top' : 'under'}${flying ? ' flying' : ''}${dragging ? ' dragging' : ''}`}
      style={transform ? { transform } : undefined} aria-hidden={top ? undefined : true} {...pointer}>
      {photo.lqip && <span className="v38s-bg" aria-hidden="true" style={{ backgroundImage: `url("${photo.lqip}")` }} />}
      <div className={`v38s-photo ${fit.mode}${known ? '' : ' waiting'}${toggled ? ' toggled' : ''}`} style={{ ['--pos' as string]: fit.position }} onLoadCapture={onLoad}>
        <Thumb id={photo.id} lqip={photo.lqip} edits={photo.edits} full className="v38s-img" />
      </div>
      {top && <>
        <i className={`v38s-tint keep${intent === 'keep' ? ' on' : ''}`} aria-hidden="true" />
        <i className={`v38s-tint drop${intent === 'drop' ? ' on' : ''}`} aria-hidden="true" />
        <i className={`v38s-tint later${intent === 'later' ? ' on' : ''}`} aria-hidden="true" />
        {children}
      </>}
    </div>
  );
});

/**
 * Tragerea, desenată direct (fără React): culoarea și ștampila cresc cu distanța, iar poza
 * următoare vine spre ochi. Doar `transform` și `opacity`.
 */
export function paintDrag(stage: HTMLElement | null, dx: number, dy: number, commit: number): void {
  if (!stage) return;
  const up = -dy > Math.abs(dx);
  const far = Math.min(1, Math.max(0, ((up ? -dy : Math.abs(dx)) - 12) / (commit - 12)));
  const side = up ? 'later' : dx > 0 ? 'keep' : 'drop';
  for (const name of ['keep', 'drop', 'later'] as const) {
    const k = name === side ? far : 0;
    const tint = stage.querySelector<HTMLElement>(`.v38s-tint.${name}`), stamp = stage.querySelector<HTMLElement>(`.v38s-stamp.${name}`);
    if (tint) tint.style.opacity = String(k);
    if (stamp) { stamp.style.opacity = String(k); stamp.style.transform = `scale(${0.7 + 0.3 * k})`; }
  }
  const under = stage.querySelector<HTMLElement>('.v38s-card.under');
  if (under) under.style.transform = `scale(${0.93 + 0.07 * far})`;
}

/** Înapoi la regulile din foaia de stil (cardul s-a întors sau zboară). */
export function clearDrag(stage: HTMLElement | null): void {
  stage?.querySelectorAll<HTMLElement>('.v38s-tint, .v38s-stamp, .v38s-card.under').forEach(el => { el.style.opacity = ''; el.style.transform = ''; });
}
