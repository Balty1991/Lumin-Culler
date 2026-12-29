import './v40-cauta.css';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { clipSearch } from '../core/clip/clipSearch';
import { canVoiceSearch, haptic, voiceSearch } from '../core/device';
import { getLoadedPlaceIndex, loadPlaceIndex } from '../core/placeNames';
import { baseLocale, intlTag, plural, t } from '../i18n';
import { useStore, type PhotoView } from '../state/store';
import { openTasteQuiz } from '../state/tasteQuiz';
import { useLayerA11y } from '../ui/useLayerA11y';
import { answer, type AssistantReply } from './assistantBrain';
import { assistantIdeas, assistantIdeasLater, type Idea } from './assistantIdeas';
import { readBirthdays } from './birthdays';
import { CollageButton } from './CollageSheet';
import { useLxActions, useTr } from './context';
import { photoTime } from './days';
import { FilmCreator } from './FilmCreator';
import { capitalizeFirst } from './format';
import { formatBytes } from '../core/freedSpace';
import { Icon } from './icons';
import { useLx } from './lxStore';
import { canMakePhoneAlbums, copyToPhoneAlbum } from './phoneAlbums';
import { SearchNothing, Understood } from './SearchBits';
import { learnFromShare } from './signals';
import { addVisual, placeOf, wantsVisual, warmSearch } from './smartSearch';
import { StoryButton } from './Story';
import { fold } from './textSearch';
import { Thumb } from './Thumb';
import { useLxPhotos } from './useLxPhotos';

/**
 * lumin/Assistant.tsx
 * „Întreabă-ți galeria”, butonul din mijlocul barei. Se deschide cu întrebări făcute din pozele
 * omului; răspunsul e o poză mare, un rând cu ce se știe sigur (câte, când, cu cine) și pasul
 * următor. Totul pe telefon (assistantBrain.ts, smartSearch.ts).
 */
/** La cel mult atâtea poze, întrebările se fac pe loc. */
const IDEAS_AT_ONCE = 1500;
let lastIdeas: { photos: readonly PhotoView[]; locale: string; made: Idea[] } | null = null;
type Turn = { id: number; q: string; reply: AssistantReply; looking?: boolean };
/** Cât trimite „Trimite” dintr-o dată: mai multe nu încap într-un mesaj de familie. */
const SEND_MAX = 10;

const names = (l: readonly string[], and: string) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} ${and} ${l[l.length - 1]}`);

export function Assistant({ onClose }: { onClose: () => void }) {
  const tr = useTr();
  const layerRef = useLayerA11y<HTMLDivElement>();
  const photos = useLxPhotos();
  const actions = useLxActions();
  const locale = useStore(s => s.locale);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [reel, setReel] = useState<string[] | null>(null);
  const last = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const next = useRef(1);
  const viewing = useLx(s => s.viewer !== null);
  useEffect(() => { if (turns.length) last.current?.scrollIntoView({ block: 'start' }); }, [turns.length]);
  useEffect(() => {
    if (viewing) return; // „Escape” închide întâi poza mare
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, viewing]);
  // Întrebările se fac o dată, la deschidere: nu sar sub deget când mai vine o poză. La o galerie mare vin
  // imediat după ce foaia e pe ecran (null = se fac), iar la redeschidere sunt gata.
  const [ideas, setIdeas] = useState<Idea[] | null>(() => (lastIdeas?.photos === photos && lastIdeas.locale === locale ? lastIdeas.made
    : photos.length <= IDEAS_AT_ONCE ? assistantIdeas(photos, locale, Date.now(), 4, { birthdays: readBirthdays() }) : null));
  // Locurile și textele pozelor, pregătite cât omul se uită la întrebări: răspunsul vine pe loc.
  const [places, setPlaces] = useState(() => !!getLoadedPlaceIndex());
  useEffect(() => {
    let alive = true;
    void loadPlaceIndex().then(i => { if (alive && i) setPlaces(true); return warmSearch(photos, () => alive); }).then(async () => {
      if (!alive || ideas) return;
      const made = await assistantIdeasLater(photos, locale, Date.now(), 4, { birthdays: readBirthdays() }, () => alive);
      if (alive) { lastIdeas = { photos, locale, made }; setIdeas(made); }
    }).catch(() => { if (alive) setIdeas([]); });
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ctx = useMemo(() => ({ locale, birthdays: readBirthdays() }), [locale]);

  // Ce știe să facă, nu doar să caute. În alte limbi decât româna și engleza, întrebarea pleacă în engleză.
  const tasks = useMemo(() => {
    const task = (key: string) => ({ label: t(locale, key), q: t(baseLocale(locale), key) });
    return (photos.length ? ['lx.ask.idea.clean', 'lx.ask.idea.waiting', 'lx.ask.idea.film', 'lx.ask.idea.stats', 'lx.ask.idea.add'] : ['lx.ask.idea.add']).map(task);
  }, [photos.length, locale]);

  const ask = (q: string, shown = q) => {
    const clean = q.trim();
    if (!clean) return;
    const id = next.current++;
    const reply = answer(clean, photos, Date.now(), ctx);
    const found = reply.kind === 'none' || reply.kind === 'results' ? reply.found : undefined;
    // Ce nu e în etichete se caută și după cum arată pozele, cu aceleași „cine” și „când”.
    const looking = !!found && wantsVisual(found);
    setTurns(l => [...l, { id, q: shown.trim(), reply, looking }]);
    setText('');
    if (!looking || !found) return;
    void clipSearch(found.u.subject).catch(() => [] as string[]).then(ids => {
      const more = addVisual(found, ids, photos);
      setTurns(l => l.map(x => (x.id !== id ? x : more === found || !more.exact.length ? { ...x, looking: false }
        : { ...x, looking: false, reply: { kind: 'results', query: clean, best: false, ...(x.reply.kind === 'results' ? x.reply : {}), photos: x.reply.kind === 'results' ? x.reply.photos : more.exact, found: more } })));
    });
  };
  const dictate = async () => {
    haptic('tick');
    const said = await voiceSearch(intlTag(locale), tr('lx.search.voicePrompt'));
    if (said) ask(said);
  };
  const lx = useLx.getState;
  // Poza se deschide peste conversație: când o închizi, ești tot aici.
  const view = (list: readonly PhotoView[], i = 0) => lx().openViewer(list.map(p => p.id), i);
  const sort = (ids: string[], title: string) => { onClose(); lx().openSort(ids, title); };
  const day = (at: number, year = true) => new Date(at).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });
  const month = (at: number) => new Date(at).toLocaleDateString(intlTag(locale), { month: 'long', year: 'numeric' });
  const label = (p: PhotoView) => `${day(photoTime(p), false)} · ${tr(`lx.wall.state.${p.status === 'selected' ? 'kept' : p.status === 'rejected' ? 'notToday' : 'waiting'}`)}`;
  const count = (n: number) => capitalizeFirst(tr(plural(n, 'v40.cauta.photos.one', 'v40.cauta.photos'), { count: n }));

  /** Doar ce se știe din poze: când, cu cine, unde. Nimic despre ce n-are dată, nume sau loc. */
  const facts = (list: readonly PhotoView[], q: string): string => {
    const dated = list.filter(p => p.capturedAt !== undefined).map(photoTime).sort((a, b) => a - b);
    const from = dated[0], to = dated[dated.length - 1];
    const when = !dated.length || dated.length < list.length ? '' : day(from) === day(to) ? tr(list.length === 1 ? 'v40.test.ask.on1' : 'v40.ask.on', { date: day(from) }) : month(from) === month(to) ? tr('v40.ask.in', { month: month(from) }) : tr('v40.ask.span', { from: month(from), to: month(to) });
    const tally = (get: (p: PhotoView) => readonly string[]) => { const m = new Map<string, number>(); for (const p of list) for (const n of new Set(get(p))) m.set(n, (m.get(n) ?? 0) + 1); return [...m].filter(e => e[1] >= Math.max(1, list.length * .15)).sort((a, b) => b[1] - a[1]).map(e => e[0]); };
    const who = tally(p => p.personNames ?? []).filter(n => !q.toLowerCase().includes(n.toLowerCase())).slice(0, 3);
    const where = tally(p => placeOf(p).slice(0, 1)).filter(n => !q.toLowerCase().includes(n.toLowerCase())).slice(0, 2);
    return [when, who.length ? tr(photos.some(p => p.personNames?.some(n => q.toLowerCase().includes(n.toLowerCase()))) ? 'v40.ask.with' : 'v40.ask.who', { list: names(who, tr('v40.ask.and')) }) : '', where.length ? tr('v40.ask.where', { list: names(where, tr('v40.ask.and')) }) : ''].filter(Boolean).join(' ');
  };

  const share = (list: readonly PhotoView[]) => {
    const pick = list.slice(0, SEND_MAX) as PhotoView[];
    void useStore.getState().exportSelection('apps', pick.map(p => p.id)).then(n => { if (n) void learnFromShare(pick); });
  };
  /** Poza mare, câteva lângă ea, și pasul următor. */
  const shown = (list: readonly PhotoView[], title: string, extra?: ReactNode) => (
    <>
      <button className="v40-hero" onClick={() => view(list)} aria-label={label(list[0])}>
        <Thumb id={list[0].id} lqip={list[0].lqip} edits={list[0].edits} />
      </button>
      {list.length > 1 && (
        <div className="v40-strip">
          {list.slice(1, 9).map((p, i) => <button key={p.id} onClick={() => view(list, i + 1)} aria-label={label(p)}><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /></button>)}
          {list.length > 9 && <button className="more" onClick={() => view(list, 9)}>+{list.length - 9}</button>}
        </div>
      )}
      <div className="v40-next">
        <button className="lx-btn primary v40-main" onClick={() => view(list)}>{list.length > 1 ? tr('v40.ask.seeAll', { count: list.length }) : tr('v40.ask.see')}</button>
        <div>
          <button className="v40-act" onClick={() => share(list)}><Icon name="share" size={20} />{list.length > SEND_MAX ? tr('v40.ask.sendBest', { count: SEND_MAX }) : tr('v40.ask.send')}</button>
          <CollageButton photos={list.slice(0, 12)} title={title} subtitle="" className="v40-act" />
          <StoryButton ids={list.slice(0, 15).map(p => p.id)} title={title} subtitle={count(Math.min(15, list.length))} label={tr('lx.story.make')} className="v40-act" />
          {canMakePhoneAlbums() && list.length > 1 && <button className="v40-act" onClick={() => void copyToPhoneAlbum(title, list)}><Icon name="folder" size={20} />{tr('v40.ask.album')}</button>}
        </div>
      </div>
      {extra}
    </>
  );
  const go = (text: string, button: string, run: () => void, pics?: readonly PhotoView[]) => (
    <>
      <p className="v40-say">{text}</p>
      {!!pics?.length && <div className="v40-strip">{pics.slice(0, 8).map((p, i) => <button key={p.id} onClick={() => view(pics, i)} aria-label={label(p)}><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /></button>)}</div>}
      <button className="lx-btn primary v40-main" onClick={run}>{button}</button>
    </>
  );
  /** Cererea ajunge aici cu litere mici, fără diacritice; numele oamenilor se scriu cum le-a scris omul. */
  const known = useMemo(() => new Map(photos.flatMap(p => p.personNames ?? []).map(n => [fold(n), n])), [photos]);
  const named = (q: string) => q.split(' ').map(w => known.get(w) ?? w).join(' ');
  const say = (text: string) => <p className="v40-say">{text}</p>;
  const byId = useMemo(() => new Map(photos.map(p => [p.id, p])), [photos]);

  const renderReply = ({ reply: r, q, looking }: Turn): ReactNode => {
    const title = q.replace(/[?!.]+$/, '');
    switch (r.kind) {
      case 'results': return (
        <>
          <p className="v40-say"><b>{count(r.photos.length)}.</b> {facts(r.photos, q)}{!!r.found && r.found.visual > 0 && r.found.exact.length === r.found.visual ? ` ${tr('v40.ask.byLook')}` : ''}</p>
          {shown(r.photos, title, <>
            {!!r.found?.maybe.length && (
              <button className="v40-more" onClick={() => view(r.found!.maybe)}>
                <span className="v40-hint-pics" aria-hidden="true">{r.found.maybe.slice(0, 3).map(p => <Thumb key={p.id} id={p.id} lqip={p.lqip} edits={p.edits} />)}</span>
                <span>{tr('v40.cauta.maybe')} · {count(r.found.maybe.length)}</span><span aria-hidden="true">›</span>
              </button>
            )}
            {!!r.found && r.found.u.parts.length > 1 && <Understood found={r.found} onQuery={x => ask(x)} />}
          </>)}
        </>
      );
      case 'none': return looking ? <p className="v40-say" role="status">{tr('v40.cauta.looking')}</p> : (
        <>
          <SearchNothing asked found={r.found ?? null} photos={photos} ctx={ctx} query={title} onQuery={x => { if (x) ask(x); }} />
          {!!ideas?.length && (
            <div className="v40-hints">
              <h3>{tr('v40.ask.or')}</h3>
              {ideas.filter(x => x.q !== q).slice(0, 3).map(x => (
                <button key={x.q} onClick={() => ask(x.q)}>
                  <span className="v40-hint-pics" aria-hidden="true"><Thumb id={x.cover.id} lqip={x.cover.lqip} edits={x.cover.edits} /></span>
                  <span className="v40-hint-text"><b>{x.q}</b></span><span aria-hidden="true">›</span>
                </button>
              ))}
            </div>
          )}
        </>
      );
      case 'when': return (<><p className="v40-say"><b>{day(r.at)}.</b> {tr(r.first ? 'v40.ask.first' : 'v40.ask.last')}</p>{shown(r.photos, title)}</>);
      case 'where': return r.places.length
        ? (<><p className="v40-say">{names(r.places.map(p => p.name), tr('v40.ask.and'))}.</p>{shown(r.photos, title)}</>) : say(tr('v40.ask.whereNone'));
      case 'count': return r.photos.length ? (<><p className="v40-say"><b>{count(r.photos.length)}.</b> {facts(r.photos, q)}</p>{shown(r.photos, r.query)}</>) : say(tr('v40.ask.countNone'));
      case 'people': return r.top.length ? (<><p className="v40-say">{r.top.map(x => `${x.name}: ${count(x.count)}`).join(' · ')}</p>{shown(r.photos, r.top[0].name)}</>)
        : go(tr('v40.cauta.kin.sub'), tr('v40.cauta.kin.go'), () => { onClose(); lx().setTab('days'); lx().setGalleryView('people'); });
      case 'stats': return say([tr('lx.ask.stats', { total: r.total, kept: r.kept, waiting: r.waiting }), r.extras > 0 && tr('lx.ask.statsExtras', { count: r.extras }), r.people > 0 && tr('lx.ask.statsPeople', { count: r.people })].filter(Boolean).join(' '));
      case 'cleanup': return r.photos.length ? go(`${tr('lx.ask.cleanup', { count: r.photos.length, sets: r.sets })}${r.bytes >= 1e6 ? ` ${tr('v40.test.ask.size', { size: formatBytes(r.bytes, locale) })}` : ''}`, tr('lx.story.series.cta'), () => sort(r.photos.map(p => p.id), tr('lx.story.series.badge')), r.photos) : go(tr('lx.ask.cleanupNone'), tr('lx.ask.openClean'), () => { onClose(); lx().setTab('clean'); });
      case 'waiting': return r.photos.length ? go(`${tr('lx.story.waiting.title', { count: r.photos.length })}. ${tr('lx.story.waiting.sub')}`, tr('lx.story.waiting.cta'), () => sort(r.photos.map(p => p.id), tr('lx.story.waiting.badge')), r.photos) : say(tr('lx.ask.waitingNone'));
      case 'train': return go(tr('lx.ask.train'), tr('lx.brain.train'), () => { onClose(); openTasteQuiz(); });
      case 'studio': return go(tr('lx.ask.studio'), tr('lx.ask.openStudio'), () => { onClose(); lx().setTab('brain'); });
      case 'year': return go(tr('lx.ask.year'), tr('lx.year.cta'), () => { void import('./yearShare').then(m => m.shareYear(photos, r.year)).then(ok => { if (!ok) useStore.getState().setNotice(tr('lx.ask.yearNone')); }); });
      case 'reel': return r.ids.length >= 2
        ? go(tr(r.query ? 'lx.ask.reel' : 'lx.ask.reelWeek', { count: r.ids.length, query: named(r.query) }), tr('lx.ask.reelGo'), () => setReel(r.ids), r.ids.map(id => byId.get(id)).filter((p): p is PhotoView => !!p))
        : say(r.query ? tr('lx.ask.reelNone', { query: named(r.query) }) : tr('lx.reel.needKept'));
      case 'cleanFolders': return go(tr('lx.ask.cleanFolders'), tr('lx.ask.openClean'), () => { onClose(); lx().setTab('clean'); });
      case 'order': return go(tr('v41.order.ask.say'), tr('lx.ask.openClean'), () => { onClose(); lx().setTab('clean'); });
      case 'recover': return go(tr('v40.test.ask.recover'), tr('lx.ask.openClean'), () => { onClose(); lx().setTab('clean'); });
      case 'cleanBlurry': return r.photos.length ? go(tr(plural(r.photos.length, 'v40.test.ask.blurry.one', 'v40.test.ask.blurry'), { count: r.photos.length }), tr('lx.story.series.cta'), () => sort(r.photos.map(p => p.id), tr('v39.fix.row.blurry')), r.photos) : say(tr('v40.test.ask.blurryNone'));
      case 'collage': return r.photos.length >= 3 ? (
        <>
          <p className="v40-say">{tr('lx.ask.collage', { count: r.photos.length })}</p>
          <div className="v40-strip">{r.photos.slice(0, 8).map((p, i) => <button key={p.id} onClick={() => view(r.photos, i)} aria-label={label(p)}><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /></button>)}</div>
          <CollageButton photos={r.photos} title={r.query || tr('lx.collage.title')} subtitle="" className="lx-btn primary v40-main" />
        </>
      ) : say(tr('lx.ask.collageNone'));
      case 'privacy': return (<>{say(tr('lx.ask.privacy'))}<p className="v40-small">{tr('lx.ask.privacyDownloads')}</p></>);
      case 'add': return go(tr('lx.ask.add'), tr('lx.addPhotos'), () => { onClose(); actions.pick(); });
    }
  };

  if (reel) return <FilmCreator startId={reel[0]} initialIds={reel} initialTransition="fade" preset="reel" onClose={() => setReel(null)} />;
  return createPortal(
    <div ref={layerRef} className="lx lx-ask v40-ask rc" role="dialog" aria-modal="true" aria-label={tr('lx.ask.title')} data-places={places || undefined}>
      <header className="v40-ask-head">
        {turns.length > 0 ? <button className="v40-round" onClick={() => setTurns([])} aria-label={tr('v40.ask.again')}><Icon name="reset" size={20} /></button> : <span />}
        <button className="v40-round" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
      </header>
      <div className="v40-ask-body">
        {!turns.length ? (
          <>
            <h1>{tr(photos.length ? 'v40.ask.title' : 'v40.ask.titleEmpty')}</h1>
            {!ideas && <div className="v40-ideas n4 is-waiting" aria-hidden="true">{[0, 1, 2, 3].map(i => <span key={i} />)}</div>}
            {!!ideas?.length && (
              <div className={`v40-ideas n${ideas.length}`}>
                {ideas.map((x, i) => (
                  <button key={x.q} style={{ animationDelay: `${i * 50}ms` }} onClick={() => { haptic('tick'); ask(x.q); }}>
                    <Thumb id={x.cover.id} lqip={x.cover.lqip} edits={x.cover.edits} />
                    <b>{x.q}</b>
                  </button>
                ))}
              </div>
            )}
            {!photos.length && <p className="v40-small">{tr('lx.ask.helloEmpty')}</p>}
            <div className="v40-tasks">{tasks.map(x => <button key={x.label} className="lx-chip-btn" onClick={() => ask(x.q, x.label)}>{x.label}</button>)}</div>
            <p className="v40-small lock"><Icon name="lock" size={14} /><span>{tr('lx.ask.private')}</span></p>
          </>
        ) : turns.map((x, i) => (
          <section key={x.id} ref={i === turns.length - 1 ? last : undefined} className="v40-turn">
            <h2>{x.q}</h2>
            {renderReply(x)}
          </section>
        ))}
      </div>
      <form className="lx-ask-input" onSubmit={e => { e.preventDefault(); input.current?.blur(); ask(text); }}>
        <input ref={input} value={text} onChange={e => setText(e.target.value)} placeholder={tr(turns.length ? 'v40.ask.more' : 'v40.ask.placeholder')} aria-label={tr('v40.ask.placeholder')} enterKeyHint="search" />
        {!text.trim() && canVoiceSearch() ? (
          <button type="button" onClick={() => void dictate()} aria-label={tr('lx.search.voice')}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z" /></svg>
          </button>
        ) : (
          <button type="submit" disabled={!text.trim()} aria-label={tr('lx.ask.send')}><Icon name="search" size={20} /></button>
        )}
      </form>
    </div>,
    document.body
  );
}
