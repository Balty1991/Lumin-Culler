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
 * „AI-ul tău”: pagina lui, nu o anexă la Studio. Redesign v4 (schița r3
 * aprobată): pagina de start arată doar starea (cât te cunoaște), propunerile
 * din modul umbră și un rezumat al jurnalului; antrenamentul, fețele și
 * memoria stau în sub-vizualizări deschise din rânduri simple, iar jurnalul
 * complet la fel — nu toate amestecate într-o listă lungă.
 */
export function AiPage() {
  const tr = useTr();
  const [twin] = useState(() => { try { return readTwin(); } catch { return null; } });
  const [sub, setSub] = useState<'home' | 'brain' | 'journal'>('home');
  const back = () => {
    const { prevTab, setTab } = useLx.getState();
    setTab(prevTab === 'ai' ? 'today' : prevTab);
  };
  const pct = twin?.percent ?? null;

  if (sub !== 'home') {
    return (
      <div className="lx-screen lx-ai-page">
        <header className="lx-head">
          <button className="lx-icon-btn" onClick={() => setSub('home')} aria-label={tr('lx.back')}>‹</button>
          <span />
          <span />
        </header>
        {sub === 'brain' ? <BrainScreen embedded /> : <AiJournal />}
      </div>
    );
  }

  return (
    <div className="lx-screen lx-ai-page">
      <header className="lx-head">
        <button className="lx-icon-btn" onClick={back} aria-label={tr('lx.back')}>‹</button>
        <span />
        <span />
      </header>
      <div className="lx-view-head">
        <span className="lx-eyebrow">{tr('lx.ai.eyebrow')}</span>
        <h1 className="lx-h1">{tr('lx.ai.title')}</h1>
      </div>
      <PageIntro textKey="lx.page.ai.sub" />
      <section className="lx-card lx-auto-card">
        <span className="lx-eyebrow">{tr('lx.autonomy.eyebrow')}</span>
        <h2 className="lx-auto-title">{tr('lx.ai.knowsTitle')}</h2>
        <p className="lx-sub">{tr('lx.ai.knowsSub', { count: twin?.decisions ?? 0 })}</p>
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
      <AiJournal limit={3} />
      <button className="lx-card lx-navrow" onClick={() => setSub('journal')}>
        <span>{tr('lx.ai.nav.journal')}</span><span className="lx-navrow-chev" aria-hidden="true">›</span>
      </button>
      <button className="lx-card lx-navrow" onClick={() => setSub('brain')}>
        <span>{tr('lx.ai.nav.faces')}</span><span className="lx-navrow-chev" aria-hidden="true">›</span>
      </button>
      <button className="lx-card lx-navrow" onClick={() => setSub('brain')}>
        <span>{tr('lx.ai.nav.learned')}</span><span className="lx-navrow-chev" aria-hidden="true">›</span>
      </button>
    </div>
  );
}
