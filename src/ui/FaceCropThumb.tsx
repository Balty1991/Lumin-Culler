import { useEffect, useRef } from 'react';
import { db } from '../core/db';

/**
 * Decupaj patrat in jurul cutiei fetei detectate (box normalizat 0..1), din
 * miniatura DEJA generata — nicio re-decodare a originalului, deci o fasie de
 * zeci de decupaje ramane ieftina.
 *
 * Extras din PersonsPanel ca sa fie folosit si de fasia de comparatie a fetelor
 * (ui/FaceCompareStrip.tsx): aceeasi operatie, aceleasi capcane de curatare a
 * URL-ului de obiect, si nu merita doua copii care sa se abata una de alta.
 */
export function FaceCropThumb({ photoId, box, size = 56, className = 'face-crop-thumb' }: {
  photoId: string;
  box: [number, number, number, number];
  size?: number;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Desenat la densitatea ecranului (pe un telefon cu 3×, 72 px CSS = 216 px reali), altfel fața iese moale.
  const px = Math.round(size * Math.min(3, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let url: string | null = null;

    void db.thumbnails.get(photoId).then(rec => {
      if (!rec || cancelled) return;
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const r = faceCropRect(box, img.width, img.height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, r.x, r.y, r.side, r.side, 0, 0, px, px);
      };
      url = URL.createObjectURL(rec.blob);
      img.src = url;
    });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [photoId, box, size, px]);

  return <canvas ref={canvasRef} className={className} width={px} height={px} style={{ width: size, height: size }} aria-hidden="true" />;
}

/**
 * Pătratul decupat în jurul feței: centrat pe ea, cu latura = latura mai lungă a feței × 1,25.
 * Înainte: cutia cu 20% margine pe fiecare parte, întinsă într-un pătrat. La un selfie în doi,
 * unde fiecare față ocupă aproape jumătate din poză, decupajul cuprindea ambele fețe și nu se
 * înțelegea la cine se referă „Cine e?” (raportat de Alin cu captură, 16 dec.).
 */
export function faceCropRect(box: readonly [number, number, number, number], width: number, height: number): { x: number; y: number; side: number } {
  const [bx, by, bw, bh] = box;
  const cx = (bx + bw / 2) * width;
  const cy = (by + bh / 2) * height;
  const side = Math.max(1, Math.min(width, height, Math.max(bw * width, bh * height) * 1.25));
  const x = Math.min(Math.max(0, cx - side / 2), width - side);
  const y = Math.min(Math.max(0, cy - side / 2), height - side);
  return { x, y, side };
}
