import { useEffect, useState } from 'react';
import { listPhotosInRange } from '../core/nativeMediaLibrary';
import { coverable } from './coverable';
import { galleryThumb } from './sharp';

/**
 * lumin/GalleryGlimpse.tsx
 * Cele mai noi poze din telefon, cât se pregătește AI-ul și nimic nu e încă analizat: omul își vede
 * pozele imediat după ce a dat accesul, nu un cerc care se învârte. Doar privite, nimic nu se salvează.
 */
const COUNT = 6;

export function GalleryGlimpse() {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    void (async () => {
      // Ultimele luni ajung și sunt ieftine; abia dacă sunt goale se cere toată lista.
      const now = Date.now() + 1;
      let list = await listPhotosInRange(now - 120 * 86_400_000, now);
      if (list.granted && list.photos.length < COUNT) list = await listPhotosInRange(0, now);
      // Capturile de ecran și ce a făcut chiar Cherrypic nu sunt o primă impresie (raportat cu filmare).
      const newest = [...list.photos].filter(p => coverable({ fileName: p.name })).sort((a, b) => b.capturedAt - a.capturedAt).slice(0, COUNT);
      for (const p of newest) {
        const url = await galleryThumb(p.uri, 640);
        if (!alive) return;
        if (url) setUrls(u => [...u, url]);
      }
    })().catch(() => undefined);
    return () => { alive = false; };
  }, []);
  if (!urls.length) return null;
  return <div className="v38p-glimpse" aria-hidden="true">{urls.map(u => <img key={u} src={u} alt="" className="v38p-fade" />)}</div>;
}
