import { readLikes } from '../core/likes';
import { useTr } from './context';
import { usePilotUi } from './pilotUi';

/** În „AI-ul tău”: ce ai spus că păstrezi de obicei, de schimbat oricând (LikesSheet.tsx). */
export function LikesRow() {
  const tr = useTr();
  const show = usePilotUi(s => s.show);
  usePilotUi(s => s.open); // se recitește după ce se închide foaia
  const likes = readLikes();
  const said = likes ? [...likes.kinds, ...(likes.blurry ? ['blurry'] : [])].map(k => tr(`v41.like.${k}`)).join(' · ') : '';
  return (
    <section className="v38-ai-block">
      <button className="lx-row button" onClick={() => show('likes')}>
        <span><b>{tr('v41.like.title')}</b><small>{said || tr('v41.like.row')}</small></span>
        <span aria-hidden="true">›</span>
      </button>
    </section>
  );
}
