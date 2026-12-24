import './v40-album.css';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { PhotoView } from '../state/store';
import { drawAlbumPage, loadPageFonts, loadPagePhoto, PAGE_H, pageWidth, type PageSpec, type Placed } from './albumPage';
import { useTr } from './context';
import { Icon } from './icons';

/**
 * lumin/AlbumPages.tsx
 * Un album răsfoit cu degetul: pagina se întoarce din cotor, iar cea de dedesubt e deja acolo. Întoarcerea
 * e legată de derularea nativă (CSS `view-timeline`), deci urmează degetul fără JavaScript; WebView-urile
 * mai vechi și `prefers-reduced-motion` primesc derularea simplă. Desenul e același cu cel din PDF.
 */
export interface AlbumSheet { key: string | number; photos: PhotoView[]; spec: PageSpec }
const KEEP = 24;
export type PageLoad = (p: PhotoView) => Promise<HTMLImageElement | null>;

/** Pozele paginilor, ținute cât pentru câteva pagini în jur. */
export function usePageLoad(px = 1152): PageLoad {
  const cache = useRef(new Map<string, Promise<HTMLImageElement | null>>());
  const [load] = useState<PageLoad>(() => (p: PhotoView) => {
    const key = `${p.id}:${p.faceCount}:${JSON.stringify(p.edits ?? null)}`;
    let img = cache.current.get(key);
    if (!img) {
      img = loadPagePhoto(p.id, px, p.edits);
      cache.current.set(key, img);
      // Cele mai vechi pleacă: rămân cât pentru paginile din jur.
      if (cache.current.size > KEEP) cache.current.delete(cache.current.keys().next().value!);
    }
    return img;
  });
  return load;
}

export function PageArt({ sheet, near, load, label, onPhoto, px = 840 }: { sheet: AlbumSheet; near: boolean; load: PageLoad; label: string; onPhoto?: (p: PhotoView) => void; /** Lățimea pânzei. */ px?: number }) {
  const tr = useTr();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [placed, setPlaced] = useState<{ photo: PhotoView; at: Placed }[]>([]);
  const { photos, spec } = sheet, W = pageWidth(spec), wide = !!spec.wide;
  const key = photos.map(p => `${p.id}:${p.faceCount}`).join() + JSON.stringify(spec);
  useEffect(() => {
    if (!near) { setPlaced([]); return; }
    let alive = true;
    void (async () => {
      const got = await Promise.all(photos.map(async p => ({ p, img: await load(p) })));
      await loadPageFonts(`${spec.title ?? ''}${spec.line ?? ''}${spec.foot ?? ''}${spec.then?.title ?? ''}`);
      const c = canvas.current, ctx = c?.getContext('2d');
      if (!alive || !c || !ctx) return;
      const ok = got.filter((x): x is { p: PhotoView; img: HTMLImageElement } => !!x.img);
      ctx.setTransform(c.width / W, 0, 0, c.height / PAGE_H, 0, 0);
      ctx.imageSmoothingQuality = 'high';
      setPlaced(drawAlbumPage(ctx, ok.map(x => x.img), spec).map(at => ({ photo: ok[at.index].p, at })));
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, near, load]);
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <div className={`v39-page${near && placed.length ? ' on' : ''}${wide ? ' wide' : ''}`} role="group" aria-label={label}>
      {/* Fiecare pânză are 4 MB: povestea unui copil are zeci de pagini, deci doar cele de lângă deget. */}
      {near && <canvas key={wide ? 'w' : 'p'} ref={canvas} width={wide ? Math.round(px * 1.4) : px} height={Math.round((wide ? px * 0.7 : px) * PAGE_H / 1240)} role="img" aria-label={[spec.title, spec.sub, spec.line].filter(Boolean).join('. ') || label} />}
      {onPhoto && near && placed.map(({ photo, at: { rect: [x, y, w, h] } }, i) => (
        <button key={photo.id} className="v39-page-photo" style={{ left: pct(x, W), top: pct(y, PAGE_H), width: pct(w, W), height: pct(h, PAGE_H) }}
          onClick={() => onPhoto(photo)} aria-label={tr('v39.album.photo.edit', { index: i + 1, page: label })} />
      ))}
    </div>
  );
}

export function AlbumPages({ sheets, at, onAt, label, onPhoto, jump, count, onAll }: { /** Sari la pagina asta; un obiect nou = un salt nou. */ jump?: { to: number } | null; sheets: readonly AlbumSheet[]; at: number; onAt: (i: number) => void; label: (i: number) => string; onPhoto?: (p: PhotoView) => void; /** „Pagina 2 din 9”. */ count: string; onAll: () => void }) {
  const tr = useTr();
  const row = useRef<HTMLDivElement>(null);
  const load = usePageLoad();
  const n = sheets.length;
  const turnTo = (i: number, smooth: boolean) => {
    const el = row.current;
    if (el) el.scrollTo({ left: Math.max(0, Math.min(n - 1, i)) * el.clientWidth, behavior: smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' });
  };
  useEffect(() => { if (jump) turnTo(jump.to, false); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [jump]);
  // Pagina curentă vine de la observator, nu de la derulare: în timpul gestului nu rulează nimic.
  const tell = useRef(onAt);
  tell.current = onAt;
  useEffect(() => {
    const el = row.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(list => {
      for (const e of list) if (e.isIntersecting && e.intersectionRatio > 0.55) tell.current(Array.prototype.indexOf.call(el.children, e.target));
    }, { root: el, threshold: [0.56] });
    for (const c of el.children) io.observe(c);
    return () => io.disconnect();
  }, [n]);
  return (
    <>
      <div className="v40-book" ref={row}>
        {sheets.map((s, i) => (
          <div key={s.key} className={`v40-item${i === at ? ' now' : ''}`} style={{ zIndex: n - i } as CSSProperties} aria-hidden={i !== at}>
            <div className="v40-hold"><div className="v40-turn"><PageArt sheet={s} near={Math.abs(i - at) <= 1} load={load} label={label(i)} onPhoto={i === at ? onPhoto : undefined} /></div></div>
          </div>
        ))}
      </div>
      <div className="v40-nav">
        <button onClick={() => turnTo(at - 1, true)} disabled={at <= 0} aria-label={tr('v40.album.prev')}><i aria-hidden="true" className="back" /></button>
        <p aria-live="polite">{count}</p>
        <button onClick={() => turnTo(at + 1, true)} disabled={at >= n - 1} aria-label={tr('v40.album.next')}><i aria-hidden="true" /></button>
      </div>
      <button className="v40-all-btn" onClick={onAll}><Icon name="collage" size={18} />{tr('v40.album.all')}</button>
    </>
  );
}
