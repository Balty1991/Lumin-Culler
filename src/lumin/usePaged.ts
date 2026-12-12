import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * lumin/usePaged.ts
 * Paginare la derulare pentru listele lungi randate întregi (cărțile de zi,
 * pozele unui om, cele puse deoparte): întâi `page` elemente, apoi încă
 * `page` de fiecare dată când santinela de la coadă ajunge aproape de ecran.
 *
 * De ce: la o galerie de ~20.000 de poze, vederea pe zile are peste o mie de
 * cărți, iar pagina unui copil mii de poze — montate toate dintr-o dată,
 * telefonul mediu îngheța la deschidere. Peretele (GalleryWall) pagina deja
 * la fel; listele astea rămăseseră în urmă.
 *
 * Numărul arătat NU se resetează când lista crește (la import ar sari
 * înapoi sus): doar crește. Dacă mediul nu are IntersectionObserver
 * (webview vechi), santinela nu se leagă și lista rămâne la prima pagină —
 * de aceea apelantul randează santinela doar cât mai e ceva de arătat și,
 * separat, poate oferi un buton.
 */
export function usePaged(page: number): { shown: number; sentinelRef: (el: HTMLElement | null) => void } {
  const [shown, setShown] = useState(page);
  const io = useRef<IntersectionObserver | null>(null);
  useEffect(() => () => io.current?.disconnect(), []);
  const sentinelRef = useCallback((el: HTMLElement | null) => {
    io.current?.disconnect();
    io.current = null;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    io.current = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) setShown(n => n + page);
    }, { rootMargin: '800px' });
    io.current.observe(el);
  }, [page]);
  return { shown, sentinelRef };
}
