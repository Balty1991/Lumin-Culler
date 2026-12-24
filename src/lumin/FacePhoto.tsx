import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { db } from '../core/db';
import type { PhotoView } from '../state/store';
import { Thumb } from './Thumb';

/**
 * lumin/FacePhoto.tsx
 * O poză pe toată lățimea, așezată după fețe. Decupajul la mijloc tăia frunțile (raportat cu filmare,
 * panoul Pro, 24 dec.): aici cutiile de fețe din analiză spun ce parte a pozei rămâne la vedere.
 */
export type Box = readonly [number, number, number, number];

/**
 * `object-position` (procente) pentru o poză „cover”: fețele, cu puțin loc deasupra, ajung în partea
 * de sus a cadrului, deasupra textului. `usable` = cât din înălțime rămâne liber de text.
 */
export function facePosition(boxes: readonly Box[], img: { w: number; h: number }, frame: { w: number; h: number }, usable: number): { x: number; y: number } | null {
  if (!boxes.length || !(img.w > 0 && img.h > 0 && frame.w > 0 && frame.h > 0)) return null;
  const k = Math.max(frame.w / img.w, frame.h / img.h);
  const W = img.w * k, H = img.h * k;
  const byArea = [...boxes].sort((a, b) => b[2] * b[3] - a[2] * a[3]);
  // Fețele mici din fundal nu trag cadrul după ele.
  const main = byArea.filter(b => b[2] * b[3] >= byArea[0][2] * byArea[0][3] * .2);
  const span = (list: readonly Box[], at: 0 | 1) => {
    const lo = Math.min(...list.map(b => b[at])), hi = Math.max(...list.map(b => b[at] + b[at + 2]));
    return { lo, hi };
  };
  const room = frame.h * usable;
  let list: readonly Box[] = main;
  let v = span(list, 1);
  // Nu încap toate: rămâne cea mai mare, întreagă.
  if ((v.hi - v.lo) * H > room) { list = [byArea[0]]; v = span(list, 1); }
  const hSpan = span(list, 0);
  const place = (center: number, size: number, view: number, at: number) => {
    const spare = size - view;
    return spare < 1 ? 50 : Math.max(0, Math.min(100, ((center * size - view * at) / spare) * 100));
  };
  // Cutia feței începe la frunte: un sfert de față în sus, pentru păr.
  const lift = byArea[0][3] * .25;
  return { x: place((hSpan.lo + hSpan.hi) / 2, W, frame.w, .5), y: place((v.lo - lift + v.hi) / 2, H, frame.h, usable / 2) };
}

export function FacePhoto({ photo, full, usable = .6, className = '' }: { photo: PhotoView; full?: boolean; usable?: number; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const [faces, setFaces] = useState<Box[]>([]);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    let alive = true;
    setFaces([]);
    void db.analyses.get(photo.id).then(a => { if (alive) setFaces((a?.faces ?? []).map(f => f.box as unknown as Box)); }).catch(() => undefined);
    return () => { alive = false; };
  }, [photo.id]);
  const place = useCallback(() => {
    const img = box.current?.querySelector('img');
    if (!img?.naturalWidth) return;
    // Din mărimea imaginii, nu a cutiei: unele ecrane lasă poza doar în partea de sus.
    setPos(facePosition(faces, { w: img.naturalWidth, h: img.naturalHeight }, { w: img.clientWidth, h: img.clientHeight }, usable));
  }, [faces, usable]);
  useEffect(() => {
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [place]);
  return (
    <span ref={box} className={`v38p-face ${className}`.trim()} onLoadCapture={place}
      style={pos ? { ['--fx']: `${pos.x}%`, ['--fy']: `${pos.y}%` } as CSSProperties : undefined}>
      <Thumb id={photo.id} lqip={photo.lqip} edits={photo.edits} full={full} />
    </span>
  );
}
