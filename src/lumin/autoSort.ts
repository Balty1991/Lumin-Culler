import { harvestPilotCorrections } from '../core/aiJournal';
import { db } from '../core/db';
import { hasLife } from '../core/life';
import { pilotNeedsRows, pilotSample, planProven, planUnsure, provenPaused, readPilotLog, readPilotRules, readPilotSkip, recordPilotVerdicts, type PilotPick, type PilotRow, type PilotRules } from '../core/pilot';
import { countGalleryPhotosSince, getPhotosAccess, isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { startOfDay } from '../core/todayDigest';
import { t } from '../i18n';
import { autopilotKeeps } from '../state/batchOps';
import { useStore, type PhotoView } from '../state/store';
import { groupDays, photoTime } from './days';
import { readSafety, readAutonomy } from './twin';
import { visiblePhotos } from './useLxPhotos';

/**
 * lumin/autoSort.ts
 * Sortarea care se face singură (copia ta): când deschizi aplicația (sau revii în ea),
 * pozele noi de azi sunt aduse și alese fără niciun buton. Pe Azi apare apoi
 * „Am ales 4 din 27” — omul doar se uită, nu mai muncește.
 *
 * Tăcută când nu are ce face: fără acces la galerie, fără poze noi, în timpul
 * altui import. Cel mult o dată la câteva minute, ca să nu pornească la fiecare
 * ieșire scurtă din aplicație.
 */
const MIN_GAP_MS = 5 * 60_000;
let lastRun = 0;
let running = false;

export interface AutoSortResult { day: number; added: number; kept: number; waiting: number }

/** Copia sortează singură doar dacă îi dai voie (lumin/twin.ts: autonomia). */
export function autoSortEnabled(): boolean {
  return readAutonomy() !== 'suggest';
}

/**
 * Pozele nesigure din galerie: cele din care Pilotul Pro învață și pe care le poate hotărî. Familia,
 * oamenii și animalele rămân mereu ale omului (core/life.ts).
 */
export function libraryUnsureIds(photos: readonly PhotoView[]): string[] {
  return unsureOf(photos).map(p => p.id);
}

function unsureOf(pool: readonly PhotoView[]): PhotoView[] {
  // Fețe încă necăutate = nu știu dacă e cineva în poză: nu o hotărăsc în lot.
  return pool.filter(p => !p.aside && p.status === 'review' && !p.facesPending && autopilotKeeps(p) !== 'family' && !hasLife(p));
}

/** Regulile de acum: pragurile din verificări, oprite de tot cât AI-ul greșește la pozele scoase ferm. */
export function pilotRules(): PilotRules & { braked: boolean } {
  const rules = readPilotRules();
  const safety = readSafety();
  const braked = safety.rejectPrecision !== null && !safety.safe;
  if (!braked) return { ...rules, braked };
  return { ...rules, braked, ready: false, keep: { ...rules.keep, at: null }, drop: { ...rules.drop, at: null } };
}

/** Pozele de arătat la „Verifică 15”. */
export function pilotCheckIds(): string[] {
  return pilotSample(unsureOf(visiblePhotos()), readPilotLog(), readPilotSkip());
}

/** O alegere a omului pe o poză nesigură, din „Verifică 15” sau din sortarea obișnuită: dovadă pentru Pilot. */
export function notePilotCheck(p: PhotoView, keep: boolean): void {
  if (unsureOf([p]).length && p.aiDecided !== false) recordPilotVerdicts([{ id: p.id, score: p.aiScore, keep, via: 'check' }]);
}

/** Ce ar hotărî acum din toată galeria, pe verificările de până acum. `taken` = plecate deja ca dubluri. */
export function pilotLibraryPlan(taken: ReadonlySet<string> = new Set()): { keep: number; drop: number; stay: number } {
  const unsure = unsureOf(visiblePhotos()).filter(p => !taken.has(p.id));
  const plan = planUnsure(unsure, pilotRules(), readPilotSkip());
  const keep = plan.filter(k => k.to === 'selected').length;
  return { keep, drop: plan.length - keep, stay: unsure.length - plan.length };
}

/** „păstrez 41, scot 63, te întreb de 5”, fără părțile goale. */
export function planWords(plan: { keep: number; drop: number; stay: number }, tr: (key: string, params: { count: number }) => string): string {
  return (['keep', 'drop', 'stay'] as const).filter(k => plan[k] > 0).map(k => tr(`v39.pro.res.w.${k}`, { count: plan[k] })).join(', ');
}

/** Etapa A pe toată galeria: dublurile pozelor păstrate și copiile identice. */
async function provenPicks(photos: readonly PhotoView[]): Promise<PilotPick[]> {
  if (provenPaused()) return [];
  const skip = readPilotSkip();
  const ids = pilotNeedsRows(photos, skip);
  if (!ids.length) return [];
  const rows = new Map<string, PilotRow>();
  // Pe felii: analizele sunt grele (vectorul CLIP), iar o galerie mare are mii de serii.
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200);
    const [recs, analyses] = await Promise.all([db.photos.bulkGet(part), db.analyses.bulkGet(part)]);
    part.forEach((id, k) => { const r = recs[k]; if (r) rows.set(id, { dHash: r.dHash, sha256: r.sha256, clipEmbedding: analyses[k]?.clipEmbedding }); });
  }
  return planProven(photos, rows, skip);
}

let deciding = false;
/**
 * Pilotul Pro. Etapa A merge din prima zi, pe toată galeria: dovada e chiar pe poză. Etapa B hotărăște
 * pozele nesigure în ambele sensuri, doar unde verificările omului arată acordul. Totul într-un singur
 * lot, cu motiv pe fiecare poză și „Pune totul înapoi”; nimic nu ajunge în coș.
 * `today` = etapa B doar pe ziua asta. `library` = pe toată galeria, după o confirmare cu cifrele ei.
 */
export async function decideRestIfAllowed(scope: 'today' | 'library' = 'today', confirmed = false): Promise<number> {
  const store = useStore.getState();
  if (deciding || readAutonomy() !== 'all' || store.premiumLocked) return 0;
  deciding = true;
  try {
    await harvestPilotCorrections();
    // Fără „Poze private” și fără arhivă: ce a ascuns omul nu apare nici în raport.
    const photos = visiblePhotos();
    const proven = await provenPicks(photos);
    const taken = new Set(proven.map(k => k.id));
    const pool = scope === 'library' ? photos : groupDays([...photos]).find(d => d.start === startOfDay())?.waiting ?? [];
    let unsure = planUnsure(unsureOf(pool).filter(p => !taken.has(p.id)), pilotRules(), readPilotSkip());
    if (scope === 'library' && unsure.length && !confirmed) {
      const what = planWords(pilotLibraryPlan(taken), (key, params) => t(store.locale, key, params));
      const ok = await store.askConfirm(t(store.locale, 'v39.pro.lib.ask', { what }), { confirmLabel: t(store.locale, 'v39.pro.lib.yes') });
      if (!ok) unsure = [];
    }
    return await useStore.getState().acceptDayPicks([...proven, ...unsure]);
  } finally { deciding = false; }
}

/** Rezultatul pentru ziua de azi, după ce s-au adus `added` poze noi. */
export function summarizeToday(added: number): AutoSortResult | null {
  const day = startOfDay();
  const today = groupDays(useStore.getState().photos).find(d => d.start === day);
  if (!today || added <= 0) return null;
  // Doar capturi azi: fără „Am sortat 3 poze noi și am păstrat 0” (părea o greșeală).
  if (today.photos.length === today.aside.length) return null;
  return { day, added, kept: today.kept.length, waiting: today.waiting.length };
}

/** Aduce și sortează pozele noi de azi. `force` sare peste pauza dintre rulări (notificarea de seară). */
export async function autoSortToday(force = false): Promise<AutoSortResult | null> {
  if (running || !isNativeMediaLibraryAvailable()) return null;
  if (!force && (!autoSortEnabled() || Date.now() - lastRun < MIN_GAP_MS)) return null;
  const store = useStore.getState();
  if (store.supervisorImporting || (store.progress && store.progress.phase !== 'finalizat')) return null;
  running = true;
  lastRun = Date.now();
  try {
    if ((await getPhotosAccess()) === 'limited') return null;
    const day = startOfDay();
    const r = await countGalleryPhotosSince(day);
    const known = useStore.getState().photos.filter(p => photoTime(p) >= day).length;
    if (!r.granted || r.count <= known) return null;
    const added = await useStore.getState().importToday();
    if (!added) return null;
    await (await import('./trainingGate')).holdUntilLearned().catch(() => 0);
    await decideRestIfAllowed();
    return summarizeToday(added);
  } catch {
    return null;
  } finally {
    running = false;
  }
}
