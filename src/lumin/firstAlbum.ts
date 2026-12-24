import { useEffect, useState } from 'react';
import { db } from '../core/db';

/** Primul album PDF mai e de făcut? După el, „Primul e gratuit” din ofertă nu mai spunea adevărul. */
export function useFirstAlbumFree(): boolean {
  const [free, setFree] = useState(true);
  useEffect(() => {
    let alive = true;
    // În funcție async: fără IndexedDB (fereastră privată), Dexie aruncă pe loc, iar oferta nu are voie să cadă.
    void (async () => {
      const n = await db.albums.where('kind').equals('month').filter(a => !!a.unlocked).count();
      if (alive) setFree(n === 0);
    })().catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return free;
}
