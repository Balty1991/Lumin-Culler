import { weakDevice } from '../core/deviceClass';
import { drawAlbumPage, loadPageFonts, loadPagePhoto, PageMaker, photoDpi, type Dpi, type PageSpec } from './albumPage';
import { makePdfBlob, type PdfSheet } from './pdf';
import type { PhotoView } from '../state/store';

/**
 * lumin/albumPdf.ts
 * Albumul în PDF, pagină cu pagină: 300 dpi, sau 200 pe un telefon cu puțină memorie și la albumele lungi. O singură
 * pânză și doar pozele paginii curente sunt ținute deodată. Omul poate opri oricând.
 */
export interface PdfPagePlan { spec: PageSpec; photos: readonly PhotoView[] }
export interface AlbumPdf {
  blob: Blob;
  dpi: Dpi;
  pages: number;
  /** Poze care au sub 150 dpi în locul lor: pe hârtie pot ieși moi. Se spune, nu se ascunde. */
  small: number;
  /** Coperta așa cum e în fișier, pentru „asta primesc”. */
  cover: Blob;
}
const SMALL_DPI = 150;
/** Peste atâtea pagini, 200 dpi: la 300, un album de ani de zile n-ar mai putea fi trimis nimănui. */
const LONG = 24;

/** Latura mare cerută pozei: cât ocupă pe foaie, cu loc pentru decupaj. */
export function photoPx(onPage: number, dpi: Dpi): number {
  const units = onPage <= 1 ? 1750 : onPage === 2 ? 1400 : 1000;
  return Math.min(3600, Math.round(units * dpi / 150));
}

async function render(plan: readonly PdfPagePlan[], dpi: Dpi, onProgress?: (done: number, total: number) => void, signal?: AbortSignal): Promise<AlbumPdf | null> {
  const maker = new PageMaker(dpi), pages: PdfSheet[] = [];
  let small = 0;
  try {
    for (const [i, p] of plan.entries()) {
      const imgs: HTMLImageElement[] = [];
      for (const x of p.photos) {
        if (signal?.aborted) return null;
        const img = await loadPagePhoto(x.id, p.spec.wide ? Math.min(3400, photoPx(1, 300)) : photoPx(p.photos.length, dpi), x.edits);
        if (img) imgs.push(img);
      }
      // O pagină fără nicio poză citită nu are ce căuta în album.
      if (!imgs.length) { onProgress?.(i + 1, plan.length); continue; }
      const sheet = await maker.page(ctx => {
        for (const at of drawAlbumPage(ctx, imgs, p.spec)) if (photoDpi(imgs[at.index], at.rect) < SMALL_DPI) small++;
      }, p.spec.wide);
      if (!sheet) return null;
      pages.push(sheet);
      onProgress?.(i + 1, plan.length);
      // O clipă pentru ecran, între pagini: progresul se vede și „Oprește” răspunde.
      await new Promise(r => setTimeout(r, 0));
      if (signal?.aborted) return null;
    }
  } finally { maker.release(); }
  return pages.length ? { blob: makePdfBlob(pages), dpi, pages: pages.length, small, cover: pages[0].jpeg } : null;
}

export async function makeAlbumPdf(plan: readonly PdfPagePlan[], onProgress?: (done: number, total: number) => void, signal?: AbortSignal): Promise<AlbumPdf | null> {
  await loadPageFonts(plan.map(p => `${p.spec.title ?? ''}${p.spec.sub ?? ''}${p.spec.line ?? ''}${p.spec.foot ?? ''}${p.spec.then?.title ?? ''}${p.spec.then?.sub ?? ''}`).join(''));
  for (const dpi of (await weakDevice()) || plan.length > LONG ? [200, 150] as const : [300, 200] as const) {
    const out = await render(plan, dpi, onProgress, signal).catch(() => null);
    if (out || signal?.aborted) return signal?.aborted ? null : out;
  }
  return null;
}
