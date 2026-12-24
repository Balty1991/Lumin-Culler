import type { AlbumRecord } from '../core/db';
import { intlTag } from '../i18n';
import type { PhotoView } from '../state/store';
import type { PageSpec } from './albumPage';
import type { Birthday } from './birthdays';
import { capitalizeFirst } from './format';
import { monthBack, monthId, monthRange, type ViewPage } from './monthAlbum';

/**
 * lumin/monthAlbumText.ts
 * Cuvintele albumului: titlul, rândurile propuse și ce scrie pe fiecare pagină. Un rând se propune doar din
 * ce se știe sigur: data aparatului, numele puse de om, ziua de naștere scrisă de el, premierele la care a
 * spus „Da” și cuvintele lui din Povestea copilului. Logică pură, testată.
 */
type Tr = (key: string, params?: Record<string, string | number>) => string;

const at = (p: PhotoView) => p.capturedAt ?? p.importedAt;
const nameOf = (id: string, locale: string, year = true) => capitalizeFirst(new Date(monthRange(id)[0]).toLocaleDateString(intlTag(locale), { month: 'long', ...(year ? { year: 'numeric' } : {}) }));

/** „Decembrie 2026”; două luni: „Noiembrie – decembrie 2026”; trei luni care fac un anotimp: „Toamna 2026”. */
export function spanTitle(id: string, from: string | undefined, locale: string): string {
  if (!from || from === id) return nameOf(id, locale);
  const [y, m] = id.split('-').map(Number), ro = locale === 'ro';
  if (from === monthBack(id, 2) && m % 3 === 2) {
    const season = (ro ? ['Iarna', 'Primăvara', 'Vara', 'Toamna'] : ['Winter', 'Spring', 'Summer', 'Autumn'])[(m - 2) / 3];
    return m === 2 ? `${season} ${y - 1}–${y}` : `${season} ${y}`;
  }
  const same = from.slice(0, 4) === id.slice(0, 4), last = nameOf(id, locale);
  return `${nameOf(from, locale, !same)} – ${ro ? last.charAt(0).toLowerCase() + last.slice(1) : last}`;
}

/** „1–24 decembrie”. formatRange lipsește din WebView-urile foarte vechi: atunci, prima zi. */
export function dayRange(photos: readonly PhotoView[], locale: string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' }): string {
  const times = photos.map(at), a = Math.min(...times), b = Math.max(...times);
  const f = new Intl.DateTimeFormat(intlTag(locale), o) as Intl.DateTimeFormat & { formatRange: (a: number, b: number) => string };
  if (new Date(a).toDateString() === new Date(b).toDateString()) return f.format(a);
  try { return f.formatRange(a, b); } catch { return f.format(a); }
}

/** „Mia, Luca și Ana” (ListFormat lipsește din tipurile vechi și din WebView-urile foarte vechi). */
function joined(names: readonly string[], locale: string): string {
  type List = new (tag: string, o: { type: string }) => { format(l: readonly string[]): string };
  try { return new (Intl as unknown as { ListFormat: List }).ListFormat(intlTag(locale), { type: 'conjunction' }).format(names); } catch { return names.join(', '); }
}

export interface AlbumFacts {
  birthdays: Record<string, Birthday>;
  /** Premierele confirmate de om: poza → ce a fost prima dată și al cui. */
  firsts: Map<string, { key: string; name: string }>;
  /** Ce a scris omul la „Întrebarea lunii”, pe lună. */
  said: { name: string; month: string; line: string }[];
}

/** Sărbători cu dată fixă: un fapt din calendar, nu ceva ghicit din poză. */
const FEASTS: Record<string, string> = { '12-24': 'eve', '12-25': 'xmas', '12-31': 'nye', '1-1': 'newyear' };

/** Rândul propus pentru o pagină, sau null când nu e nimic sigur de spus. */
export function suggestLine(photos: readonly PhotoView[], facts: AlbumFacts, locale: string, tr: Tr, taken: ReadonlySet<string> = new Set()): string | null {
  if (!photos.length || photos.some(p => p.capturedAt === undefined || p.capturedAtExact === false)) return null;
  const free = (s: string | null | undefined) => (s && !taken.has(s) ? s : null);
  const count = new Map<string, number>();
  for (const p of photos) for (const n of new Set(p.personNames)) count.set(n, (count.get(n) ?? 0) + 1);
  // Pe toate pozele paginii, sau cel puțin pe jumătate din ele: altfel numele n-ar fi al paginii.
  const names = [...count].filter(([, k]) => k * 2 >= photos.length).sort((a, b) => b[1] - a[1]).map(([n]) => n).slice(0, 3);
  const said = facts.said.find(s => count.has(s.name) && photos.some(p => p.personNames.includes(s.name) && monthId(p.capturedAt!) === s.month) && !taken.has(s.line));
  for (const p of photos) {
    const f = facts.firsts.get(p.id);
    const line = f && free(tr('v40.album.line.first', { first: tr(`lx.firsts.k.${f.key}`), name: f.name }));
    if (line) return line;
  }
  for (const n of count.keys()) {
    const b = facts.birthdays[n];
    const p = b && photos.find(x => x.personNames.includes(n) && new Date(x.capturedAt!).getMonth() + 1 === b.month && new Date(x.capturedAt!).getDate() === b.day);
    if (!p) continue;
    const turns = b.year ? new Date(p.capturedAt!).getFullYear() - b.year : 0;
    const line = free(turns > 0 ? tr(turns === 1 ? 'v40.album.line.turns.one' : 'v40.album.line.turns', { name: n, count: turns }) : tr('v40.album.line.birthday', { name: n }));
    if (line) return line;
  }
  if (said) return said.line;
  const days = new Set(photos.map(p => { const d = new Date(p.capturedAt!); return `${d.getMonth() + 1}-${d.getDate()}`; }));
  const feast = days.size === 1 ? FEASTS[[...days][0]] : undefined;
  let who = '';
  if (names.length) who = joined(names, locale);
  if (feast) return free(who ? `${tr(`v40.album.line.${feast}`)}. ${who}` : tr(`v40.album.line.${feast}`)) ?? null;
  const when = dayRange(photos, locale, days.size === 1 && !who ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long' });
  return free(who ? `${who}, ${when}` : capitalizeFirst(when));
}

/** Propunerile pentru toate paginile fără rând, fără două la fel. Cheia e pagina din înregistrare. */
export function suggestLines(view: readonly ViewPage[], facts: AlbumFacts, locale: string, tr: Tr): Map<number, string> {
  const out = new Map<number, string>(), taken = new Set(view.map(p => p.line?.trim()).filter((x): x is string => !!x));
  for (const p of view.slice(1)) {
    if (p.line?.trim()) continue;
    const s = suggestLine(p.photos, facts, locale, tr, taken);
    if (s) { out.set(p.src, s); taken.add(s); }
  }
  return out;
}

export interface SheetPlan { key: string | number; photos: PhotoView[]; spec: PageSpec }
/** Ce se desenează pe fiecare pagină; aceleași foi pe ecran, în PDF și în „asta primesc”. */
export function albumSheets(rec: Pick<AlbumRecord, 'id' | 'from' | 'title' | 'cover'>, view: readonly ViewPage[], locale: string, tr: Tr): SheetPlan[] {
  const title = rec.title.trim() || spanTitle(rec.id, rec.from, locale), all = view.flatMap(p => p.photos);
  return view.map((p, i): SheetPlan => {
    if (i === 0) return { key: p.src, photos: p.photos, spec: { kind: 'cover', title, sub: tr('v39.album.cover.sub', { count: all.length, range: dayRange(all, locale) }), line: p.line, cover: rec.cover } };
    const wide = p.look === 'spread' && p.photos.length === 1;
    const spec: PageSpec = { kind: 'page', line: p.line, number: i + 1, foot: title };
    if (wide) spec.wide = true;
    // Prima pagină prinde ochiul (poza până la margine), ultima se stinge în alb; între ele, pe rând.
    else if (p.photos.length === 1) spec.look = i === 1 ? 'full' : i === view.length - 1 || i % 2 ? 'breath' : 'full';
    return { key: p.src, photos: p.photos, spec };
  });
}

/** Nume de fișier omenesc. Foaia de trimitere din Android citește felul fișierului din nume, deci fără semne care o încurcă. */
export function humanFile(name: string, ext: string): string {
  return `${name.replace(/[^\p{L}\p{N} .,()–-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Cherrypic'}.${ext}`;
}
