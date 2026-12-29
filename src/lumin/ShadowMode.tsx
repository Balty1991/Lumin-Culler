import { Fragment, useEffect, useMemo, useState } from 'react';
import { useTr } from './context';
import { Thumb } from './Thumb';
import { useStore } from '../state/store';
import { useLx } from './lxStore';
import { db } from '../core/db';
import { formatBytes } from '../core/freedSpace';
import {
  computeShadowProposals, pruneShadowProposals, readShadowState, recordShadowVerdict, shadowProgress,
  writeShadowState, type ShadowCategory, type ShadowState
} from '../core/shadowMode';
import { applyAutonomousDecisions, isAutonomyOn, setAutonomy } from '../core/autonomy';
import { syncPhotoStatuses } from './photoStatusSync';
import { useLxPhotos } from './useLxPhotos';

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
  // Fără pozele private: propunerile se văd cu miniaturi.
  const photoIds = useLxPhotos();
  const [stored, setState] = useState<ShadowState>(() => readShadowState());
  // Propunerile cu poze șterse între timp nu se mai arată (și nu primesc verdict).
  const state = useMemo(() => pruneShadowProposals(stored, new Set(photoIds.map(p => p.id))), [stored, photoIds]);
  // Autonomia (F2.3): starea comutatoarelor se citește o dată, la montare;
  // schimbarea omului se scrie imediat prin setAutonomy și se vede pe loc.
  const [autoOn, setAutoOn] = useState<Record<ShadowCategory, boolean>>(() => ({
    exactDuplicates: isAutonomyOn('exactDuplicates'),
    oldScreenshots: isAutonomyOn('oldScreenshots')
  }));

  // Autonomia scrie în bază și își consumă propunerile din starea umbrei: după ea,
  // starea de pe ecran se reîncarcă (altfel un verdict ulterior scria înapoi
  // propunerile deja aplicate), iar pozele atinse se sincronizează în store.
  const runAutonomy = async () => {
    try {
      const { ids } = await applyAutonomousDecisions();
      if (!ids.length) return;
      setState(readShadowState());
      await syncPhotoStatuses(ids);
    } catch { /* autonomia nu blochează pagina */ }
  };

  useEffect(() => {
    let alive = true;
    const now = Date.now();
    if (now - stored.lastRunAt < RECOMPUTE_MS) {
      // Fără recalculare: deciziile autonome se aplică o dată per montare.
      void runAutonomy();
      return;
    }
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
      // După recalcularea propunerilor: ce e pornit ca autonom se aplică acum.
      void runAutonomy();
    }).catch(() => { /* fără bază citibilă, secțiunea arată ce are deja */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleAutonomy = (cat: ShadowCategory, on: boolean) => {
    setAutonomy(cat, on);
    setAutoOn(prev => ({ ...prev, [cat]: on }));
  };

  const verdict = (id: string, agreed: boolean) => {
    setState(prev => {
      const next = recordShadowVerdict(prev, id, agreed, Date.now());
      writeShadowState(next);
      return next;
    });
  };

  const now = Date.now();
  const hasDecisions = CATEGORIES.some(c => state.stats[c].agreed + state.stats[c].disagreed > 0);

  // Fără propuneri și fără istoric, un card care spune „nimic acum” doar încărca pagina.
  if (!state.proposals.length && !hasDecisions) return null;
  return (
    <section className="lx-card lx-shadow-card">
      <h2 className="lx-auto-title">{tr('lx.shadow.title')}</h2>
      <p className="lx-sub">{tr('lx.shadow.sub')}</p>

      {state.proposals.map(p => (
        <div key={p.id} className="lx-shadow-prop">
          <div className="lx-shadow-prop-text">
            <b>{tr(`lx.shadow.cat.${p.category}`)}</b>
            <span>
              {p.category === 'exactDuplicates'
                ? tr(p.photoIds.length === 1 ? 'lx.shadow.dupDetail.one' : 'lx.shadow.dupDetail', { count: p.photoIds.length, size: formatBytes(p.wastedBytes ?? 0, locale) })
                : tr(p.photoIds.length === 1 ? 'lx.shadow.shotDetail.one' : 'lx.shadow.shotDetail', { count: p.photoIds.length })}
            </span>
          </div>
          {/* Verdictul se dă văzând pozele: la duplicate, întâi copia care rămâne. */}
          <button className="v40c-prop-pics" aria-label={tr('lx.shadow.see')} onClick={() => useLx.getState().openViewer(p.keeperId ? [p.keeperId, ...p.photoIds] : p.photoIds)}>
            {(p.keeperId ? [p.keeperId, ...p.photoIds] : p.photoIds).slice(0, 3).map(id => <Thumb key={id} id={id} />)}
            <span aria-hidden="true">{tr('lx.shadow.see')} ›</span>
          </button>
          <div className="lx-shadow-prop-actions">
            <button className="lx-btn ghost" onClick={() => verdict(p.id, false)}>{tr('lx.shadow.disagree')}</button>
            <button className="lx-btn primary" onClick={() => verdict(p.id, true)}>{tr('lx.shadow.agree')}</button>
          </div>
        </div>
      ))}

      {CATEGORIES.map(cat => {
        const prog = shadowProgress(state.stats[cat], now);
        if (!prog.decisions) return null;
        const on = autoOn[cat];
        return (
          <Fragment key={cat}>
            <p className="lx-sub lx-shadow-progress">
              {prog.agreement !== null
                ? tr('lx.shadow.progress', { cat: tr(`lx.shadow.cat.${cat}`), days: prog.days, decisions: prog.decisions, agreement: prog.agreement })
                : tr('lx.shadow.progressNoPct', { cat: tr(`lx.shadow.cat.${cat}`), days: prog.days, decisions: prog.decisions })}
              {prog.ready ? ` ${tr('lx.shadow.ready')}` : ''}
            </p>
            {/* Autonomia apare DOAR pe categoriile dovedite (ready): comutator cu
                opt-in explicit + textul care spune exact ce face și ce nu face. */}
            {prog.ready && (
              <>
                <button className="lx-row button" role="switch" aria-checked={on} onClick={() => toggleAutonomy(cat, !on)}>
                  <span><b>{tr('lx.shadow.autonomy.title', { cat: tr(`lx.shadow.cat.${cat}`) })}</b><small>{tr('lx.shadow.autonomy.rowSub')}</small></span>
                  <span className={on ? 'lx-switch on' : 'lx-switch'} aria-hidden="true"><i /></span>
                </button>
                <p className="lx-sub">{tr('lx.shadow.autonomy.explains')}</p>
              </>
            )}
          </Fragment>
        );
      })}
    </section>
  );
}
