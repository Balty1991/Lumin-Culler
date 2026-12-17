/**
 * lumin/FirstWeekCard.tsx
 * Prima săptămână, o singură dată, pe Azi (Muse val 18, C3): ziua 7 nu exista ca moment. Doar cifre
 * reale, din surse existente: câte poze ai hotărât tu, câte a hotărât AI-ul, spațiul eliberat, iar
 * drumul spre curățenia săptămânii. După închidere nu mai revine.
 */
import { useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { useLxPhotos } from './useLxPhotos';
import { useTr } from './context';
import { useLx } from './lxStore';
import { formatBytes, freedSummary } from '../core/freedSpace';
import { Icon } from './icons';

const SEEN_KEY = 'cp.firstWeek.seen';
const DAY = 86_400_000;

function seen(): boolean { try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return true; } }

/** Ziua primei poze aduse în aplicație; null dacă nu e nimic. Exportat pentru test. */
export function firstWeekDue(importedAts: readonly number[], now = Date.now()): boolean {
  if (!importedAts.length) return false;
  const first = Math.min(...importedAts.filter(t => t > 0));
  return Number.isFinite(first) && now - first >= 7 * DAY;
}

export function FirstWeekCard() {
  const tr = useTr();
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const [hidden, setHidden] = useState(seen);
  const sum = useMemo(() => {
    if (hidden || !firstWeekDue(photos.map(p => p.importedAt))) return null;
    const real = photos.filter(p => !p.aside);
    const byYou = real.filter(p => p.aiDecided === false && (p.status === 'selected' || p.status === 'rejected')).length;
    const byAi = real.filter(p => p.aiDecided !== false && (p.status === 'selected' || p.status === 'rejected')).length;
    return { byYou, byAi, freed: freedSummary().total };
  }, [photos, hidden]);
  if (!sum || (sum.byYou + sum.byAi === 0)) return null;
  const close = () => { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* fără stocare */ } setHidden(true); };
  return (
    <section className="lx-card lx-decide lx-first-week" role="status">
      <div className="lx-first-week-head">
        <span className="lx-eyebrow">{tr('lx.firstWeek.eyebrow')}</span>
        <button className="lx-icon-btn" onClick={close} aria-label={tr('lx.close')}><Icon name="x" size={18} /></button>
      </div>
      <b>{tr('lx.firstWeek.title')}</b>
      <span>{tr('lx.firstWeek.decided', { you: sum.byYou, ai: sum.byAi })}</span>
      {sum.freed > 0 && <span>{tr('lx.firstWeek.freed', { size: formatBytes(sum.freed, locale) })}</span>}
      <div className="lx-decide-actions">
        <button className="lx-btn primary" onClick={() => { close(); useLx.getState().setTab('clean'); }}>{tr('lx.firstWeek.clean')}</button>
      </div>
    </section>
  );
}
