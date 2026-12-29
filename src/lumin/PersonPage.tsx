import './v40-cauta.css';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { db } from '../core/db';
import { intlTag, plural } from '../i18n';
import { useStore, type PhotoView } from '../state/store';
import { useLayerA11y } from '../ui/useLayerA11y';
import { beautyScore, byShow } from './beauty';
import { joinBest } from './bestOf';
import { ageAt, formatBirthday, parseBirthday, readBirthdays, writeBirthday, type Birthday } from './birthdays';
import { makeJournal, shareYearBook } from './yearBook';
import { makeLayoutCollage, shareCollage } from './collage';
import { useTr } from './context';
import { groupDays, photoTime } from './days';
import { FaceCheckButton } from './FaceCheck';
import { autoNameFaces, canEmbedFaces, embedMissingFaces, suggestFaces } from './faceIdentity';
import type { PersonFace } from './faces';
import { FaceThumb } from './FaceThumb';
import { capitalizeFirst, monthLabel } from './format';
import { growthTimeline } from './growth';
import { GrowthButton } from './GrowthButton';
import { GrowthStrip } from './GrowthStrip';
import { hiddenPeople, setPersonHidden } from './hiddenPeople';
import { Icon } from './icons';
import { personLinks } from './insights';
import { KidRow } from './KidRow';
import { kidRecordId } from './kidStory';
import { LookalikeSheet } from './Lookalike';
import { useLx } from './lxStore';
import { FirstsSheet } from './Moments';
import { PersonBest, useBest } from './PersonBest';
import { PERSON_GROUPS, readPersonGroups, setPersonGroup, type PersonGroup } from './personGroups';
import { canMakePhoneAlbums, copyToPhoneAlbum } from './phoneAlbums';
import { appCaption } from './shareCards';
import { StoryButton } from './Story';
import { Thumb } from './Thumb';
import { usePaged } from './usePaged';
import { countOf } from './WhoIsThis';

/**
 * lumin/PersonPage.tsx
 * Pagina unui om, ca o mică poveste: coperta cu numele, prima poză și cea de acum, zilele de ținut
 * minte, oamenii de lângă el, apoi toate pozele. Ce se FACE cu ele (colaj, jurnal, film) și ce se
 * corectează stă la „⋯”, nu înșirat pe pagină.
 */
function PersonTimeButtons({ name, list }: { name: string; list: PhotoView[] }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const [busy, setBusy] = useState(false);
  const usable = list.filter(p => p.capturedAt !== undefined && !p.aside);
  if (usable.length < 4) return null;
  const byMonth = new Map<number, PhotoView>();
  for (const p of usable) {
    const d = new Date(p.capturedAt!);
    const key = d.getFullYear() * 12 + d.getMonth();
    const cur = byMonth.get(key);
    const score = (x: PhotoView) => (x.status === 'selected' ? 100 : 0) + x.aiScore;
    if (!cur || score(p) > score(cur)) byMonth.set(key, p);
  }
  const months = [...byMonth.entries()].sort((a, b) => a[0] - b[0]).map(([, p]) => p);
  const film = months.length > 40 ? months.filter((_, i) => i % Math.ceil(months.length / 40) === 0) : months;
  const sorted = [...usable].sort((a, b) => a.capturedAt! - b.capturedAt!);
  const now = sorted[sorted.length - 1];
  const yearAgo = sorted.filter(p => p.capturedAt! <= now.capturedAt! - 300 * 86_400_000 && p.capturedAt! >= now.capturedAt! - 460 * 86_400_000);
  const then = (yearAgo.length ? yearAgo : sorted.slice(0, Math.max(1, Math.floor(sorted.length / 10)))).sort(byShow)[0];
  const span = now.capturedAt! - then.capturedAt!;
  const pair = async () => {
    setBusy(true);
    try {
      const thenLabel = yearAgo.length ? tr('lx.pair.yearAgo') : String(new Date(then.capturedAt!).getFullYear());
      const blob = await makeLayoutCollage([then.id, now.id], 'pair', name, tr('lx.pair.sub'), [thenLabel, tr('lx.pair.now')]);
      if (blob) await shareCollage(blob, `cherrypic-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-atunci-azi.jpg`, appCaption(name, tr('lx.share.cta')));
    } finally { setBusy(false); }
  };
  const journal = async () => {
    setBusy(true);
    try {
      const bday = readBirthdays()[name];
      const blob = await makeJournal(name, usable, {
        title: tr('lx.journal.title', { name }),
        month: start => capitalizeFirst(monthLabel(start, locale)),
        age: start => {
          const a = bday ? ageAt(bday, start + 15 * 86_400_000) : null;
          return a ? tr(a.years > 0 ? (a.months > 0 ? 'lx.person.ageYm' : 'lx.person.ageY') : 'lx.person.ageM', { years: a.years, months: a.months, name }) : null;
        }
      });
      if (blob) await shareYearBook(blob, `cherrypic-jurnal-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`);
      else useStore.getState().setNotice(tr('lx.recap.failed'));
    } finally { setBusy(false); }
  };
  return (
    <div className="lx-chips">
      {usable.length >= 2 && <GrowthButton name={name} list={usable} />}
      <LookButton name={name} />
      <FirstsButton name={name} />
      {months.length >= 2 && <button className="lx-btn ghost small" disabled={busy} onClick={() => void journal()}>{tr('v40.om.journal')}</button>}
      {film.length >= 4 && <StoryButton className="lx-btn ghost small" ids={film.map(p => p.id)} title={tr('lx.person.film', { name })} subtitle={`${new Date(film[0].capturedAt!).toLocaleDateString(intlTag(locale), { month: 'long', year: 'numeric' })} – ${tr('lx.pair.now').toLowerCase()}`} />}
      {span > 180 * 86_400_000 && <button className="lx-btn ghost small" disabled={busy} onClick={() => void pair()}>{tr('lx.pair.button')}</button>}
    </div>
  );
}

/** Grupul omului: Familie, Prieteni, Colegi (o atingere din nou îl scoate). */
function GroupRow({ name }: { name: string }) {
  const tr = useTr();
  const [g, setG] = useState<PersonGroup | null>(() => readPersonGroups()[name] ?? null);
  return (
    <div className="lx-chips">
      {PERSON_GROUPS.map(x => (
        <button key={x} className={g === x ? 'lx-chip-btn on' : 'lx-chip-btn'} onClick={() => { const next = g === x ? null : x; setPersonGroup(name, next); setG(next); }}>
          {tr(`lx.group.${x}`)}
        </button>
      ))}
    </div>
  );
}

function BirthdayRow({ name }: { name: string }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const askPrompt = useStore(s => s.askPrompt);
  const setNotice = useStore(s => s.setNotice);
  const [b, setB] = useState<Birthday | undefined>(() => readBirthdays()[name]);
  const edit = async () => {
    const raw = await askPrompt(tr('lx.birthday.ask', { name }), b ? `${b.day}.${b.month}${b.year ? `.${b.year}` : ''}` : '', { confirmLabel: tr('lx.save') });
    if (raw === null) return;
    if (!raw.trim()) { writeBirthday(name, null); setB(undefined); return; }
    const parsed = parseBirthday(raw);
    if (!parsed) { setNotice(tr('lx.birthday.invalid')); return; }
    writeBirthday(name, parsed);
    setB(parsed);
  };
  return (
    <button className="lx-row button" onClick={() => void edit()}>
      <span><b>{b ? tr('lx.birthday.is', { name, date: formatBirthday(b, locale) }) : tr('v40.om.bday')}</b>
        <small>{tr('lx.birthday.sub')}</small></span>
      <span className="lx-chev" aria-hidden="true">›</span>
    </button>
  );
}

function FindPersonButton({ name, count }: { name: string; count: number }) {
  const tr = useTr();
  const [busy, setBusy] = useState<string | null>(null);
  if (!canEmbedFaces()) return null;
  const run = async () => {
    setBusy('…');
    try {
      await embedMissingFaces((d, t) => setBusy(`${d}/${t}`));
      await autoNameFaces().catch(() => 0);
      useLx.getState().bumpFaces();
      const ask = (await suggestFaces(new Set(), 50).catch(() => [])).filter(f => f.name === name).length;
      const now = countOf(name);
      const more = Math.max(0, now - count);
      useStore.getState().setNotice(tr(ask ? 'lx.people.found' : more ? plural(more, 'v40.om.found.one', 'v40.om.found') : 'v40.om.foundNone', { name, more, ask }));
    } finally { setBusy(null); }
  };
  return (
    <button className="lx-btn ghost wide" disabled={busy !== null} onClick={() => void run()}>
      {busy ? `${tr('lx.people.searching', { name })} ${busy}` : tr('lx.people.findAll', { name })}
    </button>
  );
}

/** „Cu cine seamănă {name}?” pe pagina omului. */
function LookButton({ name }: { name: string }) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="lx-btn ghost small" onClick={() => setOpen(true)}><Icon name="faces" size={16} /> {tr('v40.om.look')}</button>
      {open && <LookalikeSheet name={name} onClose={() => setOpen(false)} />}
    </>
  );
}

/** „Premierele lui {name}” pe pagina omului. */
function FirstsButton({ name }: { name: string }) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="lx-btn ghost small" onClick={() => setOpen(true)}><Icon name="flag" size={16} /> {tr('lx.firsts.of', { name })}</button>
      {open && <FirstsSheet name={name} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * „Trimite un colaj cu Mia”: cele mai reușite poze ale omului, într-o singură imagine de
 * trimis familiei. Fără Pro, mesajul duce și spre aplicație — așa află și alții de ea.
 */
function SharePersonButton({ name, list }: { name: string; list: PhotoView[] }) {
  const tr = useTr();
  const [busy, setBusy] = useState(false);
  const best = useMemo(() => [...list].sort((a, b) => beautyScore(b) - beautyScore(a)).slice(0, 6), [list]);
  if (best.length < 3) return null;
  return (
    <button className="lx-btn ghost wide" disabled={busy} onClick={() => {
      setBusy(true);
      void (async () => {
        const { makeCollage, shareCollage } = await import('./collage');
        const { shareCaption } = await import('./shareCards');
        const { isPremium } = await import('../core/entitlement');
        const title = tr('lx.people.collageTitle', { name });
        const blob = await makeCollage(best.map(p => p.id), title, tr('lx.story.count', { count: best.length }));
        if (blob) await shareCollage(blob, `cherrypic-${name}.jpg`, isPremium() ? title : shareCaption(title, tr('lx.share.cta')));
        else useStore.getState().setNotice(tr('lx.recap.failed'));
      })().catch(() => undefined).finally(() => setBusy(false));
    }}>{busy ? '…' : tr('lx.people.collage', { name })}</button>
  );
}

/** „Nu-l arăta în amintiri”: pozele rămân, doar nu mai apar în povești și în filmele făcute singure. */
function HidePersonToggle({ name }: { name: string }) {
  const tr = useTr();
  const [hidden, setHidden] = useState(() => hiddenPeople().has(name));
  return (
    <button className="lx-row button" role="switch" aria-checked={!hidden} onClick={() => { setPersonHidden(name, !hidden); setHidden(!hidden); useStore.getState().setNotice(tr(hidden ? 'lx.hidePerson.shown' : 'lx.hidePerson.hidden', { name })); }}>
      <span><b>{tr('v40.om.memories')}</b><small>{tr(hidden ? 'v40.om.memoriesOff' : 'v40.om.memoriesOn')}</small></span>
      <span className={hidden ? 'lx-pill' : 'lx-pill ok'}>{tr(hidden ? 'lx.switch.off' : 'lx.switch.on')}</span>
    </button>
  );
}

/** Fața unui om sau un nume nou: aceeași foaie pentru „E altcineva” și „E același om cu…”. */
export function PickPerson({ title, sub, people, allowNew, onPick, onClose }: { title: string; sub?: string; people: readonly PersonFace[]; allowNew?: boolean; onPick: (name: string) => void; onClose: () => void }) {
  const tr = useTr();
  const ref = useLayerA11y<HTMLDivElement>();
  const [text, setText] = useState('');
  return createPortal(
    <div ref={ref} className="lx lx-sheet-wrap rc" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="lx-sheet v40-sheet" onClick={e => e.stopPropagation()}>
        <header><h2>{title}</h2><button className="v40-round" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button></header>
        {sub && <p>{sub}</p>}
        {people.length > 0 && (
          <div className="v40-people small">
            {people.map(p => <button key={p.name} onClick={() => onPick(p.name)}><FaceThumb photoId={p.photoId} box={p.box} size={72} className="v40-face" /><b>{p.name}</b></button>)}
          </div>
        )}
        {allowNew && (
          <form className="v40-who-form" onSubmit={e => { e.preventDefault(); const v = text.trim(); if (v) onPick(v); }}>
            <input value={text} onChange={e => setText(e.target.value)} placeholder={tr('v40.who.name')} aria-label={tr('v40.who.name')} autoCapitalize="words" enterKeyHint="done" />
            <button type="submit" className="lx-btn primary" disabled={!text.trim()}>{tr('v40.who.save')}</button>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}

/** Doi care sunt același om devin unul: pozele la un loc; ziua de naștere și povestea copilului nu se pierd. */
export async function joinPeople(name: string, other: string): Promise<void> {
  const st = useStore.getState();
  const a = st.persons.find(p => p.name === name), b = st.persons.find(p => p.name === other);
  if (!a || !b) return;
  await st.mergePersons([a.id, b.id], name);
  const bdays = readBirthdays();
  if (!bdays[name] && bdays[other]) writeBirthday(name, bdays[other]);
  writeBirthday(other, null);
  joinBest(name, other);
  const kept = useStore.getState().persons.find(p => p.name === name)?.id;
  const gone = kept === a.id ? b.id : a.id;
  if (kept) {
    const kid = await db.albums.get(kidRecordId(gone));
    if (kid) { if (!(await db.albums.get(kidRecordId(kept)))) await db.albums.put({ ...kid, id: kidRecordId(kept) }); await db.albums.delete(kidRecordId(gone)); }
  }
  useLx.getState().bumpFaces();
}

const kept = (p: PhotoView) => p.status === 'selected' && !p.aside;
const clear = (p: PhotoView) => p.sharpness >= 45 && p.allEyesOpen !== false && p.status !== 'rejected';

export function PersonPage({ name, list: all, people, onBack, onRenamed }: { name: string; list: PhotoView[]; people: readonly PersonFace[]; onBack: () => void; onRenamed: (n: string | null) => void }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const list = useMemo(() => [...all].sort((a, b) => photoTime(b) - photoTime(a)), [all]);
  // Pagina se deschide de la copertă; la întoarcere, lista de oameni e unde ai lăsat-o.
  const from = useRef<{ el: Element; at: number } | null>(null);
  const back = useRef(0);
  useLayoutEffect(() => {
    cancelAnimationFrame(back.current);
    const el = [document.scrollingElement, document.body].find(x => (x?.scrollTop ?? 0) > 0);
    if (el) { from.current = { el, at: el.scrollTop }; el.scrollTop = 0; }
    return () => { back.current = requestAnimationFrame(() => { if (from.current) from.current.el.scrollTop = from.current.at; }); };
  }, []);
  const [more, setMore] = useState(false);
  const [editing, setEditing] = useState(false);
  const [byMonth, setByMonth] = useState(false);
  const [bdayAt, setBdayAt] = useState(0);
  const bday = useMemo(() => readBirthdays()[name], [name, bdayAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = (l: readonly PhotoView[], i = 0) => useLx.getState().openViewer(l.map(p => p.id), i);
  const date = (at: number) => new Date(at).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long', year: 'numeric' });
  const age = (at: number) => { const a = bday ? ageAt(bday, at) : null; return a ? tr(a.years > 0 ? (a.months > 0 ? 'v40.om.ageYm' : 'v40.om.ageY') : 'v40.om.ageM', { years: a.years, months: a.months }) : ''; };

  const me = people.find(p => p.name === name);
  const best = useBest(name, list);
  const story = useMemo(() => {
    const good = list.filter(clear);
    // Coperta: portretul lui cel mai limpede, de preferat singur în poză. Înainte era fața cea mai mare
    // din poză, oricui i-ar fi fost (raportat: pe pagina „Ada”, alt copil).
    const rank = new Map((me?.best ?? []).map((id, i) => [id, i]));
    const at = (p: PhotoView) => (rank.get(p.id) ?? 99) + (p.faceCount === 1 ? 0 : 3) + (kept(p) ? 0 : 1) + (clear(p) ? 0 : 20);
    const cover = [...(good.length ? good : list)].sort((a, b) => at(a) - at(b) || beautyScore(b) - beautyScore(a))[0];
    const dated = good.filter(p => p.capturedAt !== undefined).sort((a, b) => a.capturedAt! - b.capturedAt!);
    const first = dated[0], last = dated[dated.length - 1];
    // Sub trei luni între ele, „atunci” și „acum” arată la fel.
    const pair = first && last && last.capturedAt! - first.capturedAt! > 90 * 86_400_000 ? [first, last] : null;
    const days = groupDays(good).filter(d => d.photos.length >= 2 && (d.photos[0].capturedAt !== undefined))
      .sort((a, b) => b.photos.length - a.photos.length || b.start - a.start).slice(0, 6).sort((a, b) => b.start - a.start)
      .map(d => ({ start: photoTime(d.photos[0]), photos: d.photos, cover: [...d.photos].sort((a, b) => beautyScore(b) - beautyScore(a))[0] }));
    return { cover, first, last, pair, days };
  }, [list, me]);
  // Filmul: marginile și cele mai bune ale lui; restul umple locurile rămase, fără ce a scos omul. În ordinea timpului.
  const reel = useMemo(() => {
    const fill = [...story.days.map(d => d.cover), ...list.filter(p => kept(p) && clear(p)).sort((a, b) => beautyScore(b) - beautyScore(a)).slice(0, 12)].filter(p => !best.mine.out.includes(p.id));
    return [...new Set([...(story.pair ?? []), ...best.picks, ...fill])].slice(0, 15).sort((a, b) => photoTime(a) - photoTime(b));
  }, [story, list, best.picks, best.mine]);
  // Banda „Cum a crescut” (câte o poză pe an) spune deja „atunci” și „acum”.
  const grown = useMemo(() => growthTimeline(list, bday).length > 0, [list, bday]);
  const near = useMemo(() => {
    return !me ? [] : personLinks([...people]).filter(l => l.a === name || l.b === name).slice(0, 6)
      .map(l => ({ who: people.find(p => p.name === (l.a === name ? l.b : l.a))!, ids: l.ids })).filter(x => x.who);
  }, [people, name, me]);
  const since = story.first ? new Date(story.first.capturedAt!).toLocaleDateString(intlTag(locale), { month: 'long', year: 'numeric' }) : '';

  if (editing) return <FixPhotos name={name} list={list} people={people} onDone={emptied => { setEditing(false); if (emptied) onRenamed(null); }} />;
  const count = tr(plural(list.length, 'v40.cauta.photos.one', 'v40.cauta.photos'), { count: list.length });
  return (
    <div className="lx-screen v40-person">
      <header className="v38-day-cover">
        {story.cover && <Thumb id={story.cover.id} lqip={story.cover.lqip} edits={story.cover.edits} full />}
        <button className="v38-round" onClick={onBack} aria-label={tr('lx.back')}>‹</button>
        <button className="v38-round v40-person-more" onClick={() => setMore(true)} aria-label={tr('v40.om.more', { name })}><Icon name="more" size={24} /></button>
        <div><h1>{name}</h1><p>{[count, since && story.pair ? tr('v40.om.since', { month: since }) : '', age(Date.now())].filter(Boolean).map(x => x.replace(/ /g, '\u00a0')).join(' · ')}</p></div>
      </header>

      {list.length < MIN_STORY ? (
        <section className="v402-few">
          <h2>{list.length === 1 ? tr('v402.om.one') : tr('v402.om.few', { count: list.length })}</h2>
          <p>{tr('v402.om.next')}</p>
          {list.length === 1 && <button className="lx-btn ghost" onClick={() => view(list)}>{tr('v402.om.open')}</button>}
        </section>
      ) : reel.length > 0 && <StoryButton className="lx-btn primary v40-main" ids={reel.map(p => p.id)} title={name} subtitle={count} label={tr('v40.om.film')} />}
      <PersonBest name={name} list={list} best={best} />

      {story.pair && !grown && (
        <section className="v40-then">
          {story.pair.map((p, i) => (
            <button key={p.id} onClick={() => view(story.pair!, i)}>
              <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
              <b>{tr(i ? 'v40.om.last' : 'v40.om.first')}</b>
              <small>{[date(p.capturedAt!), age(p.capturedAt!)].filter(Boolean).join(' · ')}</small>
            </button>
          ))}
        </section>
      )}
      <GrowthStrip name={name} list={list} />
      <KidRow name={name} list={list} child={me?.child} />

      {story.days.length > 1 && (
        <section className="v40-chapter">
          <h2>{tr('v40.om.days')}</h2>
          <div className="v40-days">
            {story.days.map(d => (
              <button key={d.start} onClick={() => view(d.photos, d.photos.indexOf(d.cover))}>
                <Thumb id={d.cover.id} lqip={d.cover.lqip} edits={d.cover.edits} />
                <span><b>{new Date(d.start).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' })}</b><small>{new Date(d.start).getFullYear()} · {tr('v40.cauta.photos', { count: d.photos.length })}</small></span>
              </button>
            ))}
          </div>
        </section>
      )}
      {near.length > 0 && (
        <section className="v40-chapter">
          <h2>{tr('v40.om.near')}</h2>
          <div className="v40-near">
            {near.map(x => (
              <button key={x.who.name} onClick={() => useLx.getState().openViewer(x.ids, 0)}>
                <FaceThumb photoId={x.who.photoId} box={x.who.box} size={76} className="v40-face" /><b>{x.who.name}</b><small>{tr(plural(x.ids.length, 'v40.cauta.photos.one', 'v40.cauta.photos'), { count: x.ids.length })}</small>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* O singură poză e deja sus, mare: încă o dată, mică, pe un ecran gol, nu spunea nimic. */}
      {list.length > 1 && <section className="v40-chapter">
        <h2>{tr('v40.om.all')}</h2>
        {list.length >= 8 && (
          <div className="lx-seg small" role="tablist">
            <button role="tab" aria-selected={!byMonth} className={!byMonth ? 'on' : ''} onClick={() => setByMonth(false)}>{tr('lx.person.all')}</button>
            <button role="tab" aria-selected={byMonth} className={byMonth ? 'on' : ''} onClick={() => setByMonth(true)}>{tr('lx.person.byMonth')}</button>
          </div>
        )}
        {byMonth ? <PersonMonths name={name} list={list} bday={bday} /> : <PersonGrid list={list} />}
      </section>}

      {more && <PersonMore name={name} list={list} best={best.picks.length < MIN_STORY ? list.filter(kept) : best.picks} people={people} onClose={() => { setMore(false); setBdayAt(n => n + 1); }} onFix={() => { setMore(false); setEditing(true); }} />}
    </div>
  );
}

/** Sub atâtea poze nu e nici film, nici „cele mai bune”: se spune ce urmează, fără un buton mare în gol. */
const MIN_STORY = 3;

const cellLabel = (p: PhotoView, tr: ReturnType<typeof useTr>, locale: string) =>
  `${new Date(photoTime(p)).toLocaleDateString(intlTag(locale as never), { day: 'numeric', month: 'long' })} · ${tr(`lx.wall.state.${p.status === 'selected' ? 'kept' : p.status === 'rejected' ? 'notToday' : 'waiting'}`)}`;

/** Paginată la derulare: un copil cu mii de poze monta toate miniaturile dintr-o dată. */
function PersonGrid({ list, picked, onPick }: { list: PhotoView[]; picked?: ReadonlySet<string>; onPick?: (id: string) => void }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const { shown, sentinelRef } = usePaged(120);
  return (
    <>
      <div className="lx-grid">
        {list.slice(0, shown).map((p, i) => (
          <button key={p.id} className={`lx-grid-cell ${p.status}${onPick ? ' picking' : ''}${picked?.has(p.id) ? ' picked' : ''}`} aria-pressed={onPick ? !!picked?.has(p.id) : undefined}
            onClick={() => (onPick ? onPick(p.id) : useLx.getState().openViewer(list.map(x => x.id), i))} aria-label={cellLabel(p, tr, locale)}>
            <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
            {onPick && <span className="lx-face-check" aria-hidden="true">{picked?.has(p.id) && <Icon name="check" size={16} />}</span>}
          </button>
        ))}
      </div>
      {shown < list.length && <div ref={sentinelRef} aria-hidden="true" style={{ height: 1 }} />}
    </>
  );
}

/** „Pe luni”: cele mai bune 5 poze din fiecare lună, cu vârsta de atunci. */
function PersonMonths({ name, list, bday }: { name: string; list: PhotoView[]; bday?: Birthday }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const groups = useMemo(() => {
    const m = new Map<number, PhotoView[]>();
    for (const p of list) { const d = new Date(photoTime(p)); const k = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); m.set(k, [...(m.get(k) ?? []), p]); }
    return [...m].sort((a, b) => b[0] - a[0]);
  }, [list]);
  return (
    <>
      {groups.map(([start, ps]) => {
        const best = [...ps].sort((a, b) => Number(b.status === 'selected') - Number(a.status === 'selected') || byShow(a, b)).slice(0, 5);
        const age = bday ? ageAt(bday, start + 15 * 86_400_000) : null;
        const ids = ps.map(x => x.id);
        return (
          <section key={start} className="lx-person-month">
            <h3 className="lx-wall-head">
              <span>{monthLabel(start, locale)}</span>
              <small>{tr('lx.person.monthCount', { count: ps.length })}</small>
              {age && <small>{tr(age.years > 0 ? (age.months > 0 ? 'lx.person.ageYm' : 'lx.person.ageY') : 'lx.person.ageM', { years: age.years, months: age.months, name })}</small>}
            </h3>
            <div className="lx-grid">
              {best.map(p => <button key={p.id} className={`lx-grid-cell ${p.status}`} onClick={() => useLx.getState().openViewer(ids, ids.indexOf(p.id))} aria-label={cellLabel(p, tr, locale)}><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /></button>)}
            </div>
            {ps.length > best.length && <button className="lx-link" onClick={() => useLx.getState().openViewer(ids, 0)}>{tr('lx.person.seeMonth', { count: ps.length })}</button>}
          </section>
        );
      })}
    </>
  );
}

/** „Nu e Mia în toate”: atingi pozele greșite, apoi spui atât: nu e ea, sau cine e. */
function FixPhotos({ name, list, people, onDone }: { name: string; list: PhotoView[]; people: readonly PersonFace[]; onDone: (emptied: boolean) => void }) {
  const tr = useTr();
  const correctPersonFaces = useStore(s => s.correctPersonFaces);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const toggle = (id: string) => setPicked(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const apply = async (newName?: string) => {
    setAsking(false);
    setBusy(true);
    try {
      // Și fețele puse de aplicație care seamănă cu cele respinse, nu doar cele atinse
      // (raportat: o altă fetiță blondă rămânea în albumul „Ada” după „Nu e Ada”).
      const more = newName ? [] : await import('./faceIdentity').then(m => m.photosLikeRejected(name, [...picked])).catch(() => [] as string[]);
      await correctPersonFaces(name, [...new Set([...picked, ...more])], newName);
      useLx.getState().bumpFaces();
      onDone(picked.size >= list.length);
    } finally { setBusy(false); }
  };
  // Albumul s-a umplut cu alți oameni: omul alege o poză sigură, restul care nu seamănă pleacă.
  const keepLike = async () => {
    const ref = [...picked][0];
    setBusy(true);
    try {
      const { photosUnlike } = await import('./faceIdentity');
      const wrong = await photosUnlike(name, ref);
      const st = useStore.getState();
      if (wrong === null) { st.setNotice(tr('lx.people.keepLikeNoFace')); return; }
      if (!wrong.length) { st.setNotice(tr('lx.people.keepLikeNone', { name })); return; }
      if (!(await st.askConfirm(tr('lx.people.keepLikeConfirm', { count: wrong.length, name }), { confirmLabel: tr('lx.people.keepLikeGo') }))) return;
      await correctPersonFaces(name, wrong);
      useLx.getState().bumpFaces();
      onDone(false);
    } finally { setBusy(false); }
  };
  return (
    <div className="lx-screen v40-fix">
      <header className="lx-head">
        <button className="lx-icon-btn" onClick={() => onDone(false)} aria-label={tr('lx.back')}>‹</button>
        <h1 className="lx-title small">{tr('v40.fix.title', { name })}</h1>
        <span />
      </header>
      <p className="v40-say">{tr('v40.fix.sub')}</p>
      <PersonGrid list={list} picked={picked} onPick={toggle} />
      {picked.size > 0 && (
        <div className="lx-pickbar" role="region" aria-live="polite">
          <span>{tr(plural(picked.size, 'v40.fix.picked.one', 'v40.fix.picked'), { count: picked.size })}</span>
          <button className="lx-btn ghost small" disabled={busy} onClick={() => setAsking(true)}>{tr('v40.fix.else')}</button>
          <button className="lx-btn primary small" disabled={busy} onClick={() => void apply()}>{tr('lx.people.notHim', { name })}</button>
          {picked.size === 1 && canEmbedFaces() && <button className="lx-link" disabled={busy} onClick={() => void keepLike()}>{tr('v40.fix.keepLike', { name })}</button>}
        </div>
      )}
      {asking && <PickPerson title={tr('v40.fix.who')} people={people.filter(p => p.name !== name)} allowNew onPick={n => void apply(n)} onClose={() => setAsking(false)} />}
    </div>
  );
}

/** „⋯”: ce faci cu pozele lui, ce știm despre el, ce e de îndreptat. */
function PersonMore({ name, list, best, people, onClose, onFix }: { name: string; list: PhotoView[]; best: PhotoView[]; people: readonly PersonFace[]; onClose: () => void; onFix: () => void }) {
  const tr = useTr();
  const ref = useLayerA11y<HTMLDivElement>();
  const [same, setSame] = useState(false);
  const others = people.filter(p => p.name !== name);
  const row = (title: string, sub: string, go: () => void): ReactNode => (
    <button className="lx-row button" onClick={go}><span><b>{title}</b><small>{sub}</small></span><span className="lx-chev" aria-hidden="true">›</span></button>
  );
  const join = async (other: string) => {
    setSame(false);
    const st = useStore.getState();
    if (!(await st.askConfirm(tr('v40.same.confirm', { name, other }), { confirmLabel: tr('v40.same.go') }))) return;
    await joinPeople(name, other);
    st.setNotice(tr('v40.same.done', { name }));
    onClose();
  };
  if (same) return <PickPerson title={tr('v40.same.title', { name })} sub={tr('v40.same.sub')} people={others} onPick={n => void join(n)} onClose={() => setSame(false)} />;
  return createPortal(
    <div ref={ref} className="lx lx-sheet-wrap rc" role="dialog" aria-modal="true" aria-label={name} onClick={onClose}>
      <div className="lx-sheet v40-sheet" onClick={e => e.stopPropagation()}>
        <header><h2>{name}</h2><button className="v40-round" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button></header>
        <h3>{tr('v40.om.make')}</h3>
        <div className="v40-make">
          <SharePersonButton name={name} list={best} />
          <PersonTimeButtons name={name} list={list} />
          {canMakePhoneAlbums() && list.some(kept) && <button className="lx-btn ghost small" onClick={() => void copyToPhoneAlbum(name, list.filter(kept))}>{tr('v40.ask.album')}</button>}
        </div>
        <h3>{tr('v40.om.about')}</h3>
        <div className="v38-rows">
          <BirthdayRow name={name} />
          <KidRow name={name} list={list} child={people.find(p => p.name === name)?.child} menu />
        </div>
        <GroupRow name={name} />
        <h3>{tr('v40.om.wrong')}</h3>
        <FaceCheckButton name={name} />
        <div className="v38-rows">
          {row(tr('v40.om.fix', { name }), tr('v40.om.fixSub'), onFix)}
          {others.length > 0 && row(tr('v40.om.same'), tr('v40.om.sameSub'), () => setSame(true))}
          <HidePersonToggle name={name} />
        </div>
        <FindPersonButton name={name} count={list.length} />
      </div>
    </div>,
    document.body
  );
}
