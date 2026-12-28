import { t } from '../i18n';
import { useStore } from '../state/store';
import { useLx } from './lxStore';
import { visiblePhotos } from './useLxPhotos';
import { weekOrder } from './weekOrder';

/**
 * lumin/openWeek.ts
 * Mesajul de duminică, atins: pozele săptămânii de care AI-ul întreabă. Cu aplicația închisă, acțiunea
 * vine înaintea pozelor (și a listei „Poze private”), deci așteaptă pornirea.
 */
export function openWeek(): void {
  useLx.getState().setTab('today');
  const open = () => {
    const week = weekOrder(visiblePhotos());
    if (week?.ask.length) useLx.getState().openSort(week.ask, t(useStore.getState().locale, 'v41.week.sort'));
  };
  if (useStore.getState().booted) { open(); return; }
  const stop = useStore.subscribe(s => { if (s.booted) { stop(); open(); } });
}
