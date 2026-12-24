import { useEffect, useMemo, useState } from 'react';
import { db } from '../core/db';
import { onLastTrash } from '../state/lastTrash';
import { useTr } from './context';
import { Icon } from './icons';
import { useLxPhotos } from './useLxPhotos';
import { trustReport, trustReportHasData, type TrustCorrection } from './trustReport';

/**
 * lumin/TrustReport.tsx
 * Cardul „Raportul de încredere” din Curățenie: ce a făcut AI-ul și cum te-a protejat,
 * în cifre pe care le poți verifica (vezi trustReport.ts). Stă lângă „Cum se șterge”,
 * acolo unde omul se întreabă dacă poate avea încredere. Rândurile cu zero nu apar;
 * garanția de jos e mereu adevărată: Android cere confirmarea la fiecare ștergere.
 */
const MONTH = 30 * 86_400_000;

export function TrustReport() {
  const tr = useTr();
  const photos = useLxPhotos();
  const [corrections, setCorrections] = useState<TrustCorrection[]>([]);
  const [recoverable, setRecoverable] = useState(0);
  const [tick, setTick] = useState(0);
  useEffect(() => onLastTrash(() => setTick(t => t + 1)), []);
  useEffect(() => {
    let alive = true;
    void db.corrections.toArray()
      .then(rows => { if (alive) setCorrections(rows.map(r => ({ aiDecision: r.aiDecision, userDecision: r.userDecision }))); })
      .catch(() => {});
    void db.trashed.where('at').aboveOrEqual(Date.now() - MONTH).count()
      .then(n => { if (alive) setRecoverable(n); })
      .catch(() => {});
    return () => { alive = false; };
  }, [tick, photos.length]);
  const r = useMemo(() => trustReport(photos, corrections, recoverable), [photos, corrections, recoverable]);
  if (!trustReportHasData(r)) return null;
  return (
    // Redesign C: explicația se deschide la atingere (pe Curățenie erau două cărămizi de text).
    <details className="v40v-disclose lx-trust">
      <summary><Icon name="lock" size={20} /><span className="v40v-text"><b>{tr('lx.trust.title')}</b></span></summary>
      <ul>
        {r.shielded > 0 && <li><span aria-hidden="true"><Icon name="lock" size={16} /></span>{tr('lx.trust.shielded', { count: r.shielded })}</li>}
        {r.asked > 0 && <li><span aria-hidden="true"><Icon name="target" size={16} /></span>{tr('lx.trust.asked', { count: r.asked })}</li>}
        {r.checked > 0 && <li><span aria-hidden="true"><Icon name="check" size={16} /></span>{tr(r.rescued > 0 ? 'lx.trust.rescued' : 'lx.trust.agreed', { count: r.checked, rescued: r.rescued })}</li>}
        {r.recoverable > 0 && <li><span aria-hidden="true"><Icon name="reset" size={16} /></span>{tr('lx.trust.recoverable', { count: r.recoverable })}</li>}
      </ul>
      <small>{tr('lx.trust.promise')}</small>
    </details>
  );
}
