import { useEffect, useState } from 'react';
import { loadFaceEval, type FaceEvalReport } from '../core/faceEval';
import { useStore } from '../state/store';
import { useTr } from './context';

/**
 * Setul de evaluare al recunoașterii fețelor, în Setări → Diagnostic, lângă
 * PaywallDiag și cu aceleași clase (lx-group / lx-hint / lx-notes) — doar text.
 * Cifrele vin din corecturile omului, citite de pe loc (core/faceEval.ts);
 * nimic nu se trimite nicăieri. Până nu sunt destule numiri automate cu
 * dovadă, cardul spune cinstit că nu sunt date destule, nu arată o rată
 * scoasă din două-trei cazuri.
 */
export function FaceEvalCard() {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const [report, setReport] = useState<FaceEvalReport | null>(null);

  useEffect(() => {
    let live = true;
    loadFaceEval()
      .then(r => { if (live) setReport(r); })
      .catch(() => { /* un card de diagnostic nu rupe Setările */ });
    return () => { live = false; };
  }, []);

  if (!report) return null;

  const pct = (rate: number | null) => (rate === null ? '—' : `${Math.round(rate * 100)}%`);
  const num = (n: number) => n.toFixed(2).replace('.', locale === 'ro' ? ',' : '.');
  const range = (min: number, max: number | null) => (max === null ? `≥ ${num(min)}` : `${num(min)}–${num(max)}`);

  return (
    <section className="lx-group">
      <h2>{tr('lx.faceEval.title')}</h2>
      {!report.enoughData ? (
        <p className="lx-hint">{tr('lx.faceEval.empty')}</p>
      ) : (
        <ul className="lx-notes">
          {report.persons
            .filter(p => p.autoNamed + p.autoCorrected > 0)
            .map(p => (
              <li key={p.personId}>{tr('lx.faceEval.person', {
                name: p.name, named: p.autoNamed, corrected: p.autoCorrected, rate: pct(p.errorRate)
              })}</li>
            ))}
          {report.persons
            .filter(p => p.rejected > 0)
            .map(p => (
              <li key={`${p.personId}:rejected`}>{tr('lx.faceEval.rejected', { name: p.name, rejected: p.rejected })}</li>
            ))}
          <li>{tr('lx.faceEval.total', {
            named: report.totals.autoNamed, corrected: report.totals.autoCorrected, rate: pct(report.totals.errorRate)
          })}</li>
          {report.bands
            .filter(b => b.named + b.corrected > 0)
            .map(b => (
              <li key={b.min}>{tr('lx.faceEval.band', {
                range: range(b.min, b.max), named: b.named, corrected: b.corrected, rate: pct(b.errorRate)
              })}</li>
            ))}
          {report.unscored.named + report.unscored.corrected > 0 && (
            <li>{tr('lx.faceEval.unscored', {
              named: report.unscored.named, corrected: report.unscored.corrected, rate: pct(report.unscored.errorRate)
            })}</li>
          )}
        </ul>
      )}
    </section>
  );
}
