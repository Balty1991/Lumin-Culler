import './v39-album.css';
import { useEffect, useState } from 'react';
import { db } from '../core/db';
import { useStore, type PhotoView } from '../state/store';
import { useTr } from './context';
import { readBirthdays } from './birthdays';
import { kidRecordId } from './kidStory';
import { useLx } from './lxStore';

/**
 * lumin/KidRow.tsx
 * Intrarea în „Povestea copilului” de pe pagina unui om. „E copil” îl spune omul, o dată; aplicația
 * doar întreabă, când are un semn. Marcajul e pe id-ul omului, deci rămâne și dacă îi schimbi numele.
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

/** Sub atâția ani împliniți, cineva cu ziua de naștere știută e copil. */
const KID_YEARS = 14;

/**
 * `child`: fețele lui sunt de copil mic. Pe pagina omului, întrebarea „e copil?” apare doar cu un semn
 * (fețele, anul nașterii, povestea deja începută) — raportat: „Ina e copil?” la un adult. La „⋯”
 * (`menu`) rămâne pentru copiii mari, pe care fețele nu-i dau de gol, dar nu pentru un adult știut.
 */
export function KidRow({ name, list, child, menu }: { name: string; list: readonly PhotoView[]; child?: boolean; menu?: boolean }) {
  const tr = useTr();
  const id = useStore(s => s.persons.find(p => p.name === name)?.id);
  const open = useLx(s => s.kidStory);
  const [marked, setMarked] = useState(false);
  const born = readBirthdays()[name]?.year;
  const sign = marked || (born ? new Date().getFullYear() - born < KID_YEARS : !!child);
  useEffect(() => {
    let alive = true;
    if (id && !open) void db.albums.get(kidRecordId(id)).then(r => { if (alive) setMarked(!!r); }).catch(() => undefined);
    return () => { alive = false; };
  }, [id, open]);
  if (!id || list.filter(p => p.capturedAt !== undefined && !p.aside).length < 2) return null;
  if (menu ? sign || (born !== undefined && !sign) : !sign) return null;
  return (
    <button className="lx-row button v39-kid-row" onClick={() => void openKid(name)}>
      <span><b>{tr(marked ? 'v39.kid.row' : 'v39.kid.row.ask', { name })}</b><small>{tr(marked ? 'v39.kid.row.sub' : 'v39.kid.row.ask.sub')}</small></span>
      <span className="lx-chev" aria-hidden="true">›</span>
    </button>
  );
}
