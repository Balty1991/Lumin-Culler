import './v40-cauta.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { intlTag, plural } from '../i18n';
import { useStore } from '../state/store';
import { useTr } from './context';
import { canEmbedFaces, markNotHuman } from './faceIdentity';
import { peopleSettled, rememberPersonFace, usePeopleFaces, type LooseFace } from './faces';
import { FaceThumb } from './FaceThumb';
import { learnFaces } from './learnFaces';
import { alikeTo, bringNear } from './looseOrder';
import { Icon } from './icons';
import { useLx } from './lxStore';
import { PERSON_GROUPS, readPersonGroups, type PersonGroup } from './personGroups';
import { PickPerson } from './PersonPage';
import { MoreSheet, PeopleQuestions, useNaming } from './WhoIsThis';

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
  const locale = useStore(s => s.locale);
  const faceVersion = useLx(s => s.faceVersion);
  const faceProgress = useLx(s => s.faceProgress);
  const [picked, setPicked] = useState<Map<string, LooseFace>>(new Map());
  const [asking, setAsking] = useState(false);
  const [group, setGroup] = useState<PersonGroup | null>(null);
  // Data pozei fiecărei fețe: numele accesibil al butoanelor de ales fețe (n-au niciun text, doar fața).
  const photoDates = useMemo(() => new Map(useStore.getState().photos.map(p => [p.id, p.capturedAt ?? p.importedAt])), [faceVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const { people, unknown, loose } = usePeopleFaces(persons, faceVersion);
  const naming = useNaming();
  const [marking, setMarking] = useState(false);
  const busy = naming.working || marking;
  // Cine deschide Oamenii vrea fețele acum: nu mai așteaptă până stă telefonul.
  useEffect(() => { if (canEmbedFaces()) void learnFaces(true); }, []);
  // Prima față atinsă ține locul: cele asemănătoare vin lângă ea, iar ordinea nu se mai schimbă sub deget.
  const [anchor, setAnchor] = useState<LooseFace | null>(null);
  const row = useMemo(() => bringNear(loose, anchor), [loose, anchor]);
  const alike = useMemo(() => alikeTo(loose, [...picked.values()]), [loose, picked]);
  const near = new Set(alike.map(key));
  const clear = () => { setPicked(new Map()); setAnchor(null); };
  const groups = readPersonGroups();
  const toggle = (f: LooseFace) => {
    const next = new Map(picked);
    if (!next.delete(key(f))) next.set(key(f), f);
    setPicked(next);
    setAnchor(next.size ? anchor ?? f : null);
  };
  const namePicked = (value: string) => {
    const faces = [...picked.values()];
    setAsking(false);
    if (!faces.length) return;
    if (!people.some(p => p.name === value)) rememberPersonFace(value, faces[0]);
    void naming.give(value, faces.map(f => ({ photoId: f.photoId, faceIndex: f.faceIndex, embedding: f.embedding ?? [] }))).then(clear);
  };
  const notHuman = async () => {
    setMarking(true);
    try { await markNotHuman([...picked.values()]); useLx.getState().bumpFaces(); await peopleSettled(); clear(); } finally { setMarking(false); }
  };

  // După ce întrebările s-au văzut o dată, rămân: fețele învățate între timp nu le mai iau de sub degetul omului.
  const asked = useRef(false);
  const learning = faceProgress && faceProgress.total > 0 && !asked.current && (
    <div className="lx-face-learning" role="status">
      <span>{tr('lx.people.learning', { done: faceProgress.done, total: faceProgress.total })}</span>
      <div className="lx-progress small"><i style={{ width: `${Math.round((faceProgress.done / faceProgress.total) * 100)}%` }} /></div>
    </div>
  );
  // Cât se învață câteva fețe, întrebările așteaptă: ar cere de mai multe ori același om.
  const soon = !asked.current && !!faceProgress && faceProgress.total > 0 && faceProgress.total <= 150;
  if (!soon && unknown.length) asked.current = true;
  if (!people.length && ((!unknown.length && !loose.length) || soon)) return learning || (
    <>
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
      {!soon && !naming.more && !busy && <PeopleQuestions unknown={unknown} people={people} />}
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
      {loose.length > 0 && !soon && (
        <details className={picked.size ? 'v40-loose picking' : 'v40-loose'} open={picked.size > 0 || (!unknown.length && !people.length)}>
          <summary><span><b>{tr('v40.loose.title')}</b><small>{tr('v40.loose.sub')}</small></span><span className="lx-chev" aria-hidden="true">›</span></summary>
          <div className="v40-people small">
            {row.map(f => (
              <button key={key(f)} className={picked.has(key(f)) ? 'on' : near.has(key(f)) ? 'near' : ''} disabled={busy} onClick={() => toggle(f)} aria-pressed={picked.has(key(f))}
                aria-label={photoDates.get(f.photoId) ? new Date(photoDates.get(f.photoId)!).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' }) : undefined}>
                <FaceThumb photoId={f.photoId} box={f.box} size={72} className="v40-face" />
                {picked.has(key(f)) && <span className="v40-tick" aria-hidden="true"><Icon name="check" size={16} /></span>}
              </button>
            ))}
          </div>
        </details>
      )}
      {picked.size > 0 && (
        <div className="lx-pickbar v40-pick" role="region" aria-live="polite">
          <span>{tr(picked.size === 1 ? 'lx.people.picked.one' : 'lx.people.picked', { count: picked.size })}</span>
          <button className="v40-round" disabled={busy} onClick={clear} aria-label={tr('lx.people.clear')}><Icon name="x" size={20} /></button>
          {alike.length > 0 && <button className="lx-btn ghost small v40-alike" disabled={busy} onClick={() => setPicked(new Map([...picked, ...alike.map(f => [key(f), f] as const)]))}>{tr(alike.length === 1 ? 'v40.loose.near.one' : 'v40.loose.near', { count: alike.length })}</button>}
          <button className="lx-btn ghost small" disabled={busy} onClick={() => void notHuman()}>{tr('v40.loose.notHuman')}</button>
          <button className="lx-btn primary small" disabled={busy} onClick={() => setAsking(true)}>{tr('lx.brain.whoIs')}</button>
        </div>
      )}
      {asking && <PickPerson title={tr('lx.brain.whoIs')} people={people} allowNew onPick={namePicked} onClose={() => setAsking(false)} />}
      {naming.more && <MoreSheet naming={naming} people={people} />}
    </>
  );
}
