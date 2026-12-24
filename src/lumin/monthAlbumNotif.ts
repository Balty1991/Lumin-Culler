import { Capacitor, registerPlugin } from '@capacitor/core';
import { db } from '../core/db';
import { checkNotificationAccess } from '../core/nativeNotifications';
import { intlTag, plural, t } from '../i18n';
import { useStore } from '../state/store';
import { capitalizeFirst } from './format';

/**
 * lumin/monthAlbumNotif.ts
 * „Decembrie e gata”: o notificare pe lună, pe 1 la 19:00, doar dacă albumul lunii are destule poze și
 * omul a dat voie la notificări. Ziua ocupată (o capsulă, o amintire) o trece pe 2: MonthAlbumReceiver.kt.
 * Se cheamă la pornire și când se schimbă albumul; Android pierde alarma la repornirea telefonului.
 */
interface MonthApi {
  scheduleMonthAlbum(o: { at: number; title: string; body: string; id: string; channelName: string }): Promise<void>;
  cancelMonthAlbum(): Promise<void>;
}
const Native = registerPlugin<MonthApi>('Notifications');

export const MONTH_ALBUM_MIN = 6;
const HOUR = 19;

/** Când se anunță albumul „2026-12”: pe `day` a lunii următoare, la 19:00. `null` = nu e o lună. */
export function monthAlbumTime(id: string, day = 1): number | null {
  const m = /^(\d{4})-(\d{2})$/.exec(id);
  if (!m || +m[2] < 1 || +m[2] > 12) return null;
  return new Date(+m[1], +m[2], day, HOUR).getTime();
}

/** Luna al cărei album urmează să fie anunțat: pe 1, până la 19:00, tot cea care tocmai s-a încheiat. */
export function monthAlbumDue(now = Date.now()): string {
  const d = new Date(now);
  if (d.getDate() === 1 && d.getHours() < HOUR) d.setDate(0);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export type MonthAlbumPlan = { do: 'schedule'; at: number } | { do: 'cancel' } | { do: 'nothing' };

/**
 * Ce e de făcut pentru albumul dat. Alt album decât cel care urmează nu atinge alarma pusă: pe 1 dimineața,
 * albumul gol al lunii noi nu are voie să anuleze „Decembrie e gata” din seara aceea.
 */
export function planMonthAlbum(album: { id: string; count: number } | null, seen: boolean, now = Date.now()): MonthAlbumPlan {
  if (!album) return { do: 'cancel' };
  const at = monthAlbumTime(album.id);
  if (at === null) return { do: 'nothing' };
  if (at > now) {
    if (album.id !== monthAlbumDue(now)) return { do: 'nothing' };
    return album.count >= MONTH_ALBUM_MIN ? { do: 'schedule', at } : { do: 'cancel' };
  }
  // Seara de 1 a trecut (telefon repornit, zi ocupată): mai rămâne ziua de 2, dacă omul n-a văzut albumul.
  const second = monthAlbumTime(album.id, 2)!;
  if (second <= now || album.count < MONTH_ALBUM_MIN) return { do: 'nothing' };
  return seen ? { do: 'cancel' } : { do: 'schedule', at: second };
}

/** Titlul și textul: „Decembrie e gata” / „12 poze alese din luna ta. Vezi albumul.” */
export function monthAlbumText(locale: Parameters<typeof t>[0], id: string, count: number, span?: string): { title: string; body: string } {
  const month = capitalizeFirst(new Date(+id.slice(0, 4), +id.slice(5, 7) - 1, 15).toLocaleDateString(intlTag(locale), { month: 'long' }));
  // Două luni la un loc: titlul lor, nu „{luna} e gata”.
  if (span) return { title: t(locale, 'v40.album.notif.span', { title: span }), body: t(locale, plural(count, 'v40.album.notif.span.body.one', 'v40.album.notif.span.body'), { count }) };
  return { title: t(locale, 'v39.notif.month.title', { month }), body: t(locale, plural(count, 'v39.notif.month.body.one', 'v39.notif.month.body'), { count }) };
}

/** `album`: albumul lunii `monthAlbumDue()`; `null` = nu există niciunul de anunțat. */
export async function syncMonthAlbumNotif(album: { id: string; count: number; span?: string } | null, now = Date.now()): Promise<void> {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('Notifications')) return;
  try {
    const seen = album ? !!(await db.albums.get(album.id).catch(() => undefined))?.seen : false;
    const plan = planMonthAlbum(album, seen, now);
    if (plan.do === 'cancel') { await Native.cancelMonthAlbum(); return; }
    if (plan.do !== 'schedule' || !album) return;
    if ((await checkNotificationAccess()) !== 'granted') return;
    const locale = useStore.getState().locale;
    await Native.scheduleMonthAlbum({ at: plan.at, id: album.id, channelName: t(locale, 'v39.notif.month.channel'), ...monthAlbumText(locale, album.id, album.count, album.span) });
  } catch { /* o versiune nativă mai veche: fără notificarea lunară */ }
}
