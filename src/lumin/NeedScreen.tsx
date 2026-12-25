import { createPortal } from 'react-dom';
import { useLxActions, useTr } from './context';
import { Icon } from './icons';
import { useLx } from './lxStore';
import { Shot } from './creationShots';
import { clean } from './beauty';
import { coverable } from './coverable';
import { useLxPhotos } from './useLxPhotos';
import type { Need } from './studioNeeds';

/**
 * lumin/NeedScreen.tsx
 * În locul mesajului „nu ai destule poze”: ce lipsește, în cifre, pozele potrivite la vedere și
 * butonul care duce la ele. Nu hotărăște nimic singur; omul păstrează ce vrea.
 */
export function NeedScreen({ need, title, onClose, extra }: { need: Need; title: string; onClose: () => void; /** O altă ușă, când există (ex. albumul altei luni). */ extra?: { label: string; go: () => void } }) {
  const tr = useTr();
  const { pick } = useLxActions();
  const photos = useLxPhotos();
  const missing = need.need - need.have;
  // Pozele de arătat: cele de hotărât; fără ele, ce mai e recent, ca ecranul să nu fie gol.
  const byId = new Map(photos.map(p => [p.id, p]));
  // La „numește un om”, chipurile întâi: pizza și lacul nu spuneau despre cine e vorba.
  const live = photos.filter(p => p.status !== 'rejected' && coverable(p));
  const faces = need.what === 'names' || need.what === 'people' ? live.filter(p => (p.faceCount ?? 0) > 0) : [];
  const shots = (need.ids.length ? need.ids.map(id => byId.get(id)) : (faces.length >= 3 ? faces : live).slice(0, 5)).filter(p => !!p).sort((a, b) => Number(clean(b)) - Number(clean(a))).slice(0, 5);
  const go = () => {
    onClose();
    const lx = useLx.getState();
    if (need.go === 'sort') lx.openSort(need.ids, title);
    else if (need.go === 'people') { lx.setTab('days'); lx.setGalleryView('people'); }
    else if (need.go === 'gallery') { lx.setTab('days'); lx.setGalleryView('wall'); }
    else pick();
  };
  const one = missing === 1 ? '.one' : '';
  return createPortal(
    <div className="lx rc v38-need" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`v38-need-shots n${shots.length}`} aria-hidden="true">{shots.map(p => <Shot key={p!.id} photo={p!} />)}</div>
      <button className="v38-glass v38-need-x" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
      <div className="v38-need-text">
        <span className="v38-need-tool">{title}</span>
        <h1>{tr(`v38.cre.need.${need.what}${one}`, { count: missing })}</h1>
        <p>{tr(`v38.cre.need.${need.what}.why`, { need: need.need })}</p>
        {need.pending > 0 && <p>{tr('v38.cre.need.pending', { count: need.pending })}</p>}
        <button className="v38-cta" onClick={go}>
          {need.go === 'sort' ? tr(need.ids.length === 1 ? 'v38.cre.need.go.sort.one' : 'v38.cre.need.go.sort', { count: need.ids.length }) : tr(`v38.cre.need.go.${need.go}`)}
        </button>
        {extra && <button className="v38-link" onClick={extra.go}>{extra.label}</button>}
        <button className="v38-link" onClick={onClose}>{tr('v38.cre.need.later')}</button>
      </div>
    </div>,
    document.body
  );
}

/** Titlul vorbit al unei creații, pentru ecranele de mai sus. */
export const toolTitle = (id: string) => (id === 'kid' ? 'v39.kid.tool.t' : id === 'card' || id === 'week' ? `v38.cre.t.${id}` : `lx.studio.t.${id}`);
