import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { useLx } from './lxStore';
import { useTr } from './context';
import { useLxPhotos } from './useLxPhotos';
import { learningAt, refreshLearning, useLearning, useLessons } from './learning';
import { readPairs } from '../core/learning/pairs';
import { MIN_LESSONS, countLessons, redecideIfJustTrained, trainable, typicalTrainingSample } from './trainingGate';

/**
 * lumin/TrainingCard.tsx
 * Pe Azi, cât AI-ul n-a primit destule exemple pentru o galerie mare:
 * „Ca să sortez singur 1.498 de poze, am nevoie de 30 de alegeri (ai 4)”,
 * cu antrenamentul la un buton. La prag, deciziile se refac pe toată biblioteca.
 */
export interface Training { lessons: number; pairs: number; left: number; total: number; start: () => void }

/**
 * Cât mai are AI-ul nevoie de exemple; `null` când are destule. Ecranul Azi îl ține mereu montat:
 * tot aici se refac deciziile când tocmai s-a atins pragul, chiar dacă pasul e arătat în altă formă.
 */
export function useTraining(enabled = true): Training | null {
  const tr = useTr();
  const photos = useLxPhotos();
  const setNotice = useStore(s => s.setNotice);
  const openSort = useLx(s => s.openSort);
  const sorting = useLx(s => s.sortIds !== null);
  useLearning();
  const lessons = useLessons();
  const [pairs, setPairs] = useState(0);

  // Recitit după fiecare sortare închisă: poate tocmai s-a atins pragul.
  useEffect(() => {
    if (sorting || !enabled) return;
    let alive = true;
    void Promise.all([countLessons(), refreshLearning()]).then(async ([n]) => {
      if (!alive) return;
      // L1-8: perechile alese (ecranul de lucru, „Care e mai bună?”) se văd separat — pragul rămâne pe corecții.
      setPairs(readPairs().length);
      if (n >= MIN_LESSONS && await redecideIfJustTrained()) setNotice(tr('lx.train.done'));
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorting, enabled]);

  // O dată pe listă, nu la fiecare randare a lui Azi: trece prin toată galeria, și la plecarea din filă.
  const asks = enabled && lessons !== null && lessons < MIN_LESSONS && photos.length >= 50;
  const some = useMemo(() => asks && trainable(photos, 1).length > 0, [asks, photos, sorting]); // eslint-disable-line react-hooks/exhaustive-deps -- după o sortare, „Revin mâine” schimbă răspunsul
  if (!asks || lessons === null || !some) return null;
  // Același număr ca în „AI-ul tău” și la Pilot.
  const { left } = learningAt(lessons);
  return {
    lessons, pairs, left, total: photos.length,
    start: () => { void typicalTrainingSample(photos, Math.min(20, Math.max(10, left))).then(ids => openSort(ids, tr('lx.train.sortTitle'))); }
  };
}

/** `state`: starea ținută deja de ecran (altfel și-o citește singur). */
export function TrainingCard({ state }: { state?: Training | null } = {}) {
  const tr = useTr();
  const own = useTraining(state === undefined);
  const training = state === undefined ? own : state;
  if (!training) return null;
  const { lessons, pairs, left, total } = training;
  return (
    <section className="lx-card lx-train" role="status">
      <span className="lx-eyebrow">{tr('lx.train.eyebrow')}</span>
      <b>{tr('lx.train.title', { total, need: MIN_LESSONS })}</b>
      <span>{pairs > 0 ? tr(pairs === 1 ? 'lx.train.subPairs.one' : 'lx.train.subPairs', { done: lessons, pairs, left }) : tr('lx.train.sub', { done: lessons, left })}</span>
      <div className="lx-progress small"><i style={{ width: `${Math.round((lessons / MIN_LESSONS) * 100)}%` }} /></div>
      <button className="lx-btn primary" onClick={training.start}>
        {tr('lx.train.go')}
      </button>
    </section>
  );
}
