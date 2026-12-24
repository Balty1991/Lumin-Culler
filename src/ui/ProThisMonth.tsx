import '../lumin/v38-pro.css';
import { useMemo } from 'react';
import { hasProUse, readProUse, type ProUse } from '../core/proUse';
import { monthBounds } from '../core/proMonth';
import { intlTag, plural, t } from '../i18n';
import { albumMonth, openMonthAlbum } from '../lumin/pilotUi';
import { useLxPhotos } from '../lumin/useLxPhotos';
import { useStore } from '../state/store';

/**
 * ui/ProThisMonth.tsx
 * „Pro luna asta”: doar fapte din abonament (core/proUse.ts), numărate când s-au întâmplat. Pilotul gratuit,
 * spațiul total și acordul cu omul nu apar aici: le are oricine, deci nu sunt o dovadă pentru cine plătește.
 */
export interface ProMonthData { use: ProUse; lastMonth: boolean }

/** În primele 7 zile, luna trecută întreagă (luna nouă abia a început); dacă a fost goală, luna asta. */
const LAST_MONTH_DAYS = 7;
export function proMonthData(now: number): ProMonthData {
  if (new Date(now).getDate() <= LAST_MONTH_DAYS) {
    const use = readProUse(monthBounds(now).start - 1);
    if (hasProUse(use)) return { use, lastMonth: true };
  }
  return { use: readProUse(now), lastMonth: false };
}

export function ProThisMonth({ variant }: { variant: 'today' | 'panel' | 'brain' }) {
  const premiumLocked = useStore(s => s.premiumLocked);
  if (premiumLocked) return null;
  const now = Date.now();
  return <ProThisMonthView variant={variant} data={proMonthData(now)} now={now} />;
}

export function ProThisMonthView({ variant, data, now }: { variant: 'today' | 'panel' | 'brain'; data: ProMonthData; now: number }) {
  const locale = useStore(s => s.locale);
  const photos = useLxPhotos();
  const tr = (key: string, params?: Record<string, string | number>) => t(locale, key, params);
  const { use } = data;
  const month = useMemo(() => (variant === 'panel' ? albumMonth(photos, now) : null), [variant, photos, now]);
  const n = (v: number) => v.toLocaleString(intlTag(locale));
  // Fiecare rând e o faptă numărată. Fără fapte, fără rând.
  const pro: { num: string; label: string }[] = [];
  if (use.decided) pro.push({ num: n(use.decided), label: tr(plural(use.decided, 'v39.pro.month.decided.one', 'v39.pro.month.decided.other'), { count: use.decided }) });
  if (use.cleanups) pro.push({ num: n(use.cleanedPhotos), label: tr(plural(use.cleanups, 'v38.pro.month.clean.one', 'v38.pro.month.clean.other'), { count: use.cleanups }) });
  if (use.creations) pro.push({ num: n(use.creations), label: tr(plural(use.creations, 'v38.pro.month.creations.one', 'v38.pro.month.creations.other'), { count: use.creations }) });
  if (use.monthAlbums) pro.push({ num: n(use.monthAlbums), label: tr(plural(use.monthAlbums, 'v39.album.pro.one', 'v39.album.pro.other'), { count: use.monthAlbums }) });
  if (use.albums) pro.push({ num: n(use.albums), label: tr(plural(use.albums, 'v38.pro.month.albums.one', 'v38.pro.month.albums.other'), { count: use.albums }) });
  if (!pro.length) {
    if (variant !== 'panel') return null;
    // Încă nimic de numărat (sau galeria e curată): ce te așteaptă acum, nu „revino”.
    const name = month && new Intl.DateTimeFormat(intlTag(locale), { month: 'long' }).format(month.at);
    return (
      <section className="v38p-month">
        <span className="pro-month-title">{name ? tr('v39.pro.month.album', { month: name }) : tr('v39.pro.month.noAlbum')}</span>
        <p className="v38p-note">{name ? tr('v39.pro.month.albumSub', { count: month.photos.length }) : tr('v39.pro.month.noAlbumSub')}</p>
        {name && <button className="v38p-second" onClick={() => { useStore.getState().setPremiumOpen(false); openMonthAlbum(photos, now); }}>{tr('v39.pro.month.open')}</button>}
      </section>
    );
  }
  const name = new Intl.DateTimeFormat(intlTag(locale), { month: 'long', year: 'numeric' }).format(data.lastMonth ? monthBounds(now).start - 1 : now);
  const title = tr(data.lastMonth ? 'premium.month.lastTitle' : 'premium.month.title', { month: name });
  return (
    <section className="v38p-month" aria-label={title}>
      <span className="pro-month-title">{title}</span>
      <div className="v38p-month-pro">{pro.map(r => <div key={r.label}><b>{r.num}</b><span>{r.label}</span></div>)}</div>
    </section>
  );
}
