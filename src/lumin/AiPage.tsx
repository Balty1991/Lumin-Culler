import { useLx } from './lxStore';
import { useTr } from './context';
import { BrainScreen } from './BrainScreen';
import { AiJournal } from './AiJournal';
import { ShadowMode } from './ShadowMode';
import { PageIntro } from './PageHead';

/**
 * lumin/AiPage.tsx
 * „AI-ul tău”: pagina lui, nu o anexă la Studio (acolo stătea sub filme și colaje
 * și nu se înțelegea ce caută). Se deschide din cardul de pe Azi și din Setări;
 * „‹” duce înapoi acolo de unde ai venit. Ce ține de cât decide singur stă în
 * Setări, iar spațiul eliberat în Curățenie: aici doar ce a învățat.
 */
export function AiPage() {
  const tr = useTr();
  const back = () => {
    const { prevTab, setTab } = useLx.getState();
    setTab(prevTab === 'ai' ? 'today' : prevTab);
  };
  return (
    <div className="lx-screen lx-ai-page">
      <header className="lx-head">
        <button className="lx-icon-btn" onClick={back} aria-label={tr('lx.back')}>‹</button>
        <h1 className="lx-title small">{tr('lx.brain.title')}</h1>
        <span />
      </header>
      <PageIntro textKey="lx.page.ai.sub" />
      <ShadowMode />
      <BrainScreen embedded />
      <AiJournal />
    </div>
  );
}
