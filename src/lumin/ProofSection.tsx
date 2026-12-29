import { useEffect, useMemo, useState } from 'react';
import { hasLife } from '../core/life';
import { openMistakes } from '../core/learning/mistakes';
import { readTasteModel, usableTaste } from '../core/learning/personalTaste';
import { translateSceneTag } from '../core/sceneTagLabels';
import { baseLocale, plural } from '../i18n';
import { useStore } from '../state/store';
import { BLIND_MIN, BLIND_SIZE, blindPool, lastBlind } from './blindTest';
import { useTr } from './context';
import { usePilotUi } from './pilotUi';
import { useLxPhotos } from './useLxPhotos';

/**
 * lumin/ProofSection.tsx
 * În „AI-ul tău”: dovada (ultima probă oarbă), cât ghicește modelul de gust la alegeri nevăzute și greșelile din
 * care mai are de învățat.
 */
export function ProofSection() {
  const tr = useTr();
  const photos = useLxPhotos();
  const show = usePilotUi(s => s.show);
  // Se recitește după ce se închide un ecran: atunci s-a schimbat rezultatul.
  const open = usePilotUi(s => s.open);
  const { last, pool, wrong, model } = useMemo(() => {
    void open;
    const m = readTasteModel();
    return { last: lastBlind(), pool: blindPool(photos).length, wrong: openMistakes(photos).length, model: usableTaste(m) ? { percent: Math.round(m.accuracy * 100), count: m.n } : null };
  }, [photos, open]);
  const words = useTasteWords(model?.count);
  const locale = useStore(s => s.locale);
  const list = (keys: string[]) => keys.map(k => translateSceneTag(k, baseLocale(locale))).join(', ');
  const enough = pool >= BLIND_MIN;
  if (!last && !enough && !wrong && !model) return null;
  return (
    <section className="v38-ai-block">
      <h3>{tr('v41.proof.title')}</h3>
      {last && <p className="v41-proof"><b>{tr('v41.blind.result', { hits: last.hits, total: last.total })}</b>
        <span aria-hidden="true">{Array.from({ length: last.total }, (_, i) => <i key={i} className={i < last.hits ? 'on' : undefined} />)}</span></p>}
      {model && <p>{tr('v41.proof.model', model)}{words && words.likes.length > 0 && ` ${tr('v41.gust.words', { list: list(words.likes) })}`}{words && words.dislikes.length > 0 && ` ${tr('v41.gust.wordsNot', { list: list(words.dislikes) })}`}</p>}
      {enough ? (
        <button className="lx-row button" onClick={() => show('blind')}>
          <span><b>{tr('v41.blind.title')}</b><small>{tr(last ? 'v41.proof.again' : 'v41.proof.sub', { count: Math.min(BLIND_SIZE, pool) })}</small></span>
          <span aria-hidden="true">›</span>
        </button>
      ) : last && <p>{tr('v41.proof.few')}</p>}
      {wrong > 0 && (
        <button className="lx-row button" onClick={() => show('lesson')}>
          <span><b>{tr(plural(wrong, 'v41.lesson.row.one', 'v41.lesson.row'), { count: wrong })}</b><small>{tr('v41.lesson.rowSub')}</small></span>
          <span aria-hidden="true">›</span>
        </button>
      )}
    </section>
  );
}

/** Spre ce înclină modelul de gust, în cuvinte (CLIP); doar când a trecut testul pe alegeri nevăzute. */
function useTasteWords(changed: unknown): { likes: string[]; dislikes: string[] } | null {
  const [words, setWords] = useState<{ likes: string[]; dislikes: string[] } | null>(null);
  useEffect(() => {
    let alive = true;
    const m = readTasteModel();
    if (!usableTaste(m)) { setWords(null); return; }
    void import('../core/clip/clipEngine').then(({ tasteConcepts }) => {
      if (!alive) return;
      const all = tasteConcepts(m.w);
      const likes = all.filter(x => x.score > 0).slice(0, 3).map(x => x.key);
      // Oamenii și animalele nu stau la „mai rar”, nici în cuvinte.
      const dislikes = all.filter(x => x.score < 0 && !hasLife({ sceneTags: [x.key] })).slice(-3).reverse().map(x => x.key);
      setWords(likes.length + dislikes.length ? { likes, dislikes } : null);
    }).catch(() => setWords(null));
    return () => { alive = false; };
  }, [changed]);
  return words;
}
