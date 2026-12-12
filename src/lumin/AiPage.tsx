import { useState } from 'react';
import { useLx } from './lxStore';
import { useTr } from './context';
import { BrainScreen } from './BrainScreen';
import { AiJournal } from './AiJournal';
import { ShadowMode } from './ShadowMode';
import { PageIntro } from './PageHead';
import { readTwin } from './twin';

/**
 * lumin/AiPage.tsx
 * „AI-ul tău”: pagina lui, nu o anexă la Studio (acolo stătea sub filme și colaje
 * și nu se înțelegea ce caută). Se deschide din bară, din cardul de pe Azi și din
 * Setări; „‹” duce înapoi acolo de unde ai venit. Ce ține de cât decide singur
 * stă în Setări, iar spațiul eliberat în Curățenie: aici doar ce a învățat.
 * Redesign v3: antetul mare din schiță + cardul de autonomie cu cifrele reale
 * ale gemănului (procent măsurat, hotărâri observate) — fără comutatoare
 * decorative: autonomia pe categorii vine cu pragurile ei, din foaia de parcurs.
 */
export function AiPage() {
  const tr = useTr();
  const [twin] = useState(() => { try { return readTwin(); } catch { return null; } });
  const back = () => {
    const { prevTab, setTab } = useLx.getState();
    setTab(prevTab === 'ai' ? 'today' : prevTab);
  };
  const pct = twin?.percent ?? null;
  return (
    <div className="lx-screen lx-ai-page">
      <header className="lx-head">
        <button className="lx-icon-btn" onClick={back} aria-label={tr('lx.back')}>‹</button>
        <span />
        <span />
      </header>
      <div className="lx-view-head">
        <span className="lx-eyebrow">{tr('lx.ai.eyebrow')}</span>
        <h1 className="lx-h1">{tr('lx.brain.title')}</h1>
      </div>
      <PageIntro textKey="lx.page.ai.sub" />
      <section className="lx-card lx-auto-card">
        <span className="lx-eyebrow">{tr('lx.autonomy.eyebrow')}</span>
        <h2 className="lx-auto-title">{tr('lx.autonomy.title')}</h2>
        {pct !== null ? (
          <>
            <div className="lx-progress" role="img" aria-label={`${pct}%`}>
              <i style={{ width: `${pct}%` }} />
            </div>
            <p className="lx-sub">{tr('lx.autonomy.progress', { percent: pct, count: twin?.decisions ?? 0 })}</p>
          </>
        ) : (
          <p className="lx-sub">{tr('lx.autonomy.learning', { count: twin?.decisions ?? 0 })}</p>
        )}
        <p className="lx-sub">{tr('lx.autonomy.redlines')}</p>
      </section>
      <ShadowMode />
      <BrainScreen embedded />
      <AiJournal />
    </div>
  );
}
