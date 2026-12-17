import { useLayerA11y } from '../ui/useLayerA11y';
import { Icon } from './icons';
import { useStore } from '../state/store';
import { baseLocale, intlTag, t } from '../i18n';
import { photoTime } from './days';
import { CollageButton } from './CollageSheet';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLxPhotos } from './useLxPhotos';
import { useLx } from './lxStore';
import { useLxActions, useTr } from './context';
import { Orb } from './Orb';
import { Thumb } from './Thumb';
import { answer, type AssistantReply } from './assistantBrain';
import { openTasteQuiz } from '../state/tasteQuiz';
import { clipSearch } from '../core/clip/clipSearch';
import { applyFilters } from './assistantQuery';
import { FilmCreator } from './FilmCreator';

/**
 * lumin/Assistant.tsx
 * „Întreabă-ți galeria”: butonul din mijlocul barei deschide o conversație cu
 * AI-ul tău. Scrii ce cauți sau ce vrei să faci; răspunde cu poze și cu un buton
 * care face treaba. Totul pe telefon (vezi assistantBrain.ts).
 */
type Msg = { id: number; me: string } | { id: number; reply: AssistantReply };

export function Assistant({ onClose }: { onClose: () => void }) {
  const tr = useTr();
  const layerRef = useLayerA11y<HTMLDivElement>();
  const photos = useLxPhotos();
  const actions = useLxActions();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [reel, setReel] = useState<string[] | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const next = useRef(1);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Sugestii din galeria omului: un nume cunoscut, nu exemple inventate.
  // AI-ul de pe telefon înțelege doar română și engleză: în celelalte limbi, butonul
  // arată textul tradus, dar întrebarea pleacă în engleză (altfel „Duplikate löschen”
  // răspundea „n-am găsit nimic”).
  const locale = useStore(s => s.locale);
  const ideas = useMemo(() => {
    const names = new Map<string, number>();
    for (const p of photos) for (const n of p.personNames ?? []) names.set(n, (names.get(n) ?? 0) + 1);
    const top = [...names.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const brain = baseLocale(locale);
    const idea = (key: string, params?: Record<string, string>) => ({ label: t(locale, key, params), q: t(brain, key, params) });
    // Fără poze, singurul pas util e să adaugi poze: restul sugestiilor ar răspunde „n-am găsit”.
    if (!photos.length) return [idea('lx.ask.idea.add')];
    return [
      top ? idea('lx.ask.idea.person', { name: top }) : idea('lx.ask.idea.best'),
      idea('lx.ask.idea.clean'), idea('lx.ask.idea.waiting'), idea('lx.ask.idea.stats'), idea('lx.ask.idea.film'), idea('lx.ask.idea.add')
    ];
  }, [photos, locale]);

  const ask = (q: string, shown = q) => {
    const clean = q.trim();
    if (!clean) return;
    const a = next.current++, b = next.current++;
    const raw = answer(clean, photos);
    // Răspunsul citează ce a scris omul, în limba lui (nu întrebarea tradusă pentru AI).
    const reply: AssistantReply = shown !== q && 'query' in raw && raw.query ? { ...raw, query: shown.trim() } as AssistantReply : raw;
    setMsgs(m => [...m, { id: a, me: shown.trim() }, { id: b, reply }]);
    setText('');
    // Doar când cuvintele n-au găsit nimic, caută după ce se vede în poze (motorul vizual, tot
    // pe telefon). Completarea rezultatelor existente amesteca subiectele (raportat cu captură:
    // la „pisici” apăreau câini, capturi de ecran și o fetiță).
    if (reply.kind === 'none') {
      // Căutarea CLIP primește doar subiectul („geacă roșie”), fără „ieri”, „păstrate” etc.;
      // timpul și filtrele se aplică apoi pe rezultat.
      const subject = reply.filters?.rest.trim() || clean;
      const showPartial = () => {
        if (reply.partial?.length) setMsgs(m => m.map(x => x.id === b ? { id: b, reply: { kind: 'results', query: shown.trim(), photos: reply.partial!, best: false, approx: true } } : x));
      };
      void clipSearch(subject).then(ids => {
        const byId = new Map(photos.map(p => [p.id, p]));
        let found = ids.map(id => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p && !p.aside);
        if (reply.filters) found = applyFilters(found, reply.filters);
        found = found.slice(0, reply.filters?.limit ?? 30);
        if (found.length) setMsgs(m => m.map(x => x.id === b ? { id: b, reply: { kind: 'results', query: shown.trim(), photos: found, best: false } } : x));
        else showPartial();
      }).catch(showPartial);
    }
  };
  const lx = useLx.getState;
  const view = (ids: string[], i = 0) => { onClose(); lx().openViewer(ids, i); };
  const sort = (ids: string[], title: string) => { onClose(); lx().openSort(ids, title); };

  const photoById = new Map(photos.map(p => [p.id, p]));
  const grid = (list: readonly { id: string; lqip?: string; edits?: unknown }[]) => {
    const ids = list.map(p => p.id);
    return (
      <>
        <div className="lx-ask-grid">
          {(list as typeof photos).slice(0, 9).map((p, i) => (
            <button key={p.id} onClick={() => view(ids, i)} aria-label={`${new Date(photoTime(p)).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' })} · ${tr(`lx.wall.state.${p.status === 'selected' ? 'kept' : p.status === 'rejected' ? 'notToday' : 'waiting'}`)}`}><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /></button>
          ))}
        </div>
        {list.length > 9 && <button className="lx-btn ghost small" onClick={() => view(ids)}>{tr('lx.ask.seeAll', { count: list.length })}</button>}
      </>
    );
  };
  const longDate = (t: number) => new Date(t).toLocaleDateString(useStore.getState().locale, { day: 'numeric', month: 'long', year: 'numeric' });
  const renderReply = (r: AssistantReply) => {
    switch (r.kind) {
      case 'when': return (<><p>{tr(r.first ? 'lx.ask.whenFirst' : 'lx.ask.whenLast', { date: longDate(r.at), count: r.photos.length, query: r.query })}</p>{grid(r.photos)}</>);
      case 'count': return r.photos.length ? (<><p>{tr('lx.ask.count', { count: r.photos.length, query: r.query })}</p>{grid(r.photos)}</>) : <p>{tr('lx.ask.none', { query: r.query })}</p>;
      case 'people': return r.top.length ? (<><p>{tr('lx.ask.people', { list: r.top.map(x => `${x.name} (${x.count})`).join(', ') })}</p>{grid(r.photos)}</>) : <p>{tr('lx.ask.peopleNone')}</p>;
      case 'results': {
        const ids = r.photos.map(p => p.id);
        return (
          <>
            <p>{tr(r.approx ? 'lx.ask.foundApprox' : r.best ? 'lx.ask.foundBest' : 'lx.ask.found', { count: r.photos.length, query: r.query })}</p>
            <div className="lx-ask-grid">
              {r.photos.slice(0, 9).map((p, i) => (
                <button key={p.id} onClick={() => view(ids, i)} aria-label={`${new Date(photoTime(p)).toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' })} · ${tr(`lx.wall.state.${p.status === 'selected' ? 'kept' : p.status === 'rejected' ? 'notToday' : 'waiting'}`)}`}><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /></button>
              ))}
            </div>
            {r.photos.length > 9 && <button className="lx-btn ghost small" onClick={() => view(ids)}>{tr('lx.ask.seeAll', { count: r.photos.length })}</button>}
          </>
        );
      }
      case 'none': return <p>{tr('lx.ask.none', { query: r.query })}</p>;
      case 'stats': return <p>{[tr('lx.ask.stats', { total: r.total, kept: r.kept, waiting: r.waiting }), r.extras > 0 && tr('lx.ask.statsExtras', { count: r.extras }), r.people > 0 && tr('lx.ask.statsPeople', { count: r.people })].filter(Boolean).join(' ')}</p>;
      case 'cleanup': return r.photos.length ? (
        <>
          <p>{tr('lx.ask.cleanup', { count: r.photos.length, sets: r.sets })}</p>
          <div className="lx-ask-grid">{r.photos.slice(0, 6).map(p => <span key={p.id}><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /></span>)}</div>
          <button className="lx-btn primary small" onClick={() => sort(r.photos.map(p => p.id), tr('lx.story.series.badge'))}>{tr('lx.story.series.cta')}</button>
        </>
      ) : <p>{tr('lx.ask.cleanupNone')}</p>;
      case 'waiting': return r.photos.length ? (
        <>
          <p>{tr('lx.story.waiting.title', { count: r.photos.length })}. {tr('lx.story.waiting.sub')}</p>
          <button className="lx-btn primary small" onClick={() => sort(r.photos.map(p => p.id), tr('lx.story.waiting.badge'))}>{tr('lx.story.waiting.cta')}</button>
        </>
      ) : <p>{tr('lx.ask.waitingNone')}</p>;
      case 'train': return (<><p>{tr('lx.ask.train')}</p><button className="lx-btn primary small" onClick={() => { onClose(); openTasteQuiz(); }}>{tr('lx.brain.train')}</button></>);
      case 'studio': return (<><p>{tr('lx.ask.studio')}</p><button className="lx-btn primary small" onClick={() => { onClose(); lx().setTab('brain'); }}>{tr('lx.ask.openStudio')}</button></>);
      case 'year': return (<><p>{tr('lx.ask.year')}</p><button className="lx-btn primary small" onClick={() => { void import('./yearShare').then(m => m.shareYear(photos, r.year)).then(ok => { if (!ok) useStore.getState().setNotice(tr('lx.ask.yearNone')); }); }}>{tr('lx.year.cta')}</button></>);
      case 'reel': return r.ids.length >= 2 ? (
        <>
          <p>{tr(r.query ? 'lx.ask.reel' : 'lx.ask.reelWeek', { count: r.ids.length, query: r.query })}</p>
          <div className="lx-ask-grid">{r.ids.slice(0, 6).map(id => { const p = photoById.get(id); return p ? <span key={id}><Thumb id={id} lqip={p.lqip} edits={p.edits} /></span> : null; })}</div>
          <button className="lx-btn primary small" onClick={() => setReel(r.ids)}>{tr('lx.ask.reelGo')}</button>
        </>
      ) : <p>{r.query ? tr('lx.ask.reelNone', { query: r.query }) : tr('lx.reel.needKept')}</p>;
      case 'cleanFolders': return (<><p>{tr('lx.ask.cleanFolders')}</p><button className="lx-btn primary small" onClick={() => { onClose(); lx().setTab('clean'); }}>{tr('lx.ask.openClean')}</button></>);
      case 'collage': return r.photos.length >= 3 ? (
        <>
          <p>{tr('lx.ask.collage', { count: r.photos.length })}</p>
          <div className="lx-ask-grid">{r.photos.slice(0, 6).map(p => <span key={p.id}><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /></span>)}</div>
          <CollageButton photos={r.photos} title={r.query || tr('lx.collage.title')} subtitle="" className="lx-btn primary small" />
        </>
      ) : <p>{tr('lx.ask.collageNone')}</p>;
      case 'privacy': return (<><p>{tr('lx.ask.privacy')}</p><p className="lx-ask-note">{tr('lx.ask.privacyDownloads')}</p></>);
      case 'add': return (<><p>{tr('lx.ask.add')}</p><button className="lx-btn primary small" onClick={() => { onClose(); actions.pick(); }}>{tr('lx.addPhotos')}</button></>);
    }
  };

  if (reel) return <FilmCreator startId={reel[0]} initialIds={reel} initialTransition="fade" preset="reel" onClose={() => setReel(null)} />;
  return createPortal(
    <div ref={layerRef} className="lx lx-ask rc" role="dialog" aria-modal="true" aria-label={tr('lx.ask.title')}>
      <header className="lx-ask-head">
        <Orb mood="idle" size={34} />
        <div><b>{tr('lx.ask.title')}</b><span>{tr('lx.ask.private')}</span></div>
        <button className="lx-icon-btn" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
      </header>
      <div className="lx-ask-body">
        <div className="lx-ask-msg ai"><p>{photos.length ? tr('lx.ask.hello', { count: photos.length }) : tr('lx.ask.helloEmpty')}</p></div>
        {msgs.map(m => 'me' in m
          ? <div key={m.id} className="lx-ask-msg me"><p>{m.me}</p></div>
          : <div key={m.id} className="lx-ask-msg ai">{renderReply(m.reply)}</div>)}
        <div ref={end} />
      </div>
      <div className="lx-ask-ideas">
        {ideas.map(i => <button key={i.label} className="lx-chip-btn" onClick={() => ask(i.q, i.label)}>{i.label}</button>)}
      </div>
      <form className="lx-ask-input" onSubmit={e => { e.preventDefault(); ask(text); }}>
        <input value={text} onChange={e => setText(e.target.value)} placeholder={tr('lx.ask.placeholder')} aria-label={tr('lx.ask.placeholder')} enterKeyHint="send" />
        {/* Săgeata de trimis mesajul, nu pictograma de partajare (tava cu săgeată în sus arăta
            ca „încarcă pozele undeva” într-un ecran care promite că nimic nu pleacă). */}
        <button type="submit" disabled={!text.trim()} aria-label={tr('lx.ask.send')}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
        </button>
      </form>
    </div>,
    document.body
  );
}
