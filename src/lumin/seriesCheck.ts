import { db } from '../core/db';
import { clipVectorsOf } from '../core/photoVectors';
import { splitSeries } from '../core/seriesSplit';
import { humanChoice, useStore, writeAuto } from '../state/store';

/**
 * lumin/seriesCheck.ts
 * Trece prin serii după ce CLIP a văzut pozele (clipBackfill) și scoate cadrele care arată altceva. Ce a scos
 * AI-ul doar fiindcă „mai era una aproape la fel” revine la „de decis”; ce a hotărât omul rămâne cum e.
 */
export async function checkSeriesByClip(): Promise<number> {
  const groups = new Map<string, string[]>();
  const known = new Set<string>();
  for (const p of useStore.getState().photos) {
    if (!p.groupId || p.aside) continue;
    known.add(p.groupId);
    const g = groups.get(p.groupId); if (g) g.push(p.id); else groups.set(p.groupId, [p.id]);
  }
  const changes = new Map<string, { groupId: string; review: boolean }>();
  const list = [...groups.entries()].filter(([, ids]) => ids.length > 1);
  for (let i = 0; i < list.length; i += 60) {
    const part = list.slice(i, i + 60);
    const ids = part.flatMap(([, g]) => g);
    const [vectors, rows] = await Promise.all([clipVectorsOf(ids), db.photos.bulkGet(ids)]);
    const row = new Map(rows.filter(r => !!r).map(r => [r!.id, r!]));
    for (const [groupId, g] of part) {
      const pieces = splitSeries(g.map(id => ({ id, hash: row.get(id)?.dHash, clip: vectors.get(id) })));
      if (!pieces) continue;
      // Seria rămâne la bucata cea mai mare; celelalte primesc serie proprie doar dacă au măcar două cadre.
      const [main, ...rest] = [...pieces].sort((a, b) => b.length - a.length);
      const keepsName = main.length > 1;
      for (const piece of keepsName ? rest : pieces) {
        let name = '';
        if (piece.length > 1) { name = `g-${piece[0].slice(0, 8)}`; if (known.has(name)) name = `${groupId}-${piece[0].slice(0, 8)}`; known.add(name); }
        for (const id of piece) { const r = row.get(id); changes.set(id, { groupId: name, review: r?.status === 'rejected' && r.aiDecided === true && !name }); }
      }
    }
    await new Promise(r => setTimeout(r, 0));
  }
  if (!changes.size) return 0;
  await db.transaction('rw', db.photos, async () => {
    for (const [id, c] of changes) await db.photos.update(id, { groupId: c.groupId });
  });
  const back = await writeAuto([...changes].filter(([, c]) => c.review).map(([id]) => [id, { status: 'review' }] as const));
  useStore.setState(s => ({ photos: s.photos.map(p => { const c = changes.get(p.id); return c ? { ...p, groupId: c.groupId || undefined, ...(back.has(p.id) && !humanChoice(p) ? { status: 'review' as const } : {}) } : p; }) }));
  return changes.size;
}
