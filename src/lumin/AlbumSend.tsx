import { useEffect, useState } from 'react';
import { formatBytes } from '../core/freedSpace';
import { pickFilmMimeType } from '../core/recapVideoRender';
import { plural } from '../i18n';
import { useStore, type PhotoView } from '../state/store';
import { useLayerA11y } from '../ui/useLayerA11y';
import type { AlbumPdf } from './albumPdf';
import { PageArt, usePageLoad, type AlbumSheet } from './AlbumPages';
import { useTr } from './context';
import { Shot } from './creationShots';
import { Icon } from './icons';

/**
 * lumin/AlbumSend.tsx
 * „Trimite familiei”: albumul ca PDF, ca film sau pozele lui. Înainte de foaia telefonului, omul vede ce
 * primesc cei de acasă: fișierul, cu numele și mărimea lui, sau chiar pozele.
 */
export type SendWork = { kind: 'pdf' | 'film'; value: number; total: number } | null;

export function AlbumSend({ sheets, photos, filmSeconds, note, locked, work, pdf, fileName, onPdf, onSendPdf, onFilm, onPhotos, onStop, onClose }: {
  sheets: readonly AlbumSheet[]; photos: readonly PhotoView[]; filmSeconds: number;
  /** Adevărul despre preț, sub rândul PDF-ului. */
  note: string; locked: boolean; work: SendWork; pdf: AlbumPdf | null; fileName: string;
  onPdf: () => void; onSendPdf: () => void; onFilm: () => void; onPhotos: () => void; onStop: () => void; onClose: () => void;
}) {
  const tr = useTr();
  const layer = useLayerA11y<HTMLDivElement>();
  const locale = useStore(s => s.locale);
  const load = usePageLoad(480);
  const [seePhotos, setSeePhotos] = useState(false);
  const [cover, setCover] = useState<string | null>(null);
  useEffect(() => {
    if (!pdf) { setCover(null); return; }
    const url = URL.createObjectURL(pdf.cover);
    setCover(url);
    return () => URL.revokeObjectURL(url);
  }, [pdf]);
  const film = pickFilmMimeType() !== null && photos.length >= 2;
  const big = seePhotos || !!pdf;
  return (
    <div className="v40-send" role="dialog" aria-modal="true" aria-label={tr('v40.album.send')} ref={layer}>
      <header className="v39-alb-top"><button className="v39-x" onClick={seePhotos ? () => setSeePhotos(false) : onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button></header>
      <div className="v39-alb-scroll">
        <h1>{tr(big ? 'v40.album.send.get' : 'v40.album.send')}</h1>
        {seePhotos ? <>
          <p className="v39-alb-sub">{tr('v40.album.send.photos.get', { count: photos.length })}</p>
          <div className="v40-send-photos">{photos.map(p => <Shot key={p.id} photo={p} />)}</div>
        </> : pdf ? <>
          <div className="v40-file">
            {cover && <img src={cover} alt={tr('v39.album.cover')} />}
            <b>{fileName}</b>
            <small>{tr(plural(pdf.pages, 'v40.album.file.one', 'v40.album.file'), { count: pdf.pages, size: formatBytes(pdf.blob.size, locale) })}</small>
          </div>
          <p className="v39-foot-note">{tr('v40.album.file.print', { dpi: pdf.dpi })}{pdf.small > 0 && ` ${tr(pdf.small === 1 ? 'v39.album.small.one' : 'v39.album.small', { count: pdf.small })}`}</p>
        </> : <>
          <p className="v39-alb-sub">{tr('v40.album.send.sub')}</p>
          <button className="v40-way" disabled={!!work} onClick={onPdf}>
            <span className="v40-way-art pages" aria-hidden="true">{sheets[1] && <PageArt sheet={sheets[1]} near load={load} label="" px={280} />}<PageArt sheet={sheets[0]} near load={load} label="" px={280} /></span>
            <span><b>{tr('v40.album.way.pdf')}</b><small>{tr('v40.album.way.pdf.sub')}</small><em className={locked ? 'pro' : ''}>{note}</em></span>
          </button>
          {film && <button className="v40-way" disabled={!!work} onClick={onFilm}>
            <span className="v40-way-art film" aria-hidden="true"><Shot photo={sheets[0].photos[0]} /><i><Icon name="film" size={20} /></i></span>
            <span><b>{tr('v40.album.way.film')}</b><small>{tr('v40.album.way.film.sub', { seconds: filmSeconds })}</small><em>{tr('v40.album.free')}</em></span>
          </button>}
          <button className="v40-way" disabled={!!work} onClick={() => setSeePhotos(true)}>
            <span className="v40-way-art four" aria-hidden="true">{photos.slice(0, 4).map(p => <Shot key={p.id} photo={p} />)}</span>
            <span><b>{tr('v40.album.way.photos')}</b><small>{tr(plural(photos.length, 'v40.album.way.photos.sub.one', 'v40.album.way.photos.sub'), { count: photos.length })}</small><em>{tr('v40.album.free')}</em></span>
          </button>
        </>}
      </div>
      {(work || big) && <div className="v39-alb-foot">
        {work ? <WorkBar label={work.kind === 'pdf' ? tr('v39.album.working', { index: Math.min(work.value + 1, work.total), total: work.total }) : tr('v39.album.film.working', { percent: Math.round(work.value * 100) })} part={work.value / work.total} onStop={onStop} />
          : <button className="v38-cta" onClick={seePhotos ? onPhotos : onSendPdf}>{tr('v40.album.send.go')}</button>}
      </div>}
    </div>
  );
}

/** Progresul, cu „Oprește”, în locul butonului de jos. */
export function WorkBar({ label, part, onStop }: { label: string; part: number; onStop: () => void }) {
  const tr = useTr();
  return (
    <div className="v39-work" role="status">
      <span>{label}</span>
      <div className="v39-bar"><i style={{ width: `${Math.round(part * 100)}%` }} /></div>
      <button className="v38-link" onClick={onStop}>{tr('v39.album.stop')}</button>
    </div>
  );
}
