import { useEffect, useMemo, useState } from 'react';
import { useTr } from './context';
import { useStore } from '../state/store';
import { useLx } from './lxStore';
import { db } from '../core/db';
import { formatBytes } from '../core/freedSpace';
import {
  computeShadowProposals, pruneShadowProposals, readShadowState, recordShadowVerdict, shadowProgress,
  writeShadowState, type ShadowCategory, type ShadowState
} from '../core/shadowMode';

/**
 * lumin/ShadowMode.tsx
 * Secțiunea „Mod umbră" din pagina AI: propunerile pe care AI-ul le-ar face
 * singur (duplicate exacte, capturi vechi), verdictul omului pe fiecare și
 * progresul măsurat spre pragul de autonomie. Nu se atinge nicio poză aici —
 * asta e tot rostul umbrei: întâi dovedești că ai decide la fel, abia apoi
 * (F2.3, cu opt-in) faci singur. Propunerile se calculează cel mult o dată
 * la 6 ore, din baza locală, când pagina se deschide.
 */
const RECOMPUTE_MS = 6 * 3600 * 1000;
const CATEGORIES: ShadowCategory[] = ['exactDuplicates', 'oldScreenshots'];

export function ShadowMode() {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const photoIds = useStore(s => s.photos);
  const [stored, setState] = useState<ShadowState>(() => readShadowState());
  // Propunerile cu poze șterse între timp nu se mai arată (și nu primesc verdict).
  const state = useMemo(() => pruneShadowProposals(stored, new Set(photoIds.map(p => p.id))), [stored, photoIds]);

  useEffect(() => {
    let alive = true;
    const now = Date.now();
    if (now - stored.lastRunAt < RECOMPUTE_MS) return;
    void db.photos.toArray().then(photos => {
      if (!alive) return;
      const inputs = photos.map(p => ({
        id: p.id, dHash: p.dHash, sizeBytes: p.sizeBytes, sha256: p.sha256,
        fileName: p.fileName, capturedAt: p.capturedAt, importedAt: p.importedAt,
        status: p.status, aside: p.aside
      }));
      setState(prev => {
        const next = computeShadowProposals(pruneShadowProposals(prev, new Set(photos.map(p => p.id))), inputs, Date.now());
        writeShadowState(next);
        return next;
      });
    }).catch(() => { /* fără bază citibilă, secțiunea arată ce are deja */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const verdict = (id: string, agreed: boolean) => {
    setState(prev => {
      const next = recordShadowVerdict(prev, id, agreed, Date.now());
      writeShadowState(next);
      return next;
    });
  };

  const now = Date.now();
  const hasDecisions = CATEGORIES.some(c => state.stats[c].agreed + state.stats[c].disagreed > 0);

  return (
    <section className="lx-card lx-shadow-card">
      <span className="lx-eyebrow">{tr('lx.shadow.eyebrow')}</span>
      <h2 className="lx-card-title">{tr('lx.shadow.title')}</h2>
      <p className="lx-sub">{tr('lx.shadow.sub')}</p>

      {state.proposals.map(p => (
        <div key={p.id} className="lx-shadow-prop">
          <span className="lx-eyebrow">{tr('lx.shadow.propEyebrow')}</span>
          <div className="lx-shadow-prop-text">
            <b>{tr(`lx.shadow.cat.${p.category}`)}</b>
            <span>
              {p.category === 'exactDuplicates'
                ? tr(p.photoIds.length === 1 ? 'lx.shadow.dupDetail.one' : 'lx.shadow.dupDetail', { count: p.photoIds.length, size: formatBytes(p.wastedBytes ?? 0, locale) })
                : tr(p.photoIds.length === 1 ? 'lx.shadow.shotDetail.one' : 'lx.shadow.shotDetail', { count: p.photoIds.length })}
            </span>
          </div>
          {/* Verdictul se dă văzând pozele: la duplicate, întâi copia care rămâne. */}
          <button className="lx-btn ghost small lx-shadow-see" onClick={() => useLx.getState().openViewer(p.keeperId ? [p.keeperId, ...p.photoIds] : p.photoIds)}>{tr('lx.shadow.see')}</button>
          <div className="lx-shadow-actions">
            <button className="lx-btn primary" onClick={() => verdict(p.id, true)}>{tr('lx.shadow.agree')}</button>
            <button className="lx-btn ghost" onClick={() => verdict(p.id, false)}>{tr('lx.shadow.disagree')}</button>
          </div>
        </div>
      ))}

      {!state.proposals.length && !hasDecisions && (
        <p className="lx-sub">{tr('lx.shadow.empty')}</p>
      )}

      {CATEGORIES.map(cat => {
        const prog = shadowProgress(state.stats[cat], now);
        if (!prog.decisions) return null;
        return (
          <div key={cat} className="lx-shadow-progress">
            <p className="lx-sub">
              {prog.agreement !== null
                ? tr('lx.shadow.progress', { cat: tr(`lx.shadow.cat.${cat}`), days: prog.days, decisions: prog.decisions, agreement: prog.agreement })
                : tr('lx.shadow.progressNoPct', { cat: tr(`lx.shadow.cat.${cat}`), days: prog.days, decisions: prog.decisions })}
              {prog.ready ? ` ${tr('lx.shadow.ready')}` : ''}
            </p>
            {prog.agreement !== null && (
              <div className="lx-violet-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={prog.agreement}>
                <i style={{ width: `${prog.agreement}%` }} />
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
