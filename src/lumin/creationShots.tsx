import { useEffect, useRef, useState, type RefObject } from 'react';
import type { PhotoView } from '../state/store';
import { getCachedThumbUrl } from '../core/thumbUrlCache';
import { faceCrop, readFaces, rememberFaces, type FaceBox } from './faceCover';
import { Thumb } from './Thumb';

/**
 * lumin/creationShots.tsx
 * Pozele din previzualizările Creațiilor: decupate după fețe (o fâșie îngustă dintr-o poză lată
 * tăia exact oamenii) și desenate doar când se apropie de ecran.
 */
const boxes = new Map<string, Promise<readonly FaceBox[]>>();
/** Fețele unei poze, citite o dată; `faceCount` în cheie, ca o poză abia analizată să se recitească. */
function facesOfPhoto(p: Pick<PhotoView, 'id' | 'faceCount'>): Promise<readonly FaceBox[]> {
  if (!p.faceCount) return Promise.resolve([]);
  const key = `${p.id}:${p.faceCount}`;
  let got = boxes.get(key);
  if (!got) { if (boxes.size > 400) boxes.clear(); got = readFaces(p.id); boxes.set(key, got); }
  return got;
}

/** O poză care umple locul dat, cu fețele în cadru. */
export function Shot({ photo, className = '', full = false }: { photo: Pick<PhotoView, 'id' | 'faceCount' | 'lqip' | 'edits'>; className?: string; full?: boolean }) {
  const box = useRef<HTMLSpanElement>(null);
  const [faces, setFaces] = useState<readonly FaceBox[]>([]);
  const { id, faceCount } = photo;
  useEffect(() => {
    let alive = true;
    void facesOfPhoto({ id, faceCount }).then(f => { if (alive) setFaces(f); });
    return () => { alive = false; };
  }, [id, faceCount]);
  const place = () => {
    const el = box.current, img = el?.querySelector('img');
    if (!el || !img?.naturalWidth || !el.clientWidth) return;
    const W = img.naturalWidth, H = img.naturalHeight, c = faceCrop(W, H, el.clientWidth, el.clientHeight, faces);
    const pct = (start: number, slack: number) => (slack > 0.5 ? (start / slack) * 100 : 50);
    el.style.setProperty('--at', `${pct(c.sx, W - c.sw)}% ${pct(c.sy, H - c.sh)}%`);
  };
  useEffect(place, [faces, id]);
  return <span ref={box} className={`v38-shot ${className}`} onLoadCapture={place}><Thumb id={id} lqip={photo.lqip} edits={photo.edits} full={full} /></span>;
}

/** S-a apropiat elementul de ecran? O dată adevărat, rămâne. */
export function useNear(ref: RefObject<Element>, margin = '400px'): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, near, margin]);
  return near;
}

async function thumbImage(p: PhotoView): Promise<HTMLImageElement | null> {
  const [url, faces] = await Promise.all([getCachedThumbUrl(p.id).catch(() => null), facesOfPhoto(p)]);
  if (!url) return null;
  const img = new Image();
  img.src = url;
  try { await img.decode(); return rememberFaces(img, faces); } catch { return null; }
}

/** Previzualizarea adevărată a unei creații, desenată de motorul ei din miniaturi. */
export function MiniCanvas({ photos, w, h, draw }: { photos: readonly PhotoView[]; w: number; h: number; draw: (ctx: CanvasRenderingContext2D, W: number, H: number, imgs: HTMLImageElement[]) => void | Promise<void> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef(draw);
  latest.current = draw;
  const key = photos.map(p => `${p.id}:${p.faceCount}`).join();
  const list = useRef(photos);
  list.current = photos;
  useEffect(() => {
    let alive = true;
    void Promise.all(list.current.map(thumbImage)).then(async got => {
      const c = ref.current, ctx = c?.getContext('2d');
      const imgs = got.filter((x): x is HTMLImageElement => !!x);
      if (!alive || !c || !ctx || !imgs.length) return;
      await latest.current(ctx, c.width, c.height, imgs);
    });
    return () => { alive = false; };
  }, [key, w, h]);
  return <canvas ref={ref} width={w} height={h} className="v38-mini" />;
}
