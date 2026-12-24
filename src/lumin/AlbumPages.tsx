import { useEffect, useRef, useState } from 'react';
import type { PhotoView } from '../state/store';
import { drawAlbumPage, loadPageFonts, loadPagePhoto, PAGE_H, PAGE_W, type PageSpec, type Placed } from './albumPage';
import { useTr } from './context';

/**
 * lumin/AlbumPages.tsx
 * Paginile unui album, răsfoite cu degetul: același desen ca în PDF, cu pozele de atins. Se desenează
 * doar pagina văzută și vecinele ei.
 */
export interface AlbumSheet { key: string | number; photos: PhotoView[]; spec: PageSpec }
const KEEP = 24;
type Load = (p: PhotoView) => Promise<HTMLImageElement | null>;

function PageArt({ sheet, near, load, label, onPhoto }: { sheet: AlbumSheet; near: boolean; load: Load; label: string; onPhoto?: (p: PhotoView) => void }) {
  const tr = useTr();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [placed, setPlaced] = useState<{ photo: PhotoView; at: Placed }[]>([]);
  const { photos, spec } = sheet;
  const key = photos.map(p => `${p.id}:${p.faceCount}`).join() + JSON.stringify(spec);
  useEffect(() => {
    if (!near) { setPlaced([]); return; }
    let alive = true;
    void (async () => {
      const got = await Promise.all(photos.map(async p => ({ p, img: await load(p) })));
      await loadPageFonts(`${spec.title ?? ''}${spec.line ?? ''}`);
      const c = canvas.current, ctx = c?.getContext('2d');
      if (!alive || !c || !ctx) return;
      const ok = got.filter((x): x is { p: PhotoView; img: HTMLImageElement } => !!x.img);
      ctx.setTransform(c.width / PAGE_W, 0, 0, c.height / PAGE_H, 0, 0);
      ctx.imageSmoothingQuality = 'high';
      setPlaced(drawAlbumPage(ctx, ok.map(x => x.img), spec).map(at => ({ photo: ok[at.index].p, at })));
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, near, load]);
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <div className={`v39-page${near && placed.length ? ' on' : ''}`} role="group" aria-label={label}>
      {/* Fiecare pânză are 4 MB: povestea unui copil are zeci de pagini, deci doar cele de lângă deget. */}
      {near && <canvas ref={canvas} width={840} height={1188} role="img" aria-label={[spec.title, spec.sub, spec.line].filter(Boolean).join('. ') || label} />}
      {onPhoto && near && placed.map(({ photo, at: { rect: [x, y, w, h] } }, i) => (
        <button key={photo.id} className="v39-page-photo" style={{ left: pct(x, PAGE_W), top: pct(y, PAGE_H), width: pct(w, PAGE_W), height: pct(h, PAGE_H) }}
          onClick={() => onPhoto(photo)} aria-label={tr('v39.album.photo.edit', { index: i + 1, page: label })} />
      ))}
    </div>
  );
}

export function AlbumPages({ sheets, at, onAt, label, onPhoto, jump }: { /** Sari la pagina asta (anii poveștii); un obiect nou = un salt nou. */ jump?: { to: number } | null; sheets: readonly AlbumSheet[]; at: number; onAt: (i: number) => void; label: (i: number) => string; onPhoto?: (p: PhotoView) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const cache = useRef(new Map<string, Promise<HTMLImageElement | null>>());
  const [load] = useState<Load>(() => (p: PhotoView) => {
    let img = cache.current.get(p.id);
    if (!img) {
      img = loadPagePhoto(p.id, 1152, p.edits);
      cache.current.set(p.id, img);
      // Cele mai vechi pleacă: rămân cât pentru paginile din jur.
      if (cache.current.size > KEEP) cache.current.delete(cache.current.keys().next().value!);
    }
    return img;
  });
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  useEffect(() => {
    const el = row.current, page = jump && el?.children[jump.to] as HTMLElement | undefined;
    if (el && page) el.scrollTo({ left: page.offsetLeft - (el.clientWidth - page.offsetWidth) / 2, behavior: 'instant' });
  }, [jump]);
  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = row.current;
      if (!el) return;
      const mid = el.scrollLeft + el.clientWidth / 2;
      const list = Array.from(el.children) as HTMLElement[];
      const i = list.reduce((best, c, k) => (Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid) < Math.abs(list[best].offsetLeft + list[best].offsetWidth / 2 - mid) ? k : best), 0);
      if (i !== at) onAt(i);
    });
  };
  return (
    <div className="v39-pages" ref={row} onScroll={onScroll}>
      {sheets.map((s, i) => <PageArt key={s.key} sheet={s} near={Math.abs(i - at) <= 1} load={load} label={label(i)} onPhoto={onPhoto} />)}
    </div>
  );
}
