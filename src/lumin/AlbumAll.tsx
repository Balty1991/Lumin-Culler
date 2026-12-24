import { useEffect, useRef, useState } from 'react';
import { useLayerA11y } from '../ui/useLayerA11y';
import { PageArt, usePageLoad, type AlbumSheet, type PageLoad } from './AlbumPages';
import { useTr } from './context';
import { useNear } from './creationShots';
import { Icon } from './icons';

/**
 * lumin/AlbumAll.tsx
 * „Toate paginile”: albumul dintr-o privire. O pagină ținută apăsat se ia și se mută; aceeași mutare o fac
 * și săgețile de sub ea. Coperta stă pe locul ei. Fără `onMove` (povestea copilului), ordinea e a timpului.
 */
const HOLD_MS = 260;

function Mini({ sheet, load, label }: { sheet: AlbumSheet; load: PageLoad; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const near = useNear(box, '300px');
  return <div ref={box} className="v40-mini"><PageArt sheet={sheet} near={near} load={load} label={label} px={360} /></div>;
}

export function AlbumAll({ sheets, label, onOpen, onMove, onClose }: { sheets: readonly AlbumSheet[]; label: (i: number) => string; onOpen: (i: number) => void; onMove?: (from: number, to: number) => void; onClose: () => void }) {
  const tr = useTr();
  const layer = useLayerA11y<HTMLDivElement>();
  const load = usePageLoad(480);
  const grid = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState('');
  const drag = useRef<{ from: number; to: number; x: number; y: number; zoom: number; on: boolean; timer: number; id: number; boxes: DOMRect[]; tiles: HTMLElement[] } | null>(null);
  const moved = useRef(false);

  // Cât pagina e în mână, lista nu derulează (React ascultă pasiv, deci aici, direct).
  useEffect(() => {
    const el = grid.current;
    const hold = (e: TouchEvent) => { if (drag.current?.on) e.preventDefault(); };
    el?.addEventListener('touchmove', hold, { passive: false });
    return () => { el?.removeEventListener('touchmove', hold); if (drag.current) clearTimeout(drag.current.timer); };
  }, []);

  const start = (i: number, e: React.PointerEvent<HTMLElement>) => {
    if (!onMove || i === 0 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const el = e.currentTarget, tiles = Array.from(grid.current!.children) as HTMLElement[];
    moved.current = false;
    const id = e.pointerId;
    drag.current = {
      from: i, to: i, x: e.clientX, y: e.clientY, zoom: 1, on: false, id, tiles, boxes: [],
      timer: window.setTimeout(() => {
        const d = drag.current;
        if (!d) return;
        d.on = true; moved.current = true;
        d.boxes = tiles.map(t => t.getBoundingClientRect());
        // „Text mare” mărește pagina: transform-ul se socotește în unitățile ei.
        d.zoom = d.boxes[i].width / (tiles[i].offsetWidth || 1) || 1;
        tiles[i].classList.add('held');
        try { el.setPointerCapture(id); } catch { /* degetul s-a ridicat deja */ }
      }, HOLD_MS)
    };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.on) { if (Math.hypot(dx, dy) > 10) { clearTimeout(d.timer); drag.current = null; } return; }
    d.tiles[d.from].style.transform = `translate(${dx / d.zoom}px, ${dy / d.zoom}px) scale(1.06)`;
    const b = d.boxes[d.from], cx = b.left + b.width / 2 + dx, cy = b.top + b.height / 2 + dy;
    let to = d.from, best = Infinity;
    d.boxes.forEach((r, i) => { if (!i) return; const far = Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy); if (far < best) { best = far; to = i; } });
    if (to === d.to) return;
    d.to = to;
    // Celelalte pagini se dau la o parte, exact pe locurile unde vor ajunge.
    d.tiles.forEach((t, i) => {
      if (i === d.from) return;
      const next = i > d.from && i <= to ? i - 1 : i < d.from && i >= to ? i + 1 : i;
      t.style.transform = next === i ? '' : `translate(${(d.boxes[next].left - d.boxes[i].left) / d.zoom}px, ${(d.boxes[next].top - d.boxes[i].top) / d.zoom}px)`;
    });
  };
  const go = (from: number, to: number) => { onMove?.(from, to); setSaid(tr('v40.album.moved', { page: to + 1 })); };
  const end = (keep: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    clearTimeout(d.timer);
    if (!d.on) return;
    for (const t of d.tiles) { t.style.transition = 'none'; t.style.transform = ''; }
    d.tiles[d.from].classList.remove('held');
    requestAnimationFrame(() => { for (const t of d.tiles) t.style.transition = ''; });
    if (keep && d.to !== d.from) go(d.from, d.to);
  };

  return (
    <div className="v40-all" role="dialog" aria-modal="true" aria-label={tr('v40.album.all')} ref={layer}>
      <header className="v39-alb-top"><button className="v39-x" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button></header>
      <div className="v39-alb-scroll">
        <h1>{tr('v40.album.all')}</h1>
        <p className="v39-alb-sub">{tr(onMove ? 'v40.album.all.sub' : 'v40.album.all.look')}</p>
        <div className="v40-grid" ref={grid}>
          {sheets.map((s, i) => (
            <div key={s.key} className="v40-tile">
              <button className="v40-tile-open" onPointerDown={e => start(i, e)} onPointerMove={move} onPointerUp={() => end(true)} onPointerCancel={() => end(false)}
                onContextMenu={e => e.preventDefault()} onClick={() => { if (moved.current) { moved.current = false; return; } onOpen(i); }} aria-label={label(i)}>
                <Mini sheet={s} load={load} label={label(i)} />
              </button>
              {onMove && (i > 0 ? <div className="v40-tile-go">
                <button disabled={i <= 1} onClick={() => go(i, i - 1)} aria-label={tr('v40.album.earlier', { page: label(i) })}><i aria-hidden="true" className="back" /></button>
                <button disabled={i >= sheets.length - 1} onClick={() => go(i, i + 1)} aria-label={tr('v40.album.later', { page: label(i) })}><i aria-hidden="true" /></button>
              </div> : <small>{label(0)}</small>)}
            </div>
          ))}
        </div>
        <p className="v40-said" aria-live="polite">{said}</p>
      </div>
    </div>
  );
}
