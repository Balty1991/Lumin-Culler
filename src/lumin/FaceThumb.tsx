import { useEffect, useRef } from 'react';
import { db } from '../core/db';
import { canSharpen, sharpUrl } from './sharp';
import { faceCropRect } from '../ui/FaceCropThumb';

/**
 * lumin/FaceThumb.tsx
 * Fața cuiva, decupată clar. Raportat: fețele de la Oameni erau neclare —
 * decupajul se făcea din miniatura de 256 px (o față avea acolo vreo 40 px)
 * și se desena pe o pânză de 72 px pe un ecran cu densitate ~3.
 *
 * Aici: întâi miniatura (imediat), apoi, pe telefon, aceeași față din poza
 * clară de 1440 px; pânza la densitatea reală a ecranului.
 */
/**
 * 768, nu 1440 (Muse val 7, X6-5): 1440 intra pe coada urgentă și cerea câte o randare completă
 * pe față — ~80 la deschiderea grilei Oameni. La 768 o față are destui pixeli pentru pânza de
 * ~216 px și cererea merge pe coada dalelor, fără să țină pe loc poza deschisă.
 */
const SOURCE_SIZE = 768;

export function FaceThumb({ photoId, box, size = 72, className, sourceSize = SOURCE_SIZE }: {
  photoId: string;
  box: [number, number, number, number];
  size?: number;
  className?: string;
  /** Mărimea pozei clare din care se decupează; o față singură, mare (verificarea „E Ami?”), cere 1440. */
  sourceSize?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dpr = Math.min(3, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const px = Math.round(size * dpr);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let blobUrl: string | null = null;
    const draw = (url: string) => new Promise<void>(resolve => {
      const img = new Image();
      img.onload = () => {
        const ctx = canvas.getContext('2d');
        if (!cancelled && ctx) {
          // Pătrat strâns pe fața asta (×1,25): la ×1,5, într-un selfie în doi intra și fața
          // celuilalt și nu se mai înțelegea la cine se referă „Cine e?” (raportat de Alin).
          const { x, y, side } = faceCropRect(box, img.width, img.height);
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, x, y, side, side, 0, 0, px, px);
        }
        resolve();
      };
      img.onerror = () => resolve();
      img.src = url;
    });
    void (async () => {
      const rec = await db.thumbnails.get(photoId);
      if (rec && !cancelled) {
        blobUrl = URL.createObjectURL(rec.blob);
        await draw(blobUrl);
      }
      if (cancelled || !canSharpen()) return;
      const sharp = await sharpUrl(photoId, sourceSize);
      if (sharp && !cancelled) await draw(sharp);
    })();
    return () => { cancelled = true; if (blobUrl) URL.revokeObjectURL(blobUrl); };
  }, [photoId, box, px, sourceSize]);

  return <canvas ref={canvasRef} className={className} width={px} height={px} style={{ width: size, height: size }} aria-hidden="true" />;
}
