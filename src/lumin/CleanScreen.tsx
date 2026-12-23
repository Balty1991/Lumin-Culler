import { batteryOkForFullRead } from './SampleFlow';
import { useMemo, useState } from 'react';
import { intlTag } from '../i18n';
import { readFreeCleanupStatus } from './freeCleanupStatus';
import { sampleOnlyLibrary, useStore } from '../state/store';
import { useLxPhotos } from './useLxPhotos';
import { useTr } from './context';
import { formatBytes } from '../core/freedSpace';
import { seriesExtras } from './LumiFeed';
import { CleanupCard } from './Cleanup';
import { Housekeeping } from './Housekeeping';
import { BlurryClean } from './BlurryClean';
import { VideoCleanup } from './VideoCleanup';
import { FreedCard } from './TwinParts';
import { WeeklyClean } from './WeeklyClean';
import { RecentlyTrashed } from './RecentlyTrashed';
import { FolderClean } from './FolderClean';
import { BurstTidy } from './BurstTidy';
import { PageIntro } from './PageHead';
import { autopilotKeeps } from '../state/batchOps';
import { TrustReport } from './TrustReport';
import { useLx } from './lxStore';
import { readerStarted, startFullRead } from './galleryReader';
import { isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';

/**
 * lumin/CleanScreen.tsx
 * Fila „Curățenie”: promisiunea din titlul aplicației are locul ei. Sus, cât se
 * poate elibera acum (poze în plus din serii + cele puse la „Nu azi”), apoi
 * uneltele care existau deja, adunate: serii, coș, capturi vechi, video.
 * Nimic nu se șterge de aici fără confirmarea omului; totul trece prin coșul galeriei.
 * Redesign C+D (etapa 0): totalul e placa mare de accent, Housekeeping și
 * Pozele neclare sunt plăci imediat sub ea, restul uneltelor rămân listă mai
 * jos. Doar ordinea și prezentarea s-au schimbat.
 */
export function CleanScreen() {
  const tr = useTr();
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const premiumLocked = useStore(s => s.premiumLocked);
  // Curățenia gratuită a lunii, vizibilă unde se folosește (val 9, Y1-7) — aceleași texte ca în Setări.
  const [freeCleanup] = useState(() => readFreeCleanupStatus());
  const sum = useMemo(() => {
    const series = seriesExtras(photos);
    // Doar ce pleacă de fapt: familia scoasă de AI rămâne la o ștergere în bloc (autopilotKeeps),
    // ca în cardul de mai jos. Găsit la QA: cifra de sus număra și pozele pe care butonul le ocolea.
    const rejected = photos.filter(p => !p.aside && p.status === 'rejected' && p.mediaUri && autopilotKeeps(p) === null);
    const ids = new Set([...series.extras.filter(p => autopilotKeeps(p) === null), ...rejected].map(p => p.id));
    const bytes = photos.filter(p => ids.has(p.id)).reduce((s, p) => s + (p.sizeBytes ?? 0), 0);
    // Serii cu mai multe poze încă păstrate: nu se șterg de aici, dar nici galeria nu e „curată”.
    const tidyGroups = new Map<string, number>();
    for (const p of photos) if (p.groupId && !p.aside && p.status !== 'rejected') tidyGroups.set(p.groupId, (tidyGroups.get(p.groupId) ?? 0) + 1);
    const tidy = [...tidyGroups.values()].some(n => n >= 2);
    // „Galeria e curată” doar când chiar nu e nimic la „Nu păstrez” (nici măcar ce nu se poate șterge de aici).
    const anyRejected = photos.some(p => !p.aside && p.status === 'rejected');
    return { series, rejected, count: ids.size, bytes, tidy, anyRejected };
  }, [photos]);
  // O singură listă fără „deoparte”, cu identitate stabilă între randări: cele două carduri
  // de dedesubt primesc ACELAȘI tablou (înainte, fiecare filtrare din JSX făcea un tablou
  // nou la fiecare randare, iar memorările din carduri porneau de la zero de fiecare dată).
  const visible = useMemo(() => photos.filter(p => !p.aside), [photos]);
  // Nimic de șters, dar sunt poze nehotărâte: ecranul rămânea gol (o singură poză respinsă ascundea placa).
  const waiting = useMemo(() => visible.filter(p => p.status === 'review' || p.status === 'pending' || p.status === 'candidate'), [visible]);
  // Galeria necitită sau în citire: „Galeria e curată” ar fi o minciună — n-am căutat încă
  // (Muse val 2, S5-1). Pe web, fără galerie nativă, placa rămâne ca înainte.
  const reader = useLx(s => s.reader);
  const setTab = useLx(s => s.setTab);
  const importing = useStore(s => !!s.progress && s.progress.phase !== 'finalizat');
  const sampleOnly = isNativeMediaLibraryAvailable() && sampleOnlyLibrary();
  const notRead = isNativeMediaLibraryAvailable() && (!!reader || importing || (photos.length === 0 && !readerStarted()));

  // Pastila plăcii mari: ecranul nu are o acțiune unică „începe curățenia"
  // (totalul de sus adună poze din mai multe unelte, fiecare cu confirmarea
  // ei), deci butonul derulează la prima unealtă — nu șterge nimic singur.
  const scrollToTools = () => {
    document.getElementById('rc-clean-tools')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="lx-screen lx-clean">
      <header className="lx-head"><h1 className="lx-title">{tr('lx.clean.title')}</h1></header>
      {/* Redesign C: fraza de sub titlu stă doar cât galeria e curată (atunci ecranul e gol și ea explică ce face). */}
      {sum.count === 0 && <PageIntro textKey="lx.page.clean.sub" />}
      {/* Redesign C+D, etapa 0 (P4): totalul eliberabil e placa mare de accent
          (.rc-tile.span.accent), cu aceleași cifre și texte ca vechiul hero.
          Pastila apare doar când e ceva de curățat și derulează la unelte. */}
      {notRead && sum.count === 0 ? (
        <div className="rc-tiles">
          <div className="rc-tile span">
            <span className="rc-num">{tr('lx.clean.notRead')}</span>
            <span className="rc-sub">{tr('lx.clean.notReadSub')}</span>
            <button type="button" className="rc-pill" onClick={() => setTab('today')}>{tr('lx.clean.seeReading')}</button>
          </div>
        </div>
      ) : sum.count === 0 && waiting.length > 0 ? (
        <div className="rc-tiles">
          <div className="rc-tile span rc-tile-free">
            <span className="rc-num">{tr('lx.story.waiting.title', { count: waiting.length })}</span>
            <span className="rc-sub">{tr('lx.story.waiting.sub')}</span>
            <button type="button" className="rc-pill" onClick={() => useLx.getState().openSort(waiting.map(p => p.id), tr('lx.story.waiting.badge'))}>{tr('lx.story.waiting.cta')}</button>
          </div>
        </div>
      ) : (sum.count > 0 || (!sum.tidy && !sum.anyRejected)) && (
        <div className="rc-tiles">
          {/* Cireașa doar când e ceva de făcut; „Galeria e curată” e o placă liniștită. */}
          <div className={sum.count > 0 ? 'rc-tile span rc-tile-free' : 'rc-tile span rc-tile-calm'}>
            {sum.count > 0 ? (
              <>
                <span className="rc-lab">{tr('lx.clean.heroEyebrow')}</span>
                <span className="rc-num">{sum.bytes > 0 ? formatBytes(sum.bytes, locale) : tr('lx.clean.heroCount', { count: sum.count })}</span>
                <span className="rc-sub">{tr('lx.clean.heroSub', { count: sum.count })}</span>
                {/* După prima privire, cifra spune pe ce e calculată, iar pasul principal e citirea
                    întreagă (Muse val 17, D8): altfel „38 MB” părea tot ce găsește aplicația. */}
                {sampleOnly && <span className="rc-sub">{tr('lx.clean.sampleBase', { count: visible.length })}</span>}
                {sampleOnly
                  ? <button type="button" className="rc-pill" onClick={() => void (async () => { if (!(await batteryOkForFullRead())) return; useLx.getState().setSampleResult(null); useLx.getState().setWorkMode(true); void startFullRead(); })()}>{tr('lx.sample.fullPlain')}</button>
                  : <button type="button" className="rc-pill" onClick={scrollToTools}>{tr('lx.clean.start')}</button>}
              </>
            ) : (
              <>
                <span className="rc-num">{tr('lx.clean.heroClean')}</span>
                <span className="rc-sub">{tr('lx.clean.heroCleanSub')}</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Ordinea, de la ce faci acum la ce cauți rar (raportat cu captură: „aici am un haos”,
          opt carduri și o listă de dosare cât jumătate de ecran):
          1) ce a găsit AI-ul și poți curăța acum; 2) ritualurile; 3) pe dosare și clipuri,
          strânse; 4) coșul, istoricul și siguranța, strânse la final. */}
      {premiumLocked && (
        <p className="lx-hint lx-free-cleanup">
          {freeCleanup.state === 'used'
            ? tr('lx.settings.freeCleanupUsed', { date: freeCleanup.refreshOn.toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long', year: 'numeric' }) })
            : tr('lx.settings.freeCleanupAvailable')}
        </p>
      )}
      <Housekeeping />
      <CleanupCard photos={visible} />
      <BurstTidy photos={visible} />
      {/* Pozele neclare, unealtă separată (val 4): prag conservator, propune — nu șterge singură. */}
      <BlurryClean />
      <WeeklyClean daily />
      <WeeklyClean />
      <FolderClean />
      <VideoCleanup />
      <details className="lx-section lx-folders-box lx-clean-more">
        <summary className="lx-folders-sum">
          <b>{tr('lx.clean.moreTitle')}</b>
          <span>{tr('lx.clean.moreSub')}</span>
        </summary>
        <RecentlyTrashed />
        <FreedCard />
        {/* Dovezile, lângă „Cum se șterge”: ce a făcut AI-ul și cum te-a protejat (trustReport.ts). */}
        <TrustReport />
        {/* Cum se șterge, spus o dată, simplu (cerut: „ce se întâmplă cu pozele copiilor?”). */}
        <details className="lx-clean-how rc-disclose">
          <summary><b>{tr('lx.clean.how.title')}</b></summary>
          <ol>
            <li>{tr('lx.clean.how.step1')}</li>
            <li>{tr('lx.clean.how.step2')}</li>
            <li>{tr('lx.clean.how.step3')}</li>
          </ol>
        </details>
      </details>
    </div>
  );
}
