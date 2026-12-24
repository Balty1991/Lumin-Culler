import { useEffect, useMemo, useState } from 'react';
import { usePacedPhotos } from './useLxPhotos';
import { useTr } from './context';
import { useLx } from './lxStore';
import { beautyScore } from './beauty';
import { Thumb } from './Thumb';
import { facePosition, loadGeo, peekGeo } from './sortFit';

const MAX = 5;

/** Finalul sortării: cele mai reușite poze păstrate acum, așezate una câte una. Atinsă, se deschide mare. */
export function KeptCollage({ ids }: { ids: readonly string[] }) {
  const tr = useTr();
  const photos = usePacedPhotos();
  const top = useMemo(() => {
    const set = new Set(ids);
    const kept = photos.filter(p => set.has(p.id) && p.status === 'selected' && !p.aside).sort((a, b) => beautyScore(b) - beautyScore(a));
    // Două cadre din aceeași serie ar arăta ca o greșeală.
    const seen = new Set<string>();
    return kept.filter(p => !p.groupId || (!seen.has(p.groupId) && !!seen.add(p.groupId))).slice(0, MAX);
  }, [ids, photos]);
  const [, tick] = useState(0);
  const key = top.map(p => p.id).join(',');
  useEffect(() => {
    let alive = true;
    for (const p of top) if (!peekGeo(p.id)) void loadGeo(p.id, p.edits).then(() => { if (alive) tick(n => n + 1); });
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!top.length) return null;
  return (
    <div className={`v38r-collage n${top.length}`}>
      {top.map((p, i) => {
        const geo = peekGeo(p.id);
        return (
          <button key={p.id} type="button" aria-label={tr('lx.sort.recapOpen', { index: i + 1, count: top.length })}
            style={{ ['--pos' as string]: (geo && facePosition(geo, 3 / 4)) ?? '50% 35%' }}
            onClick={() => useLx.getState().openViewer(top.map(x => x.id), i)}>
            <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
          </button>
        );
      })}
    </div>
  );
}
