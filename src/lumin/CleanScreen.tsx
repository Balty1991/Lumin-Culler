import { batteryOkForFullRead } from './SampleFlow';
import { useEffect, useMemo, useRef, useState } from 'react';
import { sampleOnlyLibrary, useStore } from '../state/store';
import { useLxPhotos } from './useLxPhotos';
import { useTr } from './context';
import { Icon } from './icons';
import { BulkCleanButton } from './BulkClean';
import { VideoCleanup } from './VideoCleanup';
import { FreedCard } from './TwinParts';
import { WeeklyClean } from './WeeklyClean';
import { RecentlyTrashed } from './RecentlyTrashed';
import { FolderClean } from './FolderClean';
import { PageIntro } from './PageHead';
import { TrustReport } from './TrustReport';
import { useLx } from './lxStore';
import { readerStarted, startFullRead } from './galleryReader';
import { canTrash, isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { CleanPath, useCleanPath } from './CleanPath';
import { postponedToday } from './postponed';
import './v38-galerie.css';
import './v40-viteza.css';

/**
 * lumin/CleanScreen.tsx
 * Fila „Curățenie”, ca un singur drum (CleanPath.tsx): cât se poate elibera acum, „Începe”, apoi
 * categoriile cu pozele lor. Uneltele pe care le cauți rar (ziua și săptămâna, criterii, dosare)
 * stau într-un sertar, iar coșul, istoricul și siguranța, în altul.
 * Nimic nu se șterge de aici fără confirmarea omului; totul trece prin coșul galeriei.
 */
export function CleanScreen() {
  const tr = useTr();
  const photos = useLxPhotos();
  // O singură listă fără „deoparte”, cu identitate stabilă între randări.
  const visible = useMemo(() => photos.filter(p => !p.aside), [photos]);
  const path = useCleanPath(photos);
  const some = path.groups.length > 0 || path.cats.some(c => c.list.length > 0);
  // „Galeria e curată” doar când chiar nu e nimic la „Nu păstrez” (nici măcar ce nu se poate șterge de aici).
  const anyRejected = useMemo(() => visible.some(p => p.status === 'rejected'), [visible]);
  // Nimic de șters, dar sunt poze nehotărâte: ecranul rămânea gol (o singură poză respinsă ascundea placa).
  // Fără cele amânate azi cu „Revin mâine”: altfel aici ieșeau 7, iar pe Azi 6.
  const waiting = useMemo(() => { const later = postponedToday(); return visible.filter(p => (p.status === 'review' || p.status === 'pending' || p.status === 'candidate') && !later.has(p.id)); }, [visible]);
  // Galeria necitită sau în citire: „Galeria e curată” ar fi o minciună — n-am căutat încă
  // (Muse val 2, S5-1). Pe web, fără galerie nativă, placa rămâne ca înainte.
  const reader = useLx(s => s.reader);
  const setTab = useLx(s => s.setTab);
  const importing = useStore(s => !!s.progress && s.progress.phase !== 'finalizat');
  const importLeft = useStore(s => (s.progress && s.progress.phase !== 'finalizat' ? Math.max(0, s.progress.total - s.progress.done) : 0));
  const [noTrash, setNoTrash] = useState(false);
  useEffect(() => { let alive = true; void canTrash().then(ok => { if (alive) setNoTrash(!ok); }); return () => { alive = false; }; }, []);
  const sampleOnly = isNativeMediaLibraryAvailable() && sampleOnlyLibrary();
  // Câteva poze noi sau puse înapoi din coș, într-o galerie deja citită: cifrele rămân bune.
  const mostlyRead = photos.length > 0 && (reader ? photos.length >= reader.total * 0.8 : photos.length >= importLeft * 4);
  const notRead = isNativeMediaLibraryAvailable() && (((!!reader || importing) && !mostlyRead) || (photos.length === 0 && !readerStarted()));
  const safety = useRef<HTMLDetailsElement>(null);
  const seeTrashed = () => {
    const el = safety.current;
    if (!el) return;
    el.open = true;
    window.setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };
  const readAll = () => void (async () => {
    if (!(await batteryOkForFullRead())) return;
    useLx.getState().setSampleResult(null);
    useLx.getState().setWorkMode(true);
    void startFullRead();
  })();

  return (
    <div className={some ? 'lx-screen lx-clean v38-clean over' : 'lx-screen lx-clean v38-clean'}>
      <header className="lx-head"><h1 className="lx-title">{tr('lx.clean.title')}</h1></header>
      {!some && <PageIntro textKey="lx.page.clean.sub" />}
      {!some && (notRead ? (
        <section className="v38-clean-calm">
          <b>{tr('lx.clean.notRead')}</b>
          <p>{tr('lx.clean.notReadSub')}</p>
          <button type="button" className="rc-pill v38-main" onClick={() => setTab('today')}>{tr('lx.clean.seeReading')}</button>
        </section>
      ) : waiting.length > 0 ? (
        <section className="v38-clean-calm">
          <b>{tr('lx.story.waiting.title', { count: waiting.length })}</b>
          <p>{tr('lx.story.waiting.sub')}</p>
          <button type="button" className="rc-pill v38-main" onClick={() => useLx.getState().openSort(waiting.map(p => p.id), tr('lx.story.waiting.badge'))}>{tr('lx.story.waiting.cta')}</button>
        </section>
      ) : !anyRejected && (
        <section className="v38-clean-calm">
          <b>{tr('lx.clean.heroClean')}</b>
          <p>{tr('lx.clean.heroCleanSub')}</p>
        </section>
      ))}

      <CleanPath photos={photos} path={path} onSeeTrashed={seeTrashed}
        /* După prima privire, cifra spune pe ce e calculată, iar pasul principal e citirea
           întreagă (Muse val 17, D8): altfel „38 MB” părea tot ce găsește aplicația. */
        footer={noTrash ? <span className="v38-lead" role="note">{tr('v40.test.noTrash')}</span> : sampleOnly ? <span className="v38-lead">{tr('lx.clean.sampleBase', { count: visible.length })}</span> : undefined}
        only={sampleOnly ? <button type="button" className="rc-pill v38-main" onClick={readAll}>{tr('lx.sample.fullPlain')}</button> : undefined} />

      {/* Clipurile rămân la vedere: de obicei ele ocupă cel mai mult loc. */}
      <VideoCleanup />
      <details className="lx-section lx-folders-box lx-clean-more" data-clean-tools>
        <summary className="lx-folders-sum">
          <b>{tr('v38.gal.clean.otherTitle')}</b>
          <span>{tr('v38.gal.clean.otherSub')}</span>
        </summary>
        <div className="v40v-tools">
          <WeeklyClean daily />
          <WeeklyClean />
          <div className="v40v-list">
            <BulkCleanButton />
            <FolderClean />
          </div>
        </div>
      </details>
      <details ref={safety} className="lx-section lx-folders-box lx-clean-more">
        <summary className="lx-folders-sum">
          <b>{tr('lx.clean.moreTitle')}</b>
          <span>{tr('lx.clean.moreSub')}</span>
        </summary>
        <div className="v40v-tools">
        <RecentlyTrashed />
        <div className="v40v-list">
        <FreedCard />
        {/* Dovezile, lângă „Cum se șterge”: ce a făcut AI-ul și cum te-a protejat (trustReport.ts). */}
        <TrustReport />
        {/* Cum se șterge, spus o dată, simplu (cerut: „ce se întâmplă cu pozele copiilor?”). */}
        <details className="v40v-disclose">
          <summary><Icon name="trash" size={20} /><span className="v40v-text"><b>{tr('lx.clean.how.title')}</b></span></summary>
          <ol>
            <li>{tr('lx.clean.how.step1')}</li>
            <li>{tr('lx.clean.how.step2')}</li>
            <li>{tr('lx.clean.how.step3')}</li>
          </ol>
        </details>
        </div>
        </div>
      </details>
    </div>
  );
}
