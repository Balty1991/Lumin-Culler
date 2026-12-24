import { create } from 'zustand';
import { chooseForCopy, runBestCopy, type CopyChoice, type CopyNames, type CopyOutcome, type CopyProgress } from '../core/bestCopy';
import { requestPhotoLocationAccess } from '../core/nativeMediaLibrary';
import { TreeCopy, copyLedger } from '../core/nativeTreeCopy';
import { keepScreenAwake } from '../core/wakeLock';
import { intlTag, t } from '../i18n';
import { useStore, type PhotoView } from '../state/store';
import { capitalizeFirst } from './format';

/**
 * lumin/bestCopyRun.ts
 * Copierea în curs. Trăiește în afara ecranului: omul îl poate închide și umbla prin aplicație, iar
 * rândul din Setări arată mai departe câte s-au copiat.
 */
interface RunState {
  running: boolean;
  stopping: boolean;
  progress: CopyProgress | null;
  outcome: CopyOutcome | null;
  clear: () => void;
}
export const useBestCopy = create<RunState>(set => ({
  running: false, stopping: false, progress: null, outcome: null,
  clear: () => set({ outcome: null })
}));

const DEST_KEY = 'cp.copy.dest';
/** Folderul ales ultima dată. */
export function copyDest(): string | null {
  try { return localStorage.getItem(DEST_KEY); } catch { return null; }
}
export function setCopyDest(treeUri: string): void {
  try { localStorage.setItem(DEST_KEY, treeUri); } catch { /* fără stocare: îl alege din nou data viitoare */ }
}

const privateIds = () => new Set(useStore.getState().collections.find(c => c.isPrivate)?.memberIds ?? []);
/** Toate pozele păstrate (și cele arhivate), fără documente și fără cele private. */
export function copyChoice(photos: readonly PhotoView[] = useStore.getState().photos): CopyChoice<PhotoView> {
  return chooseForCopy(photos, privateIds());
}

/** Câte dintre pozele alese nu sunt încă în folderul ales; `null` = nu există nicio copie. */
export async function copyBacklog(photos: readonly PhotoView[]): Promise<{ left: PhotoView[]; done: number } | null> {
  const dest = copyDest();
  if (!dest) return null;
  const done = new Set((await copyLedger.read(dest)).filter(r => r.state === 'done').map(r => r.photoId));
  const left = photos.filter(p => !done.has(p.id));
  return done.size ? { left, done: photos.length - left.length } : null;
}

function copyNames(): CopyNames {
  const locale = useStore.getState().locale;
  const month = new Intl.DateTimeFormat(intlTag(locale), { month: 'long' });
  return { months: Array.from({ length: 12 }, (_, i) => capitalizeFirst(month.format(new Date(2026, i, 15)))), noDate: t(locale, 'v39.copy.noDate') };
}

let stop = false;
export async function startBestCopy(treeUri: string): Promise<void> {
  if (useBestCopy.getState().running) return;
  stop = false;
  const { photos } = copyChoice();
  useBestCopy.setState({ running: true, stopping: false, progress: null, outcome: null });
  const release = keepScreenAwake();
  // Nativul anunță fiecare poză; evidența se scrie pe loturi. Cifra de pe ecran e ultimul lot + ce a venit de atunci.
  let base: CopyProgress | null = null, live = 0, liveBytes = 0;
  const listener = await TreeCopy.addListener('treeCopy', r => {
    if (!base || r.error) return;
    live++; liveBytes += r.size ?? 0;
    useBestCopy.setState({ progress: { ...base, done: Math.min(base.total, base.done + live), bytes: base.bytes + liveBytes } });
  }).catch(() => null);
  let outcome: CopyOutcome;
  try {
    await requestPhotoLocationAccess();
    outcome = await runBestCopy({
      treeUri, photos, names: copyNames(), native: TreeCopy, ledger: copyLedger,
      stopRequested: () => stop,
      stillWanted: id => useStore.getState().photos.some(p => p.id === id && p.status === 'selected') && !privateIds().has(id),
      onProgress: p => { base = p; live = 0; liveBytes = 0; useBestCopy.setState({ progress: p }); }
    });
  } catch (err) {
    console.error('Copia pozelor s-a oprit:', err);
    const done = useBestCopy.getState().progress?.done ?? 0;
    outcome = { stopped: 'failed', safe: done, copied: 0, left: photos.length - done, unreadable: 0, unlocated: 0 };
  } finally {
    release();
    void listener?.remove();
  }
  useBestCopy.setState({ running: false, stopping: false, outcome });
}

export function stopBestCopy(): void {
  stop = true;
  useBestCopy.setState({ stopping: true });
  void TreeCopy.cancelCopy().catch(() => {});
}
