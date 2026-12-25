import './v40-cauta.css';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { FaceCluster } from '../core/faceClustering';
import { useStore } from '../state/store';
import { vibrate } from '../ui/haptics';
import { FaceThumb } from './FaceThumb';
import { usePeopleFaces, type PersonFace } from './faces';
import { centre, dot } from '../core/faceSpace';
import { visiblePhotos } from './useLxPhotos';
import { autoNameFaces, markNotPerson, suggestFaces, type FaceSuggestion } from './faceIdentity';
import { useTr } from './context';
import { useLx } from './lxStore';
import { Thumb } from './Thumb';

/**
 * lumin/WhoIsThis.tsx
 * „Cine e?”: o față mare și un nume dintr-o atingere (cineva deja numit, „Mama”, „Tata”) sau scris
 * chiar acolo. Când seamănă cu cineva numit, întrebarea e „E Mia?”, cu Da și Nu. Aceeași carte pe
 * Azi, la prima privire și la Oameni (acolo, una după alta, cât mai sunt). Cu un nume, recunoașterea,
 * căutarea („Ada și mama”), poveștile și albumele devin personale.
 * „Nu acum” îl ascunde o săptămână.
 */
const SNOOZE_KEY = 'lumin-who-snooze';
const MIN_PHOTOS = 4;

function snoozed(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? '{}'); } catch { return {}; }
}

/**
 * Amânarea se scrie pentru TOATE pozele grupului, nu doar pentru prima:
 * ordinea membrilor vine din grupare și se poate schimba între rulări
 * (poze noi, regrupare), iar cheia pe `members[0]` făcea cardul să revină
 * imediat după „Nu acum”, deși omul îl amânase o săptămână. Grupurile sunt
 * disjuncte, deci o poză amânată nu poate ascunde alt grup.
 */
export function snoozeRecord(current: Record<string, number>, photoIds: readonly string[], until: number): Record<string, number> {
  const out = { ...current };
  for (const id of photoIds) out[id] = until;
  return out;
}

type Box = [number, number, number, number];
/**
 * Cât de aproape de cineva numit trebuie să fie un grup ca să întrebăm „E Mia?” în loc de „Cine e?”.
 * Se compară centrele: pe fețele de probă, nicio pereche de străini nu ajunge aici, iar un om împărțit
 * în două grupuri are 0,56–0,9 (docs/EVAL_IDENTITATE.md). La 0,38, cu un vecin, 2 din 2 întrebări erau greșite.
 */
const GUESS = 0.5;

/** Cel mai apropiat om numit de grupul ăsta, dacă seamănă destul și mult mai mult decât oricare altul. */
export function guessName(cluster: Pick<FaceCluster, 'members'>, persons: readonly { name: string; embeddings: readonly number[][] }[]): string | null {
  const faces = cluster.members.map(m => m.embedding).filter(e => e.length);
  if (!faces.length) return null;
  const mine = centre(faces);
  const list = persons.map(p => ({ name: p.name, own: p.embeddings.filter(e => e.length === mine.length) })).filter(p => p.own.length)
    .map(p => ({ name: p.name, s: dot(mine, centre(p.own)) })).sort((a, b) => b.s - a.s);
  return list[0] && list[0].s >= GUESS && (!list[1] || list[0].s - list[1].s >= 0.08) ? list[0].name : null;
}

/** Fața mare, întrebarea, răspunsurile. */
function FaceCard({ face, title, sub, like, pics, children }: { face: { photoId: string; box: Box }; title: string; sub?: string; like?: PersonFace; pics?: readonly string[]; children: ReactNode }) {
  const tr = useTr();
  const photos = useStore(s => s.photos);
  const shown = useMemo(() => { const by = new Map(photos.map(p => [p.id, p])); return (pics ?? []).map(id => by.get(id)).filter((p): p is NonNullable<typeof p> => !!p); }, [photos, pics]);
  return (
    <section className="v40-who" role="region" aria-label={title}>
      <div className="v40-who-face">
        <FaceThumb key={`${face.photoId}:${face.box[0]}`} photoId={face.photoId} box={face.box} size={208} sourceSize={1440} className="v40-face" />
        {like && <FaceThumb photoId={like.photoId} box={like.box} size={84} className="v40-face like" />}
      </div>
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
      {shown.length > 1 && (
        <div className="v40-who-pics">
          {shown.slice(0, 4).map((p, i) => <button key={p.id} onClick={() => useLx.getState().openViewer(shown.map(x => x.id), i)} aria-label={tr('v40.who.photo', { n: i + 1 })}><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /></button>)}
        </div>
      )}
      {children}
    </section>
  );
}

/** Numele dintr-o atingere: rudele nenumite încă, apoi un câmp. Cei numiți vin ca „E Mia?”, cu fața lor. */
function NamePick({ people, busy, onName }: { people: readonly PersonFace[]; busy: boolean; onName: (n: string) => void }) {
  const tr = useTr();
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const taken = new Set(people.map(p => p.name.toLowerCase()));
  const kin = [tr('v40.who.mum'), tr('v40.who.dad'), tr('v40.who.gran'), tr('v40.who.grandpa')].filter(n => !taken.has(n.toLowerCase()));
  if (writing) return (
    <form className="v40-who-form" onSubmit={e => { e.preventDefault(); const v = text.trim(); if (v) onName(v); }}>
      <input autoFocus value={text} onChange={e => setText(e.target.value)} placeholder={tr('v40.who.name')} aria-label={tr('v40.who.name')} enterKeyHint="done" autoCapitalize="words" />
      <button type="submit" className="lx-btn primary" disabled={busy || !text.trim()}>{tr('v40.who.save')}</button>
    </form>
  );
  return (
    <>
      <div className="v40-who-names">
        {people.slice(0, 4).map(p => <button key={p.name} disabled={busy} onClick={() => onName(p.name)}><FaceThumb photoId={p.photoId} box={p.box} size={32} />{p.name}</button>)}
        {kin.map(n => <button key={n} disabled={busy} onClick={() => onName(n)}>{n}</button>)}
      </div>
      <button className="lx-btn primary v40-main" disabled={busy} onClick={() => setWriting(true)}>{tr('v40.who.write')}</button>
    </>
  );
}

/** Câte poze are omul, numărate ca pe pagina lui: fără cele puse deoparte sau ascunse. */
export const countOf = (name: string): number => visiblePhotos().filter(p => !p.aside && p.personNames.includes(name)).length;

/** Dă numele unui grup întreg și caută același om în restul galeriei. */
export async function nameFaces(name: string, members: readonly { photoId: string; faceIndex: number; embedding: number[] }[], tr: ReturnType<typeof useTr>): Promise<void> {
  const st = useStore.getState();
  await st.enrollFaceCluster(name, members.map(m => ({ photoId: m.photoId, faceIndex: m.faceIndex, embedding: m.embedding })));
  await autoNameFaces().catch(() => 0);
  const count = countOf(name);
  st.setNotice(tr('v40.who.done', { name, count: Math.max(count, 1) }));
}

/** „Cine e?” pentru un grup; `left`: câți mai sunt după el. */
function ClusterCard({ cluster, people, left, onDone, onLater }: { cluster: FaceCluster; people: readonly PersonFace[]; left?: number; onDone: () => void; onLater: () => void }) {
  const tr = useTr();
  const persons = useStore(s => s.persons);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const guess = useMemo(() => { const n = guessName(cluster, persons); return n && !answered().has(`${cluster.members[0].photoId}:${n}`) ? n : null; }, [cluster, persons]);
  const pics = useMemo(() => [...new Set(cluster.members.map(m => m.photoId))], [cluster]);
  const face = cluster.members[0]; // cea mai limpede (lumin/faces.ts)
  const name = async (n: string) => {
    setBusy(true);
    vibrate(8);
    try { await nameFaces(n, cluster.members, tr); onDone(); } finally { setBusy(false); }
  };
  // „Nu” rămâne spus: pe fiecare față din grup, ca recunoașterea să nu mai propună numele ăsta.
  const deny = (n: string) => {
    setDenied(true);
    remember(`${cluster.members[0].photoId}:${n}`);
    void (async () => { for (const m of cluster.members) await markNotPerson(m.photoId, m.faceIndex, n).catch(() => {}); })();
  };
  const asks = guess && !denied ? guess : null;
  return (
    <FaceCard face={face} pics={pics} like={asks ? people.find(p => p.name === asks) : undefined} title={asks ? tr('v40.who.is', { name: asks }) : tr('lx.brain.whoIs')}
      sub={asks ? undefined : tr('v40.who.in', { count: pics.length })}>
      {asks ? (
        <div className="v40-yesno">
          <button className="lx-btn ghost" disabled={busy} onClick={() => deny(guess!)}>{tr('lx.isit.no')}</button>
          <button className="lx-btn primary" disabled={busy} onClick={() => void name(asks)}>{tr('lx.isit.yes')}</button>
        </div>
      ) : <NamePick people={people} busy={busy} onName={n => void name(n)} />}
      <button className="v40-act" disabled={busy} onClick={onLater}>{tr(left ? 'v40.who.skip' : 'lx.feed.later')}</button>
    </FaceCard>
  );
}

const snooze = (c: FaceCluster) => {
  const all = snoozeRecord(snoozed(), c.members.map(m => m.photoId), Date.now() + 7 * 86_400_000);
  try { localStorage.setItem(SNOOZE_KEY, JSON.stringify(all)); } catch { /* fără stocare */ }
};
const openClusters = (unknown: readonly FaceCluster[], least: number) => {
  const hidden = snoozed(), now = Date.now();
  return unknown.filter(c => new Set(c.members.map(m => m.photoId)).size >= least && !(hidden[c.members[0].photoId] > now)).sort((a, b) => b.members.length - a.members.length);
};

export function WhoIsThis() {
  const persons = useStore(s => s.persons);
  const faceVersion = useLx(s => s.faceVersion);
  const reader = useLx(s => s.reader);
  const [, bump] = useState(0);
  const { unknown, people } = usePeopleFaces(persons, faceVersion);
  if (reader) return null; // fețele se grupează după ce se termină citirea galeriei
  const cluster = openClusters(unknown, MIN_PHOTOS)[0];
  if (!cluster) return null;
  return <ClusterCard key={cluster.members[0].photoId} cluster={cluster} people={people} onDone={() => useLx.getState().bumpFaces()} onLater={() => { snooze(cluster); bump(x => x + 1); }} />;
}

/** La Oameni: întrebările una după alta. Întâi grupurile mari fără nume, apoi fețele nesigure. */
export function PeopleQuestions({ unknown, people }: { unknown: readonly FaceCluster[]; people: readonly PersonFace[] }) {
  const reader = useLx(s => s.reader);
  const [, bump] = useState(0);
  const list = openClusters(unknown, 2);
  if (reader) return null;
  if (!list.length) return <IsItThem people={people} />;
  return <ClusterCard key={list[0].members[0].photoId} cluster={list[0]} people={people} left={list.length - 1} onDone={() => useLx.getState().bumpFaces()} onLater={() => { snooze(list[0]); bump(x => x + 1); }} />;
}

/**
 * „E tot Ada?”: fețele pe care recunoașterea nu le-a putut pune singură, dar
 * care seamănă cu cineva numit. Un „Da” le pune numele (și învață din ele);
 * un „Nu” nu mai întreabă de fața asta și se scrie pe față (notPersonIds),
 * ca recunoașterea automată să nu pună mai târziu numele respins.
 */
const ASKED_KEY = 'lumin-isit-answered';
function answered(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(ASKED_KEY) ?? '[]') as string[]); } catch { return new Set(); }
}
function remember(key: string): void {
  const all = [...answered(), key].slice(-3000);
  try { localStorage.setItem(ASKED_KEY, JSON.stringify(all)); } catch { /* fără stocare */ }
}

export function IsItThem({ people }: { people?: readonly PersonFace[] } = {}) {
  const tr = useTr();
  const enrollFaceCluster = useStore(s => s.enrollFaceCluster);
  const faceVersion = useLx(s => s.faceVersion);
  const bumpFaces = useLx(s => s.bumpFaces);
  const reader = useLx(s => s.reader);
  const near = usePeopleFaces(useStore(x => x.persons), faceVersion);
  const [list, setList] = useState<FaceSuggestion[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (reader) return;
    let alive = true;
    void suggestFaces(answered()).then(r => { if (alive) setList(r); }).catch(() => {});
    return () => { alive = false; };
  }, [faceVersion, reader]);
  const current = list[0];
  // Pe Azi, o singură întrebare odată: „Cine e?” trece înainte.
  if (!current || reader || (!people && openClusters(near.unknown, MIN_PHOTOS).length > 0)) return null;
  const key = `${current.face.photoId}:${current.face.faceIndex}`;
  const next = () => { remember(key); setList(l => l.slice(1)); };
  const yes = async () => {
    setBusy(true);
    vibrate(8);
    try {
      await enrollFaceCluster(current.name, [{ photoId: current.face.photoId, faceIndex: current.face.faceIndex, embedding: current.face.embedding }]);
      // Mesajul motorului („înrolată din 1 detecții”) nu e pentru om.
      useStore.getState().setNotice(tr('v40.who.done', { name: current.name, count: Math.max(1, countOf(current.name)) }));
      next();
      bumpFaces();
    } finally { setBusy(false); }
  };
  const no = async () => {
    setBusy(true);
    vibrate(8);
    try {
      // Respingerea se scrie pe față, în baza de date (markNotPerson): doar
      // amintită local, recunoașterea automată putea pune mai târziu exact
      // numele spus „nu” de om.
      await markNotPerson(current.face.photoId, current.face.faceIndex, current.name).catch(() => {});
      next();
    } finally { setBusy(false); }
  };
  return (
    <FaceCard face={current.face} like={(people ?? near.people).find(p => p.name === current.name)} title={tr('v40.who.is', { name: current.name })}>
      <div className="v40-yesno">
        <button className="lx-btn ghost" disabled={busy} onClick={() => void no()}>{tr('lx.isit.no')}</button>
        <button className="lx-btn primary" disabled={busy} onClick={() => void yes()}>{tr('lx.isit.yes')}</button>
      </div>
      {list.length > 1 && <p>{tr('v40.who.left', { count: list.length - 1 })}</p>}
    </FaceCard>
  );
}
