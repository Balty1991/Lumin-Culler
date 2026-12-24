import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';
import { useStore } from '../state/store';
import { useTr } from './context';
import { shareCard } from './shareCards';
import { saveEditedBlob } from './saveEdited';
import { useHoldAnalysis } from './useHoldAnalysis';

/**
 * Cardul „Anul meu în poze", văzut întâi în aplicație, apoi salvat în galerie
 * sau trimis. Înainte, „Fă cardul" din povești deschidea direct fereastra de
 * partajare, fără să arate cardul (la fel a fost și la filme, vezi FilmSheet).
 */
export function YearCardSheet({ blob, year, onClose }: { blob: Blob; year: number; onClose: () => void }) {
  useHoldAnalysis();
  const tr = useTr();
  const setNotice = useStore(s => s.setNotice);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  const title = tr('lx.year.title');
  const share = async () => {
    setBusy(true);
    try { await shareCard(blob, `cherrypic-${year}.jpg`, `${title} ${year}`, tr('lx.share.cta')); }
    finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true);
    try {
      const ok = await saveEditedBlob(blob, 'an');
      setNotice(tr(ok ? 'lx.year.saved' : 'lx.magic.failed'));
      if (ok) onClose();
    } finally { setBusy(false); }
  };
  return createPortal(
    <div className="lx lx-enhance lx-film lx-paper rc" role="dialog" aria-modal="true" aria-label={title}>
      <header className="lx-viewer-top">
        <button className="lx-icon-btn" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
        <span className="lx-viewer-date">{title}</span>
        <span />
      </header>
      <div className="lx-enhance-stage">
        {url && <img className="lx-film-video" src={url} alt={title} />}
      </div>
      <div className="lx-viewer-info">
        <div className="lx-decide-actions">
          <button className="lx-btn ghost" disabled={busy} onClick={() => void share()}>↗ {tr('lx.wall.share')}</button>
          <button className="lx-btn primary" disabled={busy} onClick={() => void save()}>{tr('lx.burstFilm.save')}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
