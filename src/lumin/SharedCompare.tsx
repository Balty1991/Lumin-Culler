import { seriesLeader, useStore } from '../state/store';
import { useLx } from './lxStore';
import { SeriesPicker } from './SwipeSort';

/**
 * lumin/SharedCompare.tsx
 * „Care e mai bună?”: 2–10 poze trimise către Cherrypic din WhatsApp sau din galerie se deschid una lângă
 * alta, cu alegerea AI-ului, iar cea aleasă pleacă mai departe. Nu respinge și nu șterge nimic: cele
 * primite sunt copii, iar omul a întrebat doar pe care s-o trimită.
 */
export function SharedCompare({ ids }: { ids: readonly string[] }) {
  const photos = useStore(s => s.photos);
  const close = () => useLx.getState().setShared(null);
  const set = new Set(ids);
  const list = photos.filter(p => set.has(p.id));
  if (list.length < 2) return null;
  // Steaua apare abia după ce toate au fost citite până la capăt: pe miniatură, o poză mișcată poate câștiga.
  const read = list.every(p => !p.facesPending);
  return (
    <SeriesPicker share ids={list.map(p => p.id)} aiPick={read ? seriesLeader(list)?.id ?? null : null} onClose={close}
      onPick={id => { close(); void useStore.getState().exportSelection('apps', [id]); }} />
  );
}
