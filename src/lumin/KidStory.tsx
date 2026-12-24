import './v38-creatii.css';
import './v39-album.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { db, type AlbumRecord } from '../core/db';
import { formatBytes } from '../core/freedSpace';
import { noteProUse } from '../core/proUse';
import { intlTag, plural } from '../i18n';
import { useStore, type PhotoView } from '../state/store';
import { useLayerA11y } from '../ui/useLayerA11y';
import { AlbumAll } from './AlbumAll';
import { AlbumPages, type AlbumSheet } from './AlbumPages';
import { WorkBar } from './AlbumSend';
import { makeAlbumPdf, type AlbumPdf } from './albumPdf';
import { ageAt, parseBirthday, readBirthdays, writeBirthday, type Birthday } from './birthdays';
import { PhotoPicker } from './CollageCreator';
import { useTr } from './context';
import { Shot } from './creationShots';
import { withoutHidden } from './hiddenPeople';
import { Icon } from './icons';
import {
  confirmFirst, kidLine, kidPhotos, kidPool, kidRecordId, kidRemove, kidReplace, kidStory, monthQuestion, proposedFirsts, refuseFirst, skipQuestion, withoutBefore, type KidPage
} from './kidStory';
import { CoverPick, PhotoActions } from './MonthAlbum';
import { humanFile } from './monthAlbumText';
import { readWrong } from './Moments';
import { setPaywallContext } from './paywallMoment';
import { useHoldAnalysis } from './useHoldAnalysis';
import { useLxPhotos } from './useLxPhotos';
import { makeJournal, shareYearBook } from './yearBook';

/**
 * lumin/KidStory.tsx
 * „Mia, lună de lună”: albumul care crește. Paginile se fac din poze (kidStory.ts); omul confirmă
 * premierele, scrie rânduri și schimbă pozele. Totul se vede liber; PDF-ul întreg cere Pro, iar
 * jurnalul simplu (o poză pe lună) rămâne gratuit, ca până acum.
 */
type Work = { what: 'story' | 'journal'; value: number; total: number } | null;
const capital = (s: string) => s.replace(/^./, c => c.toUpperCase());

export function KidStory({ personId, onClose }: { personId: string; onClose: () => void }) {
  useHoldAnalysis();
  const tr = useTr();
  const layer = useLayerA11y<HTMLDivElement>();
  const locale = useStore(s => s.locale);
  const premium = useStore(s => s.premium);
  const premiumLocked = useStore(s => s.premiumLocked);
  const name = useStore(s => s.persons.find(p => p.id === personId)?.name) ?? '';
  const all = useLxPhotos();
  const photos = useMemo(() => withoutHidden(all), [all]);
  const [rec, setRec] = useState<AlbumRecord | null>(null);
  const [birthday, setBirthday] = useState<Birthday | undefined>(() => readBirthdays()[name]);
  const [at, setAt] = useState(0);
  const [jump, setJump] = useState<{ to: number } | null>(null);
  const [touched, setTouched] = useState<PhotoView | null>(null);
  const [replacing, setReplacing] = useState<{ page: KidPage; photo: PhotoView } | null>(null);
  const [answer, setAnswer] = useState('');
  const [everything, setEverything] = useState(false);
  const [work, setWork] = useState<Work>(null);
  const [done, setDone] = useState<AlbumPdf | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => {
    let alive = true;
    void db.albums.get(kidRecordId(personId)).catch(() => undefined).then(r => {
      if (alive) setRec(r ?? { id: kidRecordId(personId), kind: 'kid', title: '', pages: [], removed: [], updatedAt: Date.now() });
    });
    return () => { alive = false; };
  }, [personId]);

  const pages = useMemo(() => (rec && name ? kidStory(photos, name, rec, birthday) : []), [photos, name, rec, birthday]);
  const asks = useMemo(() => (rec && name ? proposedFirsts(kidPhotos(photos, name), name, rec, readWrong()[name]) : []), [photos, name, rec]);
  const date = (t: number, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }) => new Date(t).toLocaleDateString(intlTag(locale), o);
  const month = (t: number) => capital(date(t, { month: 'long', year: 'numeric' }));
  const ageText = (a: KidPage['age']) => (!a ? '' : a.years === 0 && a.months === 0 ? tr('v39.kid.newborn') : capital(tr(a.years > 0 ? (a.months > 0 ? 'v39.kid.ageYm' : 'v39.kid.ageY') : 'v39.kid.ageM', { years: a.years, months: a.months })));
  const sheets = useMemo<AlbumSheet[]>(() => {
    const inner = pages.slice(1);
    return pages.map((p, i): AlbumSheet => {
      const base = { line: p.line, number: i + 1, foot: name };
      const then = p.before ? { title: tr('v40.album.kid.then'), sub: date(p.before.capturedAt!) } : undefined;
      const spec: AlbumSheet['spec'] = p.kind === 'cover'
        ? { kind: 'cover', title: name, line: p.line, cover: rec?.cover, sub: inner.length > 1 ? `${month(inner[0].at)} – ${date(inner[inner.length - 1].at, { month: 'long', year: 'numeric' })}` : undefined }
        : p.kind === 'birthday' ? { kind: 'page', ...base, title: p.turns ? tr('v39.kid.birthday.turns', { name, years: p.turns }) : tr('v39.kid.birthday', { name }), sub: capital(date(p.at)), then }
          : p.kind === 'first' ? { kind: 'page', ...base, title: tr(`lx.firsts.k.${p.first}`), sub: [date(p.at), ageText(p.age)].filter(Boolean).join(' · ') }
            : { kind: 'page', ...base, title: month(p.at), sub: ageText(p.age) || undefined };
      return { key: p.key, photos: p.before ? [...p.photos, p.before] : p.photos, spec };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, name, locale, rec?.cover]);

  if (!rec) return null;
  const index = Math.min(at, Math.max(0, pages.length - 1)), page = pages[index] as KidPage | undefined;
  const change = (next: AlbumRecord) => {
    setRec(next); setDone(null);
    void db.albums.put(next).catch(() => useStore.getState().setNotice(tr('v39.album.saveFailed')));
  };
  const years = [...new Set(pages.slice(1).map(p => new Date(p.at).getFullYear()))];
  const ask = asks[0];
  const askAge = ask && birthday ? ageText(ageAt(birthday, ask.at)) : '';
  const question = ask ? null : monthQuestion(pages, rec, Date.now());
  const isBefore = !!touched && page?.before?.id === touched.id;
  const pool = page && touched && !isBefore ? kidPool(photos, name, page, birthday) : [];

  const editBirthday = async () => {
    const st = useStore.getState();
    const raw = await st.askPrompt(tr('lx.birthday.ask', { name }), birthday ? `${birthday.day}.${birthday.month}${birthday.year ? `.${birthday.year}` : ''}` : '', { confirmLabel: tr('lx.save') });
    if (raw === null) return;
    const b = raw.trim() ? parseBirthday(raw) : null;
    if (raw.trim() && !b) { st.setNotice(tr('lx.birthday.invalid')); return; }
    writeBirthday(name, b);
    setBirthday(b ?? undefined);
  };
  const run = async (what: 'story' | 'journal', make: (progress: (value: number, total: number) => void, signal: AbortSignal) => Promise<void>) => {
    const control = new AbortController();
    stop.current = control;
    setDone(null); setWork({ what, value: 0, total: 1 });
    try { await make((value, total) => { if (!control.signal.aborted) setWork({ what, value, total }); }, control.signal); }
    catch { if (!control.signal.aborted) useStore.getState().setNotice(tr('v39.album.failed')); }
    finally { setWork(null); stop.current = null; }
  };
  const pdf = () => {
    if (useStore.getState().premiumLocked) {
      setPaywallContext(tr('v39.kid.paywall', { name }));
      if (useStore.getState().gatePremium('album')) return;
    }
    void run('story', async (progress, signal) => {
      const out = await makeAlbumPdf(sheets, progress, signal);
      if (signal.aborted) return;
      if (!out) { useStore.getState().setNotice(tr('v39.album.failed')); return; }
      noteProUse({ albums: 1 });
      setDone(out); setWork(null);
      await send(out);
    });
  };
  const send = (out: AlbumPdf) => shareYearBook(out.blob, humanFile(tr('v39.kid.title', { name }), 'pdf'));
  // Exact jurnalul gratuit de pe pagina omului, la îndemână și aici.
  const journal = () => void run('journal', async (progress, signal) => {
    const blob = await makeJournal(name, all.filter(p => p.capturedAt !== undefined && !p.aside && p.personNames.includes(name)), {
      title: tr('lx.journal.title', { name }), month,
      age: start => { const a = birthday ? ageAt(birthday, start + 15 * 86_400_000) : null; return a ? tr(a.years > 0 ? (a.months > 0 ? 'lx.person.ageYm' : 'lx.person.ageY') : 'lx.person.ageM', { years: a.years, months: a.months, name }) : null; }
    }, progress);
    if (signal.aborted) return;
    if (blob) await shareYearBook(blob, humanFile(tr('lx.journal.title', { name }), 'pdf')); else useStore.getState().setNotice(tr('v39.kid.journal.few'));
  });
  const forget = async () => {
    if (!(await useStore.getState().askConfirm(tr('v39.kid.forget.ask', { name }), { confirmLabel: tr('v39.kid.forget') }))) return;
    await db.albums.delete(rec.id).catch(() => undefined);
    onClose();
  };

  const pageName = (i: number) => (i === 0 ? tr('v39.album.cover') : sheets[i]?.spec.title ?? '');
  return createPortal(
    <div className="lx rc v39-alb" role="dialog" aria-modal="true" aria-label={tr('v39.kid.title', { name })} ref={layer}>
      <header className="v39-alb-top"><button className="v39-x" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button></header>
      <div className="v39-alb-scroll">
        <h1>{tr('v39.kid.title', { name })}</h1>
        <p className="v39-alb-sub">{pages.length > 1 ? tr(plural(pages.length - 1, 'v39.kid.sub.one', 'v39.kid.sub'), { count: pages.length - 1 }) : tr('v39.kid.empty', { name })}</p>
        {ask && !work && <section className="v39-ask" aria-live="polite">
          <Shot photo={ask.photo} />
          <div>
            <b>{tr('v39.kid.first.ask', { first: tr(`lx.firsts.k.${ask.key}`) })}</b>
            <small>{[date(ask.at), askAge].filter(Boolean).join(' · ')}</small>
            <div className="v39-ask-go">
              <button onClick={() => change(confirmFirst(rec, ask.key, ask.photo.id, Date.now()))}>{tr('v39.kid.yes')}</button>
              <button onClick={() => change(refuseFirst(rec, ask.key, ask.photo.id, Date.now()))}>{tr('v39.kid.no')}</button>
            </div>
          </div>
        </section>}
        {question && !work && <form className="v40-q" onSubmit={e => { e.preventDefault(); if (answer.trim()) { change(kidLine(rec, question.key, answer.trim(), Date.now())); setAnswer(''); setJump({ to: pages.findIndex(p => p.key === question.key) }); } }}>
          <label><b>{tr('v40.album.kid.q', { name, month: new Date(question.at).toLocaleDateString(intlTag(locale), { month: 'long' }) })}</b>
            <input value={answer} maxLength={90} placeholder={tr('v40.album.kid.q.hint')} onChange={e => setAnswer(e.target.value)} /></label>
          <div><button type="submit" disabled={!answer.trim()}>{tr('v40.album.kid.q.put')}</button><button type="button" className="later" onClick={() => change(skipQuestion(rec, question, Date.now()))}>{tr('v40.album.kid.q.later')}</button></div>
        </form>}
        {page && <>
          {years.length > 1 && <div className="v38-row v38-chips v39-years" role="group" aria-label={tr('v39.kid.years')}>
            {years.map(y => <button key={y} aria-pressed={index > 0 && new Date(page.at).getFullYear() === y} onClick={() => setJump({ to: pages.findIndex((p, i) => i > 0 && new Date(p.at).getFullYear() === y) })}>{y}</button>)}
          </div>}
          <AlbumPages sheets={sheets} at={index} onAt={setAt} jump={jump} label={pageName} onPhoto={work ? undefined : setTouched} onAll={() => setEverything(true)}
            count={index === 0 ? tr('v39.album.coverOf', { total: pages.length }) : tr('v39.album.pageOf', { name: tr('v39.album.page', { index: index + 1 }), total: pages.length })} />
          {index === 0 && <CoverPick sheet={sheets[0]} disabled={!!work} onPick={c => change({ ...rec, cover: c, updatedAt: Date.now() })} />}
          <label className="v38-field"><span>{index === 0 ? tr('v39.album.line.cover') : tr('v39.kid.line', { page: pageName(index) })}</span>
            <textarea key={page.key} rows={3} disabled={!!work} value={page.line ?? ''} maxLength={90} placeholder={tr('v39.kid.line.hint')} onChange={e => change(kidLine(rec, page.key, e.target.value, Date.now()))} /></label>
        </>}
        <div className="v39-alb-more">
          <button className="v39-line-btn" disabled={!!work} onClick={() => void editBirthday()}><Icon name="heart" size={20} /><span><b>{tr(birthday ? 'v39.kid.bday.has' : 'v39.kid.bday', birthday ? { date: date(new Date(2024, birthday.month - 1, birthday.day).getTime(), { day: 'numeric', month: 'long' }) + (birthday.year ? ` ${birthday.year}` : '') } : undefined)}</b><small>{tr(birthday?.year ? 'v39.kid.bday.sub.full' : 'v39.kid.bday.sub')}</small></span></button>
          {pages.length > 2 && <button className="v39-line-btn" disabled={!!work} onClick={journal}><Icon name="book" size={20} /><span><b>{tr('v39.kid.journal')}</b><small>{tr('v39.kid.journal.sub')}</small></span></button>}
          <button className="v39-line-btn" disabled={!!work} onClick={() => void forget()}><Icon name="x" size={20} /><span><b>{tr('v39.kid.forget')}</b><small>{tr('v39.kid.forget.sub')}</small></span></button>
        </div>
      </div>
      {pages.length > 1 && <div className="v39-alb-foot">
        {work ? <WorkBar label={tr('v39.album.working', { index: Math.min(work.value + 1, work.total), total: work.total })} part={work.value / work.total} onStop={() => stop.current?.abort()} />
          : done ? <>
            <p className="v39-foot-note"><b>{tr(plural(done.pages, 'v39.album.done.one', 'v39.album.done'), { dpi: done.dpi, pages: done.pages, size: formatBytes(done.blob.size, locale) })}</b>{done.small > 0 && ` ${tr(done.small === 1 ? 'v39.album.small.one' : 'v39.album.small', { count: done.small })}`}</p>
            <button className="v38-cta" onClick={() => void send(done)}>{tr('v39.album.sendAgain')}</button>
          </> : <>
            {(premiumLocked || premium) && <p className="v39-foot-note">{tr(premiumLocked ? 'v39.kid.right.locked' : 'v39.kid.right.pro')}</p>}
            <button className="v38-cta" onClick={pdf}>{tr(premiumLocked ? 'v39.kid.make.pro' : 'v39.kid.make')}</button>
          </>}
      </div>}
      {touched && page && <PhotoActions photo={touched} isCover={pages[0]?.photos[0]?.id === touched.id} canReplace={pool.length > 0} last={page.kind === 'cover' && !isBefore}
        removeLabel={tr(isBefore ? 'v40.album.kid.then.no' : page.kind === 'first' ? 'v39.kid.photo.notFirst' : 'v39.kid.photo.remove')}
        onReplace={() => { setReplacing({ page, photo: touched }); setTouched(null); }}
        onCover={() => { change(kidReplace(rec, pages[0], pages[0].photos[0].id, touched.id, Date.now())); setTouched(null); }}
        onRemove={() => { change(isBefore ? withoutBefore(rec, page, Date.now()) : kidRemove(rec, page, touched.id, Date.now())); setTouched(null); }} onClose={() => setTouched(null)} />}
      {everything && <AlbumAll sheets={sheets} label={pageName} onOpen={i => { setEverything(false); setJump({ to: i }); }} onClose={() => setEverything(false)} />}
      {replacing && <div className="v39-pick" role="dialog" aria-modal="true" aria-label={tr('v38.cre.card.pickOne')}>
        <PhotoPicker pool={kidPool(photos, name, replacing.page, birthday)} chosen={[]} max={1} single onDone={([next]) => { const r = replacing; setReplacing(null); if (next) change(kidReplace(rec, r.page, r.photo.id, next, Date.now())); }} />
      </div>}
    </div>,
    document.body
  );
}
