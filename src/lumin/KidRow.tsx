import './v39-album.css';
import { useEffect, useState } from 'react';
import { db } from '../core/db';
import { useStore, type PhotoView } from '../state/store';
import { useTr } from './context';
import { kidRecordId } from './kidStory';
import { useLx } from './lxStore';

/**
 * lumin/KidRow.tsx
 * Intrarea în „Povestea copilului” de pe pagina unui om. „E copil” îl spune omul, o dată; aplicația
 * nu ghicește vârste. Marcajul e pe id-ul omului, deci rămâne și dacă îi schimbi numele.
 */
export const personIdOf = (name: string): string | undefined => useStore.getState().persons.find(p => p.name === name)?.id;

/** Marchează omul drept copil (dacă nu e deja) și îi deschide povestea. */
export async function openKid(name: string): Promise<void> {
  const id = personIdOf(name);
  if (!id) return;
  const key = kidRecordId(id);
  if (!(await db.albums.get(key))) await db.albums.put({ id: key, kind: 'kid', title: '', pages: [], removed: [], updatedAt: Date.now() });
  useLx.getState().openKidStory(id);
}

export function KidRow({ name, list }: { name: string; list: readonly PhotoView[] }) {
  const tr = useTr();
  const id = useStore(s => s.persons.find(p => p.name === name)?.id);
  const open = useLx(s => s.kidStory);
  const [marked, setMarked] = useState(false);
  useEffect(() => {
    let alive = true;
    if (id && !open) void db.albums.get(kidRecordId(id)).then(r => { if (alive) setMarked(!!r); }).catch(() => undefined);
    return () => { alive = false; };
  }, [id, open]);
  if (!id || list.filter(p => p.capturedAt !== undefined && !p.aside).length < 2) return null;
  return (
    <button className="lx-row button v39-kid-row" onClick={() => void openKid(name)}>
      <span><b>{tr(marked ? 'v39.kid.row' : 'v39.kid.row.ask', { name })}</b><small>{tr(marked ? 'v39.kid.row.sub' : 'v39.kid.row.ask.sub')}</small></span>
      <span className="lx-chev" aria-hidden="true">›</span>
    </button>
  );
}
