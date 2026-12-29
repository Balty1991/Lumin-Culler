import { canCopyAlbumOnDevice, copyAlbumToPictures, phoneAlbumsBlocked } from '../core/albumExport';
import { useStore, type PhotoView } from '../state/store';
import { t } from '../i18n';
import { monthLabel } from './format';
import { photoTime } from './days';

/**
 * lumin/phoneAlbums.ts
 * Ordonarea galeriei telefonului: pozele păstrate se COPIAZĂ în albume reale,
 * Pictures/Cherrypic/<album>, vizibile în orice galerie (și în Google Photos).
 * Originalele nu se mută. Ce s-a copiat o dată nu se mai copiază a doua oară.
 */
const DONE_KEY = 'lumin-phone-albums';

function readDone(): Record<string, string[]> {
  try { return JSON.parse(localStorage.getItem(DONE_KEY) ?? '{}'); } catch { return {}; }
}
function writeDone(v: Record<string, string[]>): void {
  try { localStorage.setItem(DONE_KEY, JSON.stringify(v)); } catch { /* fără stocare */ }
}

export const canMakePhoneAlbums = canCopyAlbumOnDevice;

/** Pe Android 8–9 nu se pot face albume în galerie: omul află de ce și ce poate face în loc. */
async function blockedHere(quiet: boolean): Promise<boolean> {
  if (!await phoneAlbumsBlocked()) return false;
  const st = useStore.getState();
  if (!quiet) st.setNotice(t(st.locale, 'v41.phone.old', { copy: t(st.locale, 'v39.copy.title') }));
  return true;
}

export async function copyToPhoneAlbum(album: string, photos: readonly PhotoView[], quiet = false): Promise<number> {
  if (await blockedHere(quiet)) return 0;
  return copyInto(album, photos, quiet);
}

async function copyInto(album: string, photos: readonly PhotoView[], quiet: boolean): Promise<number> {
  const done = readDone();
  const already = new Set(done[album] ?? []);
  const todo = photos.filter(p => p.mediaUri && !already.has(p.id));
  const locale = useStore.getState().locale;
  if (!todo.length) {
    if (!quiet) useStore.getState().setNotice(t(locale, 'lx.phone.nothing', { album }));
    return 0;
  }
  if (!quiet) useStore.getState().setNotice(t(locale, 'lx.phone.copying', { count: todo.length, album }));
  const r = await copyAlbumToPictures(album, todo.map(p => ({ uri: p.mediaUri!, name: p.fileName })));
  // Doar ce s-a copiat chiar: o poză sărită (spațiu puțin, card scos) se încearcă din nou data viitoare.
  const failed = new Set(r.failed ?? (r.copied ? [] : todo.keys()));
  done[album] = [...already, ...todo.filter((_, i) => !failed.has(i)).map(p => p.id)];
  writeDone(done);
  if (!quiet) useStore.getState().setNotice(r.copied ? t(locale, 'lx.phone.copied', { count: r.copied, album }) : t(locale, 'lx.magic.failed'));
  return r.copied;
}

/**
 * „Ține albumele pe oameni la zi”: după fiecare sortare, pozele păstrate noi ale
 * oamenilor numiți se copiază singure în albumul lor din galeria telefonului.
 */
const AUTO_KEY = 'lumin-phone-albums-auto';
export function peopleAlbumsAuto(): boolean {
  try { return localStorage.getItem(AUTO_KEY) === '1'; } catch { return false; }
}
export function setPeopleAlbumsAuto(on: boolean): void {
  try { localStorage.setItem(AUTO_KEY, on ? '1' : '0'); } catch { /* fără stocare */ }
}
export async function syncPeopleAlbums(): Promise<number> {
  if (!peopleAlbumsAuto() || !canMakePhoneAlbums()) return 0;
  return organizeKeptByPeople(true);
}

/** Toate pozele păstrate, câte un album pe lună: „Lumin · Octombrie 2026”. */
export async function organizeKeptByMonth(): Promise<number> {
  if (await blockedHere(false)) return 0;
  const { photos, locale } = useStore.getState();
  const byMonth = new Map<string, PhotoView[]>();
  for (const p of photos) {
    if (p.status !== 'selected' || p.aside) continue;
    const d = new Date(photoTime(p));
    const name = monthLabel(new Date(d.getFullYear(), d.getMonth(), 1).getTime(), locale);
    const list = byMonth.get(name) ?? [];
    list.push(p);
    byMonth.set(name, list);
  }
  let total = 0;
  for (const [name, list] of byMonth) total += await copyInto(name, list, false);
  useStore.getState().setNotice(t(locale, 'lx.phone.organized', { count: total, albums: byMonth.size }));
  return total;
}

/** Câte un album pe om, cu pozele păstrate în care apare: „Ina”, „Alin”. */
export async function organizeKeptByPeople(quiet = false): Promise<number> {
  if (await blockedHere(quiet)) return 0;
  const { photos, locale } = useStore.getState();
  const byPerson = new Map<string, PhotoView[]>();
  for (const p of photos) {
    if (p.status !== 'selected' || p.aside) continue;
    for (const n of p.personNames) {
      const list = byPerson.get(n) ?? [];
      list.push(p);
      byPerson.set(n, list);
    }
  }
  let total = 0;
  for (const [name, list] of byPerson) total += await copyInto(name, list, quiet);
  if (!quiet || total) useStore.getState().setNotice(t(locale, 'lx.phone.organized', { count: total, albums: byPerson.size }));
  return total;
}
