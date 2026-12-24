import './v40-cauta.css';
import { useMemo, useState } from 'react';
import { intlTag, plural } from '../i18n';
import { useStore } from '../state/store';
import { useTr } from './context';
import { autoNameFaces } from './faceIdentity';
import { rememberPersonFace, usePeopleFaces, type LooseFace } from './faces';
import { FaceThumb } from './FaceThumb';
import { Icon } from './icons';
import { useLx } from './lxStore';
import { PERSON_GROUPS, readPersonGroups, type PersonGroup } from './personGroups';
import { PickPerson } from './PersonPage';
import { PeopleQuestions } from './WhoIsThis';

const key = (f: LooseFace) => `${f.photoId}#${f.faceIndex}`;

/**
 * lumin/People.tsx
 * Oamenii tăi. Sus, o singură întrebare odată („Cine e?” sau „E Mia?”, vezi WhoIsThis.tsx), apoi cei
 * numiți, cu fața mare. Fețele pe care telefonul nu le-a putut lega de nimeni stau strânse jos: atingi
 * toate fețele cuiva și le dai un nume dintr-o dată (raportat: „multe fețe sunt aceeași persoană”).
 */
export function PeopleGrid({ onOpen }: { onOpen?: (name: string) => void }) {
  const tr = useTr();
  const persons = useStore(s => s.persons);
  const enrollFaceCluster = useStore(s => s.enrollFaceCluster);
  const setNotice = useStore(s => s.setNotice);
  const locale = useStore(s => s.locale);
  const faceVersion = useLx(s => s.faceVersion);
  const faceProgress = useLx(s => s.faceProgress);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Map<string, LooseFace>>(new Map());
  const [asking, setAsking] = useState(false);
  const [group, setGroup] = useState<PersonGroup | null>(null);
  // Data pozei fiecărei fețe: numele accesibil al butoanelor de ales fețe (n-au niciun text, doar fața).
  const photoDates = useMemo(() => new Map(useStore.getState().photos.map(p => [p.id, p.capturedAt ?? p.importedAt])), [faceVersion, refresh]); // eslint-disable-line react-hooks/exhaustive-deps
  const { people, unknown, loose } = usePeopleFaces(persons, faceVersion + refresh * 1e6);
  const groups = readPersonGroups();
  const toggle = (f: LooseFace) => setPicked(prev => {
    const next = new Map(prev);
    if (next.has(key(f))) next.delete(key(f)); else next.set(key(f), f);
    return next;
  });
  const namePicked = async (value: string) => {
    const faces = [...picked.values()];
    setAsking(false);
    if (!faces.length) return;
    setBusy(true);
    try {
      await enrollFaceCluster(value, faces.map(f => ({ photoId: f.photoId, faceIndex: f.faceIndex, embedding: [] })));
      if (!people.some(p => p.name === value)) rememberPersonFace(value, faces[0]);
      await autoNameFaces().catch(() => 0);
      setNotice(tr('v40.who.done', { name: value, count: Math.max(1, useStore.getState().photos.filter(p => p.personNames.includes(value)).length) }));
      setPicked(new Map());
    } finally { setBusy(false); setRefresh(n => n + 1); }
  };

  const learning = faceProgress && faceProgress.total > 0 && (
    <div className="lx-face-learning" role="status">
      <span>{tr('lx.people.learning', { done: faceProgress.done, total: faceProgress.total })}</span>
      <div className="lx-progress small"><i style={{ width: `${Math.round((faceProgress.done / faceProgress.total) * 100)}%` }} /></div>
    </div>
  );
  if (!people.length && !unknown.length && !loose.length) return (
    <>
      {learning}
      <div className="v40-none">
        <h2>{tr('lx.people.emptyTitle')}</h2>
        <p>{tr('lx.brain.peopleNone')}</p>
      </div>
    </>
  );
  const shown = people.filter(p => !group || groups[p.name] === group);

  return (
    <>
      {learning}
      <PeopleQuestions unknown={unknown} people={people} />
      {people.length > 0 && PERSON_GROUPS.some(g => people.some(p => groups[p.name] === g)) && (
        <div className="lx-chips v40-groups">
          <button className={group === null ? 'lx-chip-btn on' : 'lx-chip-btn'} onClick={() => setGroup(null)}>{tr('lx.group.all')}</button>
          {PERSON_GROUPS.filter(g => people.some(p => groups[p.name] === g)).map(g => (
            <button key={g} className={group === g ? 'lx-chip-btn on' : 'lx-chip-btn'} onClick={() => setGroup(g)}>{tr(`lx.group.${g}`)}</button>
          ))}
          {group && (
            <button className="lx-chip-btn" onClick={() => {
              const names = new Set(shown.map(p => p.name));
              const ids = useStore.getState().photos.filter(ph => ph.status === 'selected' && ph.personNames.some(n => names.has(n))).sort((a, b) => (b.capturedAt ?? 0) - (a.capturedAt ?? 0)).map(ph => ph.id);
              if (ids.length) useLx.getState().openViewer(ids);
            }}>{tr('lx.group.album')}</button>
          )}
        </div>
      )}
      {shown.length > 0 && (
        <div className="v40-people">
          {shown.map(p => (
            <button key={p.name} disabled={busy} onClick={() => (onOpen ? onOpen(p.name) : (useLx.getState().setTab('days'), useLx.getState().setGalleryView('people')))}>
              <FaceThumb photoId={p.photoId} box={p.box} size={104} className="v40-face" />
              <b>{p.name}</b>
              <small>{tr(plural(p.photoIds.length, 'v40.cauta.photos.one', 'v40.cauta.photos'), { count: p.photoIds.length })}</small>
            </button>
          ))}
        </div>
      )}
      {loose.length > 0 && (
        <details className="v40-loose" open={picked.size > 0 || (!unknown.length && !people.length)}>
          <summary><span><b>{tr('v40.loose.title')}</b><small>{tr('v40.loose.sub')}</small></span><span className="lx-chev" aria-hidden="true">›</span></summary>
          <div className="v40-people small">
            {loose.map(f => (
              <button key={key(f)} className={picked.has(key(f)) ? 'on' : ''} disabled={busy} onClick={() => toggle(f)} aria-pressed={picked.has(key(f))}
                aria-label={photoDates.get(f.photoId) ? new Date(photoDates.get(f.photoId)!).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' }) : undefined}>
                <FaceThumb photoId={f.photoId} box={f.box} size={72} className="v40-face" />
                {picked.has(key(f)) && <span className="v40-tick" aria-hidden="true"><Icon name="check" size={16} /></span>}
              </button>
            ))}
          </div>
        </details>
      )}
      {picked.size > 0 && (
        <div className="lx-pickbar" role="region" aria-live="polite">
          <span>{tr(picked.size === 1 ? 'lx.people.picked.one' : 'lx.people.picked', { count: picked.size })}</span>
          <button className="lx-btn ghost small" onClick={() => setPicked(new Map())}>{tr('lx.people.clear')}</button>
          <button className="lx-btn primary small" disabled={busy} onClick={() => setAsking(true)}>{tr('lx.brain.whoIs')}</button>
        </div>
      )}
      {asking && <PickPerson title={tr('lx.brain.whoIs')} people={people} allowNew onPick={n => void namePicked(n)} onClose={() => setAsking(false)} />}
    </>
  );
}
