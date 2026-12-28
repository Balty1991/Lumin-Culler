import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { contextEngine } from '../core/learning/ContextEngine';
import { readTasteScore } from '../core/tasteScore';
import { translateSceneTag } from '../core/sceneTagLabels';
import { favoritePeople } from '../core/personTaste';
import { openTasteQuiz } from '../state/tasteQuiz';
import { baseLocale, plural } from '../i18n';
import { usePacedPhotos, showLatestPhotos } from './useLxPhotos';
import { useTr } from './context';
import { PeopleGrid } from './People';
import { CloudSection } from './CloudParts';
import { ShadowMode } from './ShadowMode';
import { AiJournal } from './AiJournal';
import { TastePortrait } from './TastePortrait';
import { LearnedRules } from './LearnedRules';
import { ProofSection } from './ProofSection';
import { forgetBlind } from './blindTest';
import { forgetMistakes } from '../core/learning/mistakes';
import { forgetReasons } from '../core/learning/reasons';
import { SafetyLine } from './TwinParts';
import { learningLine, refreshLearning, useLearning, useLessons } from './learning';
import { readTwin } from './twin';
import { beautyScore } from './beauty';
import { coverable } from './coverable';
import { Thumb } from './Thumb';
import './v38-ai.css';

/**
 * lumin/BrainScreen.tsx
 * „AI-ul tău”, 3.8: o propoziție mare peste pozele pe care le-ai păstrat, un buton, apoi ce a învățat și
 * oamenii tăi. Cifrele se spun doar când sunt măsurate. Istoricul și „Uită ce a învățat” stau închise jos:
 * erau pagini întregi de text pe care nu le caută nimeni la prima deschidere.
 */
export function BrainScreen() {
  const tr = useTr();
  const photos = usePacedPhotos();
  const locale = useStore(s => s.locale);
  const askConfirm = useStore(s => s.askConfirm);
  const rescorePhotos = useStore(s => s.rescorePhotos);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [refresh, setRefresh] = useState(0);
  const twin = readTwin();
  const learning = useLearning();
  // Același număr ca în titlu: citit o singură dată la deschidere, după proba oarbă rămânea „Am învățat din 11 alegeri”.
  const lessons = useLessons() ?? 0;
  const training = readTasteScore();
  const loved = favoritePeople();

  useEffect(() => {
    let alive = true;
    void contextEngine.keptSubjects().then(list => {
      if (alive) setSubjects([...new Set(list.map(x => translateSceneTag(x.tag, baseLocale(locale))))].slice(0, 6));
    }).catch(() => {});
    return () => { alive = false; };
  }, [locale, refresh]);

  const wall = useMemo(() => photos.filter(p => p.status === 'selected' && coverable(p))
    .sort((a, b) => beautyScore(b) - beautyScore(a)).slice(0, 6), [photos]);

  const forget = async () => {
    if (!await askConfirm(tr('lx.brain.forgetConfirm'), { confirmLabel: tr('lx.brain.forget'), danger: true })) return;
    await contextEngine.reset();
    forgetReasons();
    forgetMistakes();
    forgetBlind();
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

      <ProofSection />
      <ShadowMode />
      <TastePortrait />
      <LearnedRules key={refresh} />

      {(loved.length > 0 || subjects.length > 0) && (
        <section className="v38-ai-block">
          <h3>{tr('lx.brain.learned')}</h3>
          {loved.length > 0 && <p><span>{tr('lx.brain.loved')}</span> <b>{loved.map(f => f.name).join(', ')}</b></p>}
          {subjects.length > 0 && <p><span>{tr('lx.brain.subjects')}</span> <b>{subjects.join(', ')}</b></p>}
        </section>
      )}

      <section className="v38-ai-block">
        <h3>{tr('lx.brain.yourPeople')}</h3>
        <PeopleGrid />
      </section>

      <CloudSection />

      <details className="v38-ai-more">
        <summary>{tr('v38.ai.history')}</summary>
        <SafetyLine />
        <AiJournal />
      </details>
      <details className="v38-ai-more">
        <summary>{tr('v38.ai.memory')}</summary>
        <p>{tr('lx.brain.privacy')}</p>
        <button className="lx-btn danger-ghost wide" onClick={() => void forget()}>{tr('lx.brain.forget')}</button>
      </details>
    </div>
  );
}
