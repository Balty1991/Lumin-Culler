/**
 * core/bestCopy.ts
 * „Copia pozelor bune”: ce se copiază, unde ajunge fiecare poză, ce e deja acolo și cum se reia.
 *
 * Partea care hotărăște e pură; scrierea o face nativul (TreeCopy.kt), pe loturi mici. Evidența stă în
 * `db.safCopies` ([folder + poză], pending → done), dar folderul e cel care are dreptate: la fiecare
 * pornire îl citim, ca o reinstalare să nu copieze totul din nou și ca „copiat” să însemne „e acolo”.
 */
import type { SafCopyRecord } from './db';
import { isSensitiveDocument } from './documentShield';
import { hasLife, type LifeInput } from './life';
import { dayKeyFor } from './todayDigest';

export interface CopyPhoto extends LifeInput {
  id: string;
  fileName: string;
  status: string;
  mediaUri?: string;
  capturedAt?: number;
  capturedOffsetMin?: number;
  sizeBytes?: number;
  aside?: string;
  textCoverage?: number;
  copyOf?: string;
}

export interface CopyChoice<P> {
  /** Păstrate, cu fișierul lor în telefon. */
  photos: P[];
  /** Păstrate, dar documente: rămân doar pe telefon. */
  documents: number;
  /** Păstrate, dar fără legătură cu un fișier din telefon (importate prin selectorul vechi). */
  unreachable: number;
}

/** O poză cu oameni sau animale nu e „document”, oricât text ar fi pe tortul din ea. */
function isDocument(p: CopyPhoto): boolean {
  return p.aside === 'document' || (!hasLife(p) && isSensitiveDocument(p));
}

export function chooseForCopy<P extends CopyPhoto>(photos: readonly P[], privateIds: ReadonlySet<string>): CopyChoice<P> {
  const out: CopyChoice<P> = { photos: [], documents: 0, unreachable: 0 };
  for (const p of photos) {
    if (p.status !== 'selected' || privateIds.has(p.id)) continue;
    if (isDocument(p)) { out.documents++; continue; }
    // Copia corectată din Cherrypic e o editare, nu un fișier din telefon (ecranul spune că nu intră).
    if (!p.mediaUri) { if (!p.copyOf) out.unreachable++; continue; }
    out.photos.push(p);
  }
  return out;
}

// ── Căile ──

export interface CopyNames {
  /** Numele lunilor cu literă mare: „Ianuarie”…„Decembrie”. */
  months: readonly string[];
  /** Folderul pozelor fără dată. */
  noDate: string;
}

const ROOT = 'Cherrypic';
/** Folderul nostru în cel ales. Dacă omul a ales chiar „Cherrypic”, nu mai facem unul în el. */
export function copyRoot(chosenName: string): string {
  return chosenName.trim().toLowerCase() === ROOT.toLowerCase() ? '' : ROOT;
}

/** Luna unei poze, „2026/12”, în fusul în care a fost făcută; '' fără dată. */
export function monthKey(p: Pick<CopyPhoto, 'capturedAt' | 'capturedOffsetMin'>): string {
  if (p.capturedAt === undefined || !Number.isFinite(p.capturedAt) || p.capturedAt <= 0) return '';
  const d = new Date(dayKeyFor(p.capturedAt, p.capturedOffsetMin));
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function monthDir(key: string, names: CopyNames): string {
  return key ? `${key} ${names.months[Number(key.slice(5)) - 1]}` : names.noDate;
}

/** Numele fără semnele pe care un card FAT nu le primește, cu extensia păstrată. */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = (name.split(/[\\/]/).pop() ?? '').replace(/[:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+|[. ]+$/g, '').trim();
  if (!clean) return 'poza.jpg';
  const { stem, ext } = splitName(clean);
  return stem.slice(0, 70 - ext.length) + ext;
}

function splitName(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf('.');
  return dot > 0 && name.length - dot <= 6 ? { stem: name.slice(0, dot), ext: name.slice(dot) } : { stem: name, ext: '' };
}

/** „IMG (1).jpg” și „IMG.jpg” sunt același nume, dezambiguizat; literele mari nu contează pe FAT. */
function bareName(name: string): string {
  const { stem, ext } = splitName(name.toLowerCase());
  return stem.replace(/( \(\d+\))+$/, '') + ext;
}

// ── Ce e deja în folder ──

/** Un fișier din folder, cu calea față de folderul nostru: „2026/12 Decembrie/IMG.jpg”. `size` < 0 = necunoscută. */
export interface FolderFile { path: string; uri: string; size: number }

/** „2026/12 Decembrie/IMG.jpg” → „2026/12”: numele lunii poate fi scris în altă limbă. */
function pathMonth(path: string): string {
  return /^(\d{4}\/\d{2})(?!\d)/.exec(path)?.[1] ?? '';
}
const matchKey = (month: string, name: string, size: number) => `${month}|${bareName(name)}|${size}`;

export interface Reconciled {
  done: Set<string>;
  /** Evidența de scris: poze găsite în folder fără să le fi știut acolo. */
  found: SafCopyRecord[];
  /** Evidența de șters: scria „copiată”, dar în folder nu mai e. */
  lost: string[];
}

/**
 * Pune de acord evidența cu folderul. Întâi adresa ținută minte, apoi numele + mărimea + luna (după o
 * reinstalare). Fiecare fișier ține locul unei singure poze.
 */
export function reconcile(photos: readonly CopyPhoto[], records: readonly SafCopyRecord[], files: readonly FolderFile[], dest: string, now = Date.now()): Reconciled {
  const out: Reconciled = { done: new Set(), found: [], lost: [] };
  const byUri = new Map(files.map(f => [f.uri, f]));
  const taken = new Set<string>();
  const known = new Map(records.map(r => [r.photoId, r]));
  for (const r of records) {
    const f = r.state === 'done' && r.uri ? byUri.get(r.uri) : undefined;
    if (!f || (r.size !== undefined && f.size >= 0 && f.size !== r.size)) continue;
    taken.add(f.uri);
    out.done.add(r.photoId);
  }
  const free = new Map<string, FolderFile[]>();
  const byName = new Map<string, FolderFile[]>();
  const push = (m: Map<string, FolderFile[]>, k: string, f: FolderFile) => { const l = m.get(k); if (l) l.push(f); else m.set(k, [f]); };
  for (const f of files) {
    if (taken.has(f.uri)) continue;
    const name = f.path.slice(f.path.lastIndexOf('/') + 1), month = pathMonth(f.path);
    push(free, matchKey(month, name, f.size), f);
    push(byName, matchKey(month, name, -1), f);
  }
  const take = (list: FolderFile[] | undefined): FolderFile | undefined => {
    let f = list?.shift();
    while (f && taken.has(f.uri)) f = list!.shift();
    if (f) taken.add(f.uri);
    return f;
  };
  for (const p of photos) {
    if (out.done.has(p.id)) continue;
    const name = safeFileName(p.fileName), month = monthKey(p), rec = known.get(p.id);
    const size = rec?.size ?? p.sizeBytes;
    // Fără mărime (importuri vechi), numele ajunge doar pentru o poză pe care chiar o începusem: fișierele
    // neterminate sunt deja șterse, deci ce a rămas cu numele ei e întreg.
    const f = size !== undefined ? take(free.get(matchKey(month, name, size)))
      : rec ? take(byName.get(matchKey(month, name, -1))) : undefined;
    if (f) {
      out.done.add(p.id);
      out.found.push({ dest, photoId: p.id, uri: f.uri, size: f.size, state: 'done', at: now });
    } else if (rec?.state === 'done') out.lost.push(p.id);
  }
  return out;
}

// ── Planul ──

export interface CopyItem { photoId: string; source: string; dir: string; name: string; size: number }

/** Unde merge fiecare poză: lună după lună, de la cea mai nouă; numele duble primesc „(2)”. */
export function planCopy(photos: readonly CopyPhoto[], done: ReadonlySet<string>, files: readonly FolderFile[], root: string, names: CopyNames): CopyItem[] {
  const used = new Set<string>();
  // Luna care există deja în folder se refolosește, chiar dacă aplicația a trecut între timp pe altă limbă.
  const dirs = new Map<string, string>();
  for (const f of files) {
    used.add(f.path.toLowerCase());
    const month = pathMonth(f.path), cut = f.path.lastIndexOf('/');
    if (month && cut > 0 && !dirs.has(month)) dirs.set(month, f.path.slice(0, cut));
  }
  const todo = photos.filter(p => p.mediaUri && !done.has(p.id)).sort((a, b) => (b.capturedAt ?? 0) - (a.capturedAt ?? 0));
  return todo.map(p => {
    const key = monthKey(p);
    let dir = dirs.get(key);
    if (dir === undefined) { dir = monthDir(key, names); dirs.set(key, dir); }
    const { stem, ext } = splitName(safeFileName(p.fileName));
    let name = stem + ext;
    for (let n = 2; used.has(`${dir}/${name}`.toLowerCase()); n++) name = `${stem} (${n})${ext}`;
    used.add(`${dir}/${name}`.toLowerCase());
    return { photoId: p.id, source: p.mediaUri!, dir: root ? `${root}/${dir}` : dir, name, size: p.sizeBytes ?? 0 };
  });
}

// ── Pornirea ──

export type StopReason = 'cancelled' | 'gone' | 'permission' | 'readonly' | 'full' | 'failed';

export interface TreeState {
  ok: boolean;
  reason?: 'gone' | 'permission' | 'readonly';
  name: string;
  /** Numele cardului sau al stick-ului, dat de telefon. */
  label?: string;
  /** Folderul e în memoria telefonului, deci copia s-ar pierde odată cu el. */
  onPhone: boolean;
  free?: number;
  leftovers: string[];
}
export interface CopyResult { photoId: string; uri?: string; size?: number; error?: 'source' | 'write'; located?: boolean }
export interface TreeListing { found: boolean; dirs: { name: string; uri: string }[]; files: { name: string; uri: string; size: number }[] }

export interface CopyNative {
  checkTree(o: { treeUri: string }): Promise<TreeState>;
  copyToTree(o: { treeUri: string; items: { photoId: string; source: string; dir: string; name: string }[] }): Promise<{ results: CopyResult[]; stopped?: StopReason }>;
  listTree(o: { treeUri: string; path?: string; docUri?: string }): Promise<TreeListing>;
  deleteDocument(o: { uri: string }): Promise<{ deleted: boolean }>;
}
export interface CopyLedger {
  read(dest: string): Promise<SafCopyRecord[]>;
  put(rows: SafCopyRecord[]): Promise<void>;
  remove(keys: [string, string][]): Promise<void>;
}

export interface CopyProgress { done: number; total: number; bytes: number; bytesTotal: number }
export interface CopyOutcome {
  stopped: StopReason | null;
  /** Câte dintre pozele alese sunt acum în folder, verificate. */
  safe: number;
  /** Câte s-au copiat acum. */
  copied: number;
  /** Câte au mai rămas, din orice motiv. */
  left: number;
  /** Nu s-au putut citi de pe telefon (șterse sau mutate). */
  unreadable: number;
  /** Copiate fără locul din poză (lipsește permisiunea). */
  unlocated: number;
}

export const COPY_BATCH = 20;
const MAX_DEPTH = 3;

/** Tot ce e în folderul nostru: ani → luni → poze. Orice eșec aruncă: o listă pe jumătate ar copia dublu. */
export async function readFolder(native: CopyNative, treeUri: string, root: string): Promise<FolderFile[]> {
  const files: FolderFile[] = [];
  const walk = async (listing: TreeListing, prefix: string, depth: number): Promise<void> => {
    for (const f of listing.files) files.push({ path: prefix + f.name, uri: f.uri, size: f.size });
    if (depth >= MAX_DEPTH) return;
    for (const d of listing.dirs) await walk(await native.listTree({ treeUri, docUri: d.uri }), `${prefix}${d.name}/`, depth + 1);
  };
  await walk(await native.listTree({ treeUri, path: root }), '', 0);
  return files;
}

export interface CopyRun {
  treeUri: string;
  photos: readonly CopyPhoto[];
  names: CopyNames;
  native: CopyNative;
  ledger: CopyLedger;
  /** Citit înaintea fiecărui lot: omul a apăsat „Oprește”. */
  stopRequested: () => boolean;
  /** Poza mai are voie să plece? Între timp putea fi ascunsă cu PIN sau scoasă din „Păstrez”. */
  stillWanted?: (photoId: string) => boolean;
  onProgress?: (p: CopyProgress) => void;
  now?: () => number;
}

/** Copiază ce lipsește. Se poate opri oricând și chema din nou: continuă de unde a rămas. */
export async function runBestCopy(run: CopyRun): Promise<CopyOutcome> {
  const { treeUri, photos, native, ledger } = run;
  const now = run.now ?? Date.now;
  const outcome: CopyOutcome = { stopped: null, safe: 0, copied: 0, left: photos.length, unreadable: 0, unlocated: 0 };
  const state = await native.checkTree({ treeUri });
  if (!state.ok) return { ...outcome, stopped: state.reason ?? 'gone' };
  for (const uri of state.leftovers) await native.deleteDocument({ uri });

  const root = copyRoot(state.name);
  const files = await readFolder(native, treeUri, root);
  const at = reconcile(photos, await ledger.read(treeUri), files, treeUri, now());
  if (at.found.length) await ledger.put(at.found);
  if (at.lost.length) await ledger.remove(at.lost.map(id => [treeUri, id]));

  const items = planCopy(photos, at.done, files, root, run.names);
  const already = photos.reduce((n, p) => n + (at.done.has(p.id) ? 1 : 0), 0);
  outcome.safe = already;
  const bytesTotal = items.reduce((n, i) => n + i.size, 0);
  let bytes = 0, handled = 0;
  const report = () => run.onProgress?.({ done: already + handled, total: photos.length, bytes, bytesTotal });
  report();
  for (let i = 0; i < items.length && !outcome.stopped; i += COPY_BATCH) {
    if (run.stopRequested()) { outcome.stopped = 'cancelled'; break; }
    const batch = items.slice(i, i + COPY_BATCH).filter(x => run.stillWanted?.(x.photoId) ?? true);
    if (!batch.length) continue;
    await ledger.put(batch.map(x => ({ dest: treeUri, photoId: x.photoId, state: 'pending' as const, at: now() })));
    const { results, stopped } = await native.copyToTree({ treeUri, items: batch.map(({ photoId, source, dir, name }) => ({ photoId, source, dir, name })) });
    const ok = results.filter(r => r.uri && !r.error);
    if (ok.length) await ledger.put(ok.map(r => ({ dest: treeUri, photoId: r.photoId, uri: r.uri, size: r.size, state: 'done' as const, at: now() })));
    const sizes = new Map(batch.map(x => [x.photoId, x.size]));
    outcome.copied += ok.length;
    outcome.safe += ok.length;
    outcome.unreadable += results.filter(r => r.error === 'source').length;
    outcome.unlocated += ok.filter(r => r.located === false).length;
    handled += ok.length;
    bytes += ok.reduce((n, r) => n + (sizes.get(r.photoId) ?? 0), 0);
    if (stopped) outcome.stopped = stopped;
    report();
  }
  outcome.left = photos.length - outcome.safe;
  return outcome;
}
