import './v40-cauta.css';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { FaceCluster } from '../core/faceClustering';
import { plural } from '../i18n';
import { useStore } from '../state/store';
import { vibrate } from '../ui/haptics';
import { FaceThumb } from './FaceThumb';
import { peopleSettled, usePeopleFaces, type PersonFace } from './faces';
import { centre, dot } from '../core/faceSpace';
import { visiblePhotos } from './useLxPhotos';
import { autoNameFaces, findMoreOf, markNotPerson, moreKey, nextMore, type MoreFace } from './faceIdentity';
import { Icon } from './icons';
import { useLayerA11y } from '../ui/useLayerA11y';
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
function NamePick({ people, busy, onName, onWrite }: { people: readonly PersonFace[]; busy: boolean; onName: (n: string) => void; onWrite?: () => void }) {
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
      <button className="lx-btn primary v40-main" disabled={busy} onClick={() => { onWrite?.(); setWriting(true); }}>{tr('v40.who.write')}</button>
    </>
  );
}

/** Câte poze are omul, numărate ca pe pagina lui: fără cele puse deoparte sau ascunse. */
export const countOf = (name: string): number => visiblePhotos().filter(p => !p.aside && p.personNames.includes(name)).length;

type Named = { photoId: string; faceIndex: number; embedding: number[] };
const known = (name: string) => useStore.getState().persons.some(p => p.name.trim().toLowerCase() === name.trim().toLowerCase());

/** Spune câte poze are acum omul, o singură dată, la sfârșitul întrebărilor despre el. */
function announce(name: string, tr: ReturnType<typeof useTr>): void {
  const count = Math.max(countOf(name), 1);
  useStore.getState().setNotice(tr(plural(count, 'v40.who.done.one', 'v40.who.done'), { name, count }));
}

/**
 * Ce urmează după un nume: numele se scrie, ce e sigur se leagă singur, iar pentru rest vine imediat
 * „Mai e Mia aici?”, chiar și după o singură față. Cât se lucrează, cartea veche stă pe loc: altfel
 * apărea o clipă „E Mia?” despre grupul abia numit (raportat cu filmare).
 */
export function useNaming(onDone?: () => void) {
  const tr = useTr();
  const [more, setMore] = useState<{ name: string; faces: MoreFace[] } | null>(null);
  const [working, setWorking] = useState(false);
  const give = async (name: string, members: readonly Named[]) => {
    setWorking(true);
    try {
      if (members.length) {
        await useStore.getState().enrollFaceCluster(name, members.map(m => ({ photoId: m.photoId, faceIndex: m.faceIndex, embedding: m.embedding })));
        if (known(name)) await autoNameFaces().catch(() => 0);
      }
      // Fără om nou (plafonul variantei gratuite), mesajul motorului rămâne cel afișat.
      const faces = known(name) && members.length ? await findMoreOf(name, answered()).catch(() => []) : [];
      useLx.getState().bumpFaces();
      if (faces.length) { setMore({ name, faces }); return; }
      if (known(name) && (members.length || more)) announce(name, tr);
      await peopleSettled();
      setMore(null);
      onDone?.();
    } finally { setWorking(false); }
  };
  const later = () => { if (more) { snoozeMore(more.name); announce(more.name, tr); } setMore(null); onDone?.(); };
  return { more, working, give, later };
}

const faceKey = (x: MoreFace) => `${x.face.photoId}:${x.face.faceIndex}`;

/**
 * „Mai e Mia aici?”: toate fețele care îi seamănă, dintr-o privire. Cele aproape sigure vin bifate; omul
 * scoate sau adaugă și apasă o dată. O singură față: aceeași întrebare, mare, cu Da și Nu.
 */
export function MoreCard({ name, faces, like, busy, onGive, onLater }: { name: string; faces: readonly MoreFace[]; like?: PersonFace; busy: boolean; onGive: (members: Named[]) => void; onLater: () => void }) {
  const tr = useTr();
  const [ticked, setTicked] = useState(() => new Set(faces.filter(f => f.sure).map(faceKey)));
  const flip = (k: string) => setTicked(old => { const next = new Set(old); if (!next.delete(k)) next.add(k); return next; });
  const answer = (yes: ReadonlySet<string>) => {
    vibrate(8);
    const out = faces.filter(f => !yes.has(faceKey(f)));
    remember(...out.map(f => moreKey(f.face, name)));
    void (async () => {
      // Scoasă cu mâna dintre cele bifate (sau „Nu” la singura față): asta e un „nu e Mia” limpede.
      for (const f of out) if (f.sure || faces.length === 1) await markNotPerson(f.face.photoId, f.face.faceIndex, name).catch(() => {});
      onGive(faces.filter(f => yes.has(faceKey(f))).map(f => f.face));
    })();
  };
  if (faces.length === 1) return (
    <FaceCard face={faces[0].face} like={like} title={tr('v40.who.is', { name })}>
      <div className="v40-yesno">
        <button className="lx-btn ghost" disabled={busy} onClick={() => answer(new Set())}>{tr('lx.isit.no')}</button>
        <button className="lx-btn primary" disabled={busy} onClick={() => answer(new Set(faces.map(faceKey)))}>{tr('lx.isit.yes')}</button>
      </div>
      <button className="v40-act" disabled={busy} onClick={onLater}>{tr('lx.feed.later')}</button>
    </FaceCard>
  );
  const all = ticked.size === faces.length;
  return (
    <section className="v40-who v40-more" role="region" aria-label={tr('v40.more.title', { name })}>
      <h2>{tr('v40.more.title', { name })}</h2>
      <p>{tr(ticked.size ? 'v40.more.sub' : 'v40.more.subNone')}</p>
      <div className="v40-people small">
        {faces.map((f, i) => (
          <button key={faceKey(f)} className={ticked.has(faceKey(f)) ? 'on' : ''} disabled={busy} aria-pressed={ticked.has(faceKey(f))} aria-label={tr('v40.who.photo', { n: i + 1 })} onClick={() => flip(faceKey(f))}>
            <FaceThumb photoId={f.face.photoId} box={f.face.box} size={72} className="v40-face" />
            {ticked.has(faceKey(f)) && <span className="v40-tick" aria-hidden="true"><Icon name="check" size={16} /></span>}
          </button>
        ))}
      </div>
      <div className="v40-more-go">
        <button className="lx-btn primary" disabled={busy} onClick={() => answer(ticked)}>{tr(all ? 'v40.more.all' : ticked.size ? 'v40.more.some' : 'v40.more.none')}</button>
        <div>
          {!all && <button className="v40-act" disabled={busy} onClick={() => setTicked(new Set(faces.map(faceKey)))}>{tr('v40.more.tick')}</button>}
          <button className="v40-act" disabled={busy} onClick={onLater}>{tr('lx.feed.later')}</button>
        </div>
      </div>
    </section>
  );
}
const moreId = (m: { name: string; faces: readonly MoreFace[] }) => `${m.name}:${m.faces.map(faceKey).join()}`;

/** Aceeași întrebare, peste „Alte fețe”, când numele a fost dat de acolo. */
export function MoreSheet({ naming, people }: { naming: ReturnType<typeof useNaming>; people: readonly PersonFace[] }) {
  const tr = useTr();
  const ref = useLayerA11y<HTMLDivElement>();
  const m = naming.more;
  if (!m) return null;
  const close = () => { if (!naming.working) naming.later(); };
  return createPortal(
    <div ref={ref} className="lx lx-sheet-wrap rc" role="dialog" aria-modal="true" aria-label={tr('v40.more.title', { name: m.name })} onClick={close}>
      <div className="lx-sheet v40-sheet" onClick={e => e.stopPropagation()}>
        <MoreCard key={moreId(m)} name={m.name} faces={m.faces} like={people.find(p => p.name === m.name)} busy={naming.working} onGive={l => void naming.give(m.name, l)} onLater={close} />
      </div>
    </div>,
    document.body
  );
}

/** „Cine e?” pentru un grup; `left`: câți mai sunt după el. */
function ClusterCard({ cluster, people, left, busy, onName, onWrite, onLater }: { cluster: FaceCluster; people: readonly PersonFace[]; left?: number; busy: boolean; onName: (n: string) => void; onWrite: () => void; onLater: () => void }) {
  const tr = useTr();
  const persons = useStore(s => s.persons);
  const [denied, setDenied] = useState(false);
  const guess = useMemo(() => { const n = guessName(cluster, persons); return n && !answered().has(`${cluster.members[0].photoId}:${n}`) ? n : null; }, [cluster, persons]);
  // Cât se scrie numele, întrebarea rămâne cea la care omul tocmai a răspuns.
  const [frozen, setFrozen] = useState<string | null>(null);
  const pics = useMemo(() => [...new Set(cluster.members.map(m => m.photoId))], [cluster]);
  const face = cluster.members[0]; // cea mai limpede (lumin/faces.ts)
  const asks = busy ? frozen : guess && !denied ? guess : null;
  const name = (n: string) => { vibrate(8); setFrozen(asks); onName(n); };
  // „Nu” rămâne spus: pe fiecare față din grup, ca recunoașterea să nu mai propună numele ăsta.
  const deny = (n: string) => {
    setDenied(true);
    remember(`${cluster.members[0].photoId}:${n}`);
    void (async () => { for (const m of cluster.members) await markNotPerson(m.photoId, m.faceIndex, n).catch(() => {}); })();
  };
  return (
    <FaceCard face={face} pics={pics} like={asks ? people.find(p => p.name === asks) : undefined} title={asks ? tr('v40.who.is', { name: asks }) : tr('lx.brain.whoIs')}
      sub={asks ? undefined : tr('v40.who.in', { count: pics.length })}>
      {asks ? (
        <div className="v40-yesno">
          <button className="lx-btn ghost" disabled={busy} onClick={() => deny(asks)}>{tr('lx.isit.no')}</button>
          <button className="lx-btn primary" disabled={busy} onClick={() => name(asks)}>{tr('lx.isit.yes')}</button>
        </div>
      ) : <NamePick people={people} busy={busy} onName={name} onWrite={onWrite} />}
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

/** Întrebările, una după alta: grupurile fără nume, „Mai e … aici?” după fiecare nume, apoi restul. */
function Questions({ unknown, people, least, chain }: { unknown: readonly FaceCluster[]; people: readonly PersonFace[]; least: number; chain?: boolean }) {
  const [, bump] = useState(0);
  const [held, setHeld] = useState<FaceCluster | null>(null);
  const naming = useNaming(() => setHeld(null));
  const { more, working } = naming;
  if (more) return <MoreCard key={moreId(more)} name={more.name} faces={more.faces} like={people.find(p => p.name === more.name)} busy={working} onGive={l => void naming.give(more.name, l)} onLater={naming.later} />;
  const list = openClusters(unknown, least);
  const cluster = held ?? list[0];
  if (!cluster) return chain ? <IsItThem people={people} /> : null;
  return <ClusterCard key={cluster.members[0].photoId} cluster={cluster} people={people} left={chain ? list.length - 1 : 0} busy={working}
    /* Cât scrie omul numele, fețele învățate între timp nu-i schimbă întrebarea și nu-i șterg ce a scris. */
    onWrite={() => setHeld(cluster)} onName={n => { setHeld(cluster); void naming.give(n, cluster.members); }} onLater={() => { setHeld(null); snooze(cluster); bump(x => x + 1); }} />;
}

export function WhoIsThis() {
  const persons = useStore(s => s.persons);
  const faceVersion = useLx(s => s.faceVersion);
  const reader = useLx(s => s.reader);
  const { unknown, people } = usePeopleFaces(persons, faceVersion);
  if (reader) return null; // fețele se grupează după ce se termină citirea galeriei
  return <Questions unknown={unknown} people={people} least={MIN_PHOTOS} />;
}

/** La Oameni: întrebările una după alta. Întâi grupurile mari fără nume, apoi fețele nesigure. */
export function PeopleQuestions({ unknown, people }: { unknown: readonly FaceCluster[]; people: readonly PersonFace[] }) {
  const reader = useLx(s => s.reader);
  return reader ? null : <Questions unknown={unknown} people={people} least={2} chain />;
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
function remember(...keys: string[]): void {
  const all = [...new Set([...answered(), ...keys])].slice(-3000);
  try { localStorage.setItem(ASKED_KEY, JSON.stringify(all)); } catch { /* fără stocare */ }
}

const LATER = 'more:';
/** „Nu acum”: omul ăsta nu mai e întrebat o săptămână. */
function snoozeMore(name: string): void {
  try { localStorage.setItem(SNOOZE_KEY, JSON.stringify({ ...snoozed(), [LATER + name]: Date.now() + 7 * 86_400_000 })); } catch { /* fără stocare */ }
}
/** Cei numiți care mai au fețe de întrebat, câte unul odată, cu toate fețele lui deodată. */
export function IsItThem({ people }: { people?: readonly PersonFace[] } = {}) {
  const faceVersion = useLx(s => s.faceVersion);
  const reader = useLx(s => s.reader);
  const near = usePeopleFaces(useStore(x => x.persons), faceVersion);
  const [cur, setCur] = useState<{ name: string; faces: MoreFace[] } | null>(null);
  const [turn, setTurn] = useState(0);
  const naming = useNaming(() => { setCur(null); setTurn(x => x + 1); });
  const working = useRef(false);
  useEffect(() => { working.current = naming.working; }, [naming.working]);
  useEffect(() => {
    if (reader || working.current) return;
    let alive = true;
    const until = snoozed();
    void nextMore(answered(), n => until[LATER + n] > Date.now()).then(r => { if (alive) setCur(r); }).catch(() => {});
    return () => { alive = false; };
  }, [faceVersion, reader, turn]);
  const now = naming.more ?? cur;
  // Pe Azi, o singură întrebare odată: „Cine e?” trece înainte.
  if (!now || reader || (!people && openClusters(near.unknown, MIN_PHOTOS).length > 0)) return null;
  const later = () => {
    if (naming.more) { naming.later(); return; }
    snoozeMore(now.name);
    setTurn(x => x + 1);
  };
  return <MoreCard key={moreId(now)} name={now.name} faces={now.faces} like={(people ?? near.people).find(p => p.name === now.name)} busy={naming.working} onGive={l => void naming.give(now.name, l)} onLater={later} />;
}
