import { useMemo } from 'react';
import { useStore } from '../state/store';
import { useLxPhotos } from './useLxPhotos';
import { useTr } from './context';
import { formatBytes } from '../core/freedSpace';
import { seriesExtras } from './LumiFeed';
import { CleanupCard } from './Cleanup';
import { Housekeeping } from './Housekeeping';
import { VideoCleanup } from './VideoCleanup';
import { FreedCard } from './TwinParts';
import { WeeklyClean } from './WeeklyClean';
import { RecentlyTrashed } from './RecentlyTrashed';
import { FolderClean } from './FolderClean';
import { BurstTidy } from './BurstTidy';
import { PageIntro } from './PageHead';
import { autopilotKeeps } from '../state/batchOps';
import { TrustReport } from './TrustReport';

/**
 * lumin/CleanScreen.tsx
 * Fila „Curățenie”: promisiunea din titlul aplicației are locul ei. Sus, cât se
 * poate elibera acum (poze în plus din serii + cele puse la „Nu azi”), apoi
 * uneltele care existau deja, adunate: serii, coș, capturi vechi, video.
 * Nimic nu se șterge de aici fără confirmarea omului; totul trece prin coșul galeriei.
 */
export function CleanScreen() {
  const tr = useTr();
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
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

  // Redesign v4 (schița r3): primul ecran e cifra + lista calmă a uneltelor;
  // fiecare rând derulează la unealta lui, care rămâne întreagă dedesubt.
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const INDEX: { id: string; label: string }[] = [
    { id: 'clean-weekly', label: tr('lx.clean.nav.weekly') },
    { id: 'clean-series', label: tr('lx.clean.nav.series') },
    { id: 'clean-folders', label: tr('lx.clean.nav.folders') },
    { id: 'clean-videos', label: tr('lx.clean.nav.videos') },
    { id: 'clean-trash', label: tr('lx.clean.nav.trash') },
    { id: 'clean-freed', label: tr('lx.clean.nav.freed') }
  ];

  return (
    <div className="lx-screen lx-clean">
      <header className="lx-head"><h1 className="lx-title">{tr('lx.clean.title')}</h1></header>
      <PageIntro textKey="lx.page.clean.sub" />
      {(sum.count > 0 || (!sum.tidy && !sum.anyRejected)) && <section className="lx-clean-hero">
        {sum.count > 0 && <span className="lx-eyebrow">{tr('lx.clean.heroEyebrow')}</span>}
        {sum.count > 0 ? (
          <>
            <b>{sum.bytes > 0 ? formatBytes(sum.bytes, locale) : tr('lx.clean.heroCount', { count: sum.count })}</b>
            <span>{tr('lx.clean.heroSub', { count: sum.count })}</span>
          </>
        ) : (
          <>
            <b>{tr('lx.clean.heroClean')}</b>
            <span>{tr('lx.clean.heroCleanSub')}</span>
          </>
        )}
      </section>}

      <nav className="lx-clean-index" aria-label={tr('lx.clean.title')}>
        {INDEX.map(r => (
          <button key={r.id} className="lx-card lx-navrow" onClick={() => go(r.id)}>
            <span>{r.label}</span><span className="lx-navrow-chev" aria-hidden="true">›</span>
          </button>
        ))}
        {sum.count > 0 && (
          <button className="lx-btn primary wide" onClick={() => go('clean-series')}>{tr('lx.clean.startBtn')}</button>
        )}
      </nav>

      <div id="clean-weekly" className="lx-clean-anchor">
        <WeeklyClean daily />
        <WeeklyClean />
      </div>
      <div id="clean-series" className="lx-clean-anchor">
        <BurstTidy photos={visible} />
        {/* Un singur card pentru serii (erau două, „79” și „85 în plus”, și nu se înțelegea
            diferența): BurstTidy arată fiecare serie cu ziua ei și alegi ce rămâne. */}
        <CleanupCard photos={visible} />
      </div>
      <div id="clean-folders" className="lx-clean-anchor">
        <FolderClean />
        <Housekeeping />
      </div>
      <div id="clean-videos" className="lx-clean-anchor">
        <VideoCleanup />
      </div>
      <div id="clean-trash" className="lx-clean-anchor">
        <RecentlyTrashed />
      </div>
      <div id="clean-freed" className="lx-clean-anchor">
        <FreedCard />
        {/* Dovezile, lângă „Cum se șterge”: ce a făcut AI-ul și cum te-a protejat (trustReport.ts). */}
        <TrustReport />
      </div>
      {/* Cum se șterge, spus o dată, simplu (cerut: „ce se întâmplă cu pozele copiilor?”). */}
      <section className="lx-clean-how">
        <b>{tr('lx.clean.how.title')}</b>
        <ol>
          <li>{tr('lx.clean.how.step1')}</li>
          <li>{tr('lx.clean.how.step2')}</li>
          <li>{tr('lx.clean.how.step3')}</li>
        </ol>
      </section>
    </div>
  );
}
