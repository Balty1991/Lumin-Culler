import { useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { contextEngine } from '../core/learning/ContextEngine';
import { readTasteScore } from '../core/tasteScore';
import { openTasteQuiz } from '../state/tasteQuiz';
import { plural } from '../i18n';
import { useLxPhotos, showLatestPhotos } from './useLxPhotos';
import { useTr } from './context';
import { PeopleGrid } from './People';
import { CloudSection } from './CloudParts';
import { ShadowMode } from './ShadowMode';
import { AiJournal } from './AiJournal';
import { LikesRow } from './LikesRow';
import { Portrait } from './Portrait';
import { ProofSection } from './ProofSection';
import { forgetBlind } from './blindTest';
import { forgetMistakes } from '../core/learning/mistakes';
import { forgetLikes } from '../core/likes';
import { forgetReasons } from '../core/learning/reasons';
import { forgetPeopleTaste } from '../core/personTaste';
import { forgetPilotLog } from '../core/pilot';
import { forgetTaste } from './tasteApply';
import { learningLine, refreshLearning, useLearning, useLessons } from './learning';
import { readTwin } from './twin';
import { beautyScore } from './beauty';
import { coverable } from './coverable';
import { withoutHidden } from './hiddenPeople';
import { Thumb } from './Thumb';
import './v38-ai.css';

/**
 * lumin/BrainScreen.tsx
 * „AI-ul tău”: întâi unde a ajuns și ce ai de făcut acum, apoi ce a învățat (Portrait.tsx, prin pozele tale), cât de
 * bine alege, ce a hotărât singur și cum se anulează. Oamenii, norul și memoria stau jos, mai liniștite.
 * Cifrele se spun doar când sunt măsurate.
 */
export function BrainScreen() {
  const tr = useTr();
  // Fără pozele private și fără arhivă: aici se văd mari.
  const photos = useLxPhotos();
  const askConfirm = useStore(s => s.askConfirm);
  const rescorePhotos = useStore(s => s.rescorePhotos);
  const [refresh, setRefresh] = useState(0);
  /** Oamenii se încarcă la prima deschidere: fețele și întrebările lor sunt cea mai grea parte a paginii. */
  const [people, setPeople] = useState(false);
  const persons = useStore(s => s.persons);
  const twin = readTwin();
  const learning = useLearning();
  // Același număr ca în titlu: citit o singură dată la deschidere, după proba oarbă rămânea „Am învățat din 11 alegeri”.
  const lessons = useLessons() ?? 0;
  const training = readTasteScore();

  // Nota se face o dată pe poză, nu la fiecare comparație: la mii de poze păstrate, sortarea bloca deschiderea.
  const wall = useMemo(() => withoutHidden(photos).filter(p => p.status === 'selected' && coverable(p))
    .map(p => ({ p, score: beautyScore(p) })).sort((a, b) => b.score - a.score).slice(0, 6).map(x => x.p), [photos]);

  const forget = async () => {
    if (!await askConfirm(tr('lx.brain.forgetConfirm'), { confirmLabel: tr('lx.brain.forget'), danger: true })) return;
    await contextEngine.reset();
    forgetReasons();
    forgetPeopleTaste();
    forgetMistakes();
    forgetBlind();
    forgetLikes();
    forgetTaste();
    forgetPilotLog();
    await rescorePhotos({ asked: true });
    showLatestPhotos();
    void refreshLearning();
    setRefresh(n => n + 1);
  };

  return (
    <div className="v38-ai">
      <section className={wall.length >= 3 ? 'v38-ai-hero' : 'v38-ai-hero bare'}>
        {wall.length >= 3 && (
          <div className={wall.length >= 6 ? 'v38-ai-wall six' : 'v38-ai-wall'} aria-hidden="true">
            {wall.slice(0, wall.length >= 6 ? 6 : 3).map(p => <Thumb key={p.id} id={p.id} lqip={p.lqip} edits={p.edits} />)}
          </div>
        )}
        <div className="v38-ai-text">
          <h2>{learning && learning.left > 0 ? tr('v40.alege.learn.count', { done: learning.done, need: learning.need }) : twin.percent === null ? tr('lx.twin.learning') : tr('lx.twin.percent', { percent: twin.percent })}</h2>
          {/* „Poți să mă lași să sortez singur” contrazicea „Mai am nevoie de 7 alegeri” de pe Azi. */}
          <p>{learning && learning.left > 0 ? learningLine(learning, tr) : tr(`lx.twin.level.${twin.level}`)}</p>
        </div>
      </section>
      <button className="v38-ai-cta" onClick={openTasteQuiz}>{tr(training.total > 0 ? 'lx.brain.trainMore' : 'lx.brain.train')}</button>
      <p className="v38-ai-count">{tr(plural(photos.length, 'v38.ai.seen.one', 'v38.ai.seen'), { count: photos.length })}{lessons > 0 ? ` ${tr(plural(lessons, 'v38.ai.lessons.one', 'v38.ai.lessons'), { count: lessons })}` : ''}</p>

      <Portrait key={refresh} photos={photos} />
      <LikesRow key={`said${refresh}`} />
      <ProofSection />
      <ShadowMode />
      <AiJournal />

      <details className="v38-ai-more" onToggle={e => { if (e.currentTarget.open) setPeople(true); }}>
        <summary><span>{tr('lx.brain.yourPeople')}<small>{persons.length ? persons.slice(0, 6).map(p => p.name).join(', ') : tr('v41.people.sub')}</small></span></summary>
        {people && <PeopleGrid />}
      </details>

      <CloudSection />

      <details className="v38-ai-more">
        <summary>{tr('v38.ai.memory')}</summary>
        <p>{tr('lx.brain.privacy')}</p>
        <button className="lx-btn danger-ghost wide" onClick={() => void forget()}>{tr('lx.brain.forget')}</button>
      </details>
    </div>
  );
}
