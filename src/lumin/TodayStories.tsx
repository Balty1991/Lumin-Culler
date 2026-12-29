import { useContext, useMemo } from 'react';
import { useStore } from '../state/store';
import { PaneActive, useLxPhotos } from './useLxPhotos';
import { useLx } from './lxStore';
import { useTr } from './context';
import { Thumb } from './Thumb';
import { dayLabel } from './format';
import { photoTime } from './days';
import { pickStory } from './storyMotion';
import { MIN_STORY_PHOTOS } from './storyVideo';
import { buildStories, type Story } from './stories';
import { readRitualDays } from '../core/ritualStreak';
import { startOfDay } from '../core/todayDigest';

/**
 * lumin/TodayStories.tsx
 * Poveștile făcute din ce știe aplicația (stories.ts). Până la 3.8 ocupau tot ecranul Azi, câte
 * una, pe rând: omul vedea șapte lucruri pe rând și nu știa care e al lui de făcut. Acum ziua
 * are eroul ei (TodayHero), amintirea și anul au rândurile lor, iar restul stau aici, într-o
 * bandă de atins din „Mai multe”.
 */
export function useStories(): Story[] {
  const photos = useLxPhotos();
  // Ritualul de azi dispare după ce l-ai terminat: recitim când se închide sortarea. Doar răspunsul contează:
  // o sortare deschisă și închisă, singură, nu mai reface poveștile din toată galeria.
  const active = useContext(PaneActive);
  const sorting = useLx(s => !!s.sortIds) && active;
  const done = useMemo(() => { void active; return !sorting && readRitualDays().some(d => startOfDay(d) === startOfDay(Date.now())); }, [sorting, active]);
  return useMemo(() => buildStories(photos, Date.now(), done), [photos, done]);
}

export function StoryStrip({ stories }: { stories: readonly Story[] }) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  // Ziua de azi e deja sus, iar anul și amintirea au rândul lor.
  const list = stories.filter(s => s.kind !== 'today' && s.kind !== 'day' && s.kind !== 'year' && s.kind !== 'memory');
  if (!list.length) return null;
  const label = (s: Story): [string, string] => {
    const count = s.photos.length;
    // Data pozei doar când toate sunt din ziua aceea: „20 noiembrie · 3 poze de văzut” se citea
    // „3 din ziua aceea” (găsit la QA: era una).
    const day = dayLabel(startOfDay(photoTime(s.cover)), locale, 'short');
    switch (s.kind) {
      case 'waiting': return [tr('lx.story.waiting.badge'), tr('lx.story.waiting.title', { count })];
      case 'series': return [tr('lx.story.series.badge'), tr('lx.story.series.title', { count })];
      case 'person': return [tr('lx.story.person.badge'), `${s.person ?? ''} · ${tr('lx.story.count', { count })}`];
      case 'best': return [tr(s.recent ? 'lx.hero.weekBest' : 'lx.hero.fromGallery'), tr('lx.story.count', { count })];
      case 'forgotten': return [tr('lx.story.forgotten.badge'), tr('lx.story.forgotten.sub')];
      default: return [day, tr('lx.story.count', { count })];
    }
  };
  const open = (s: Story) => {
    const ids = s.photos.map(p => p.id);
    if (s.kind === 'waiting') useLx.getState().openSort(ids, tr('lx.story.waiting.title', { count: ids.length }));
    else if (s.kind === 'series') useLx.getState().openSort(ids, tr('lx.story.series.badge'));
    else if (ids.length >= MIN_STORY_PHOTOS) useLx.getState().openStory({ ids, title: s.kind === 'person' && s.person ? s.person : label(s)[0], sub: tr('lx.story.count', { count: Math.min(ids.length, pickStory(s.photos, s.cover.id).length) }), first: s.cover.id });
    else useLx.getState().openViewer(ids, 0);
  };
  return (
    <section className="lx-section">
      <div className="lx-section-head"><h2>{tr('v38.azi.stories')}</h2></div>
      <div className="v38-stories">
        {list.map(s => {
          const [title, sub] = label(s);
          return (
            <button key={s.id} className="v38-story" onClick={() => open(s)}>
              <span className="v38-story-pic"><Thumb id={s.cover.id} lqip={s.cover.lqip} edits={s.cover.edits} sharp /></span>
              <b>{title}</b>
              <span>{sub}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
