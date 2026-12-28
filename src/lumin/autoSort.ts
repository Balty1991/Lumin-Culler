import { harvestPilotCorrections } from '../core/aiJournal';
import { userMarked } from '../core/autonomy';
import { db } from '../core/db';
import { hasLife } from '../core/life';
import { activeRules } from '../core/learning/reasons';
import { pilotNeedsRows, pilotSample, planLife, planProven, planUnsure, provenPaused, readPilotLog, readPilotRules, readPilotSkip, recordPilotVerdicts, type PilotPick, type PilotRow, type PilotRules } from '../core/pilot';
import { countGalleryPhotosSince, getPhotosAccess, isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { startOfDay } from '../core/todayDigest';
import { t } from '../i18n';
import { autopilotKeeps } from '../state/batchOps';
import { useStore, type PhotoView } from '../state/store';
import { groupDays, photoTime } from './days';
import { storedSampleResult } from './galleryReader';
import { readSafety, readAutonomy } from './twin';
import { visiblePhotos } from './useLxPhotos';
import { last7 } from './weekOrder';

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

export interface AutoSortResult { day: number; added: number; kept: number; waiting: number; /** Pozele aduse și din zilele sărite; cele de întrebat întâi. */ ids?: string[] }

/** Copia sortează singură doar dacă îi dai voie (lumin/twin.ts: autonomia). */
export function autoSortEnabled(): boolean {
  return readAutonomy() !== 'suggest';
}

/**
 * Pozele nesigure din galerie, fără oameni și animale: cele pe care Pilotul Pro le poate hotărî în ambele
 * sensuri. Cei dragi au drumul lor, doar spre „Păstrate” (lovedOf, core/pilot.ts planLife).
 */
export function libraryUnsureIds(photos: readonly PhotoView[]): string[] {
  return unsureOf(photos).map(p => p.id);
}

function unsureOf(pool: readonly PhotoView[]): PhotoView[] {
  // Fețe încă necăutate = nu știu dacă e cineva în poză: nu o hotărăsc în lot.
  return pool.filter(p => !p.aside && p.status === 'review' && !p.facesPending && autopilotKeeps(p) !== 'family' && !hasLife(p));
}

/** Pozele nesigure cu oameni sau animale, cu fețele deja căutate. */
function lovedOf(pool: readonly PhotoView[]): PhotoView[] {
  return pool.filter(p => !p.aside && p.status === 'review' && !p.facesPending && hasLife(p));
}

/** Cei dragi pe care îi pot păstra singur: fără necunoscuți, dacă omul a spus că nu-i vrea. */
function mayKeep(pool: readonly PhotoView[]): PhotoView[] {
  const list = lovedOf(pool);
  return activeRules().has('strangers') ? list.filter(p => !(p.faceCount ?? 0) || p.personNames.length > 0) : list;
}

/** Regulile de acum: pragurile din verificări, oprite de tot cât AI-ul greșește la pozele scoase ferm. */
export function pilotRules(): PilotRules & { braked: boolean } {
  const rules = readPilotRules();
  const safety = readSafety();
  const braked = safety.rejectPrecision !== null && !safety.safe;
  if (!braked) return { ...rules, braked };
  return { ...rules, braked, ready: false, keep: { ...rules.keep, at: null }, drop: { ...rules.drop, at: null }, life: { ...rules.life, at: null } };
}

/** Pozele de arătat la „Verifică 15”. */
export function pilotCheckIds(): string[] {
  return pilotSample(unsureOf(visiblePhotos()), readPilotLog(), readPilotSkip());
}

/** O alegere a omului pe o poză nesigură, din „Verifică 15” sau din sortarea obișnuită: dovadă pentru Pilot. */
export function notePilotCheck(p: PhotoView, keep: boolean): void {
  if (p.aiDecided === false) return;
  if (unsureOf([p]).length) recordPilotVerdicts([{ id: p.id, score: p.aiScore, keep, via: 'check' }]);
  else if (lovedOf([p]).length) recordPilotVerdicts([{ id: p.id, score: p.aiScore, keep, via: 'check', life: true }]);
}

/** Ce ar hotărî acum din toată galeria, pe verificările de până acum. `taken` = plecate deja ca dubluri. */
export function pilotLibraryPlan(taken: ReadonlySet<string> = new Set()): { keep: number; drop: number; stay: number } {
  const photos = visiblePhotos().filter(p => !taken.has(p.id));
  const rules = pilotRules(), skip = readPilotSkip();
  const unsure = unsureOf(photos);
  const plan = planUnsure(unsure, rules, skip);
  const loved = lovedOf(photos), kept = planLife(mayKeep(photos), photos, rules, skip);
  const keep = plan.filter(k => k.to === 'selected').length;
  // Cu dovada pentru cei dragi, și restul lor intră la „te întreb”: altfel cifrele nu s-ar aduna.
  return { keep: keep + kept.length, drop: plan.length - keep, stay: unsure.length - plan.length + (rules.life.at === null ? 0 : loved.length - kept.length) };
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

export interface PilotWeek { /** Poze din ultimele 7 zile care așteaptă omul. */ waiting: number; /** Dintre ele, câte le poate hotărî singur, pe dovezile de acum. */ alone: number }
/** Pentru ecranul Pro, înainte de plată: ce ar lua Pilotul de pe umerii omului din ultimele 7 zile. Aceleași reguli ca la hotărâre. */
export async function pilotWeek(photos: readonly PhotoView[], now = Date.now()): Promise<PilotWeek> {
  const from = last7(now);
  const week = photos.filter(p => !p.aside && p.status === 'review' && photoTime(p) >= from);
  if (!week.length) return { waiting: 0, alone: 0 };
  const ids = new Set(week.map(p => p.id)), groups = new Set(week.map(p => p.groupId).filter(Boolean));
  // Doar seriile săptămânii: amprentele întregii galerii ar ține ecranul pe loc.
  const near = photos.filter(p => ids.has(p.id) || (p.groupId && groups.has(p.groupId)));
  const alone = new Set((await provenPicks(near)).filter(k => ids.has(k.id)).map(k => k.id));
  const open = week.filter(p => !alone.has(p.id)), rules = pilotRules(), skip = readPilotSkip();
  for (const k of [...planUnsure(unsureOf(open), rules, skip), ...planLife(mayKeep(open), photos, rules, skip)]) alone.add(k.id);
  const marked = await userMarked([...alone]);
  return { waiting: week.length, alone: [...alone].filter(id => !marked.has(id)).length };
}

let deciding = false;
/**
 * Pilotul Pro. Etapa A merge din prima zi, pe toată galeria: dovada e chiar pe poză. Etapa B hotărăște
 * pozele nesigure în ambele sensuri, doar unde verificările omului arată acordul. Totul într-un singur
 * lot, cu motiv pe fiecare poză și „Pune totul înapoi”; nimic nu ajunge în coș.
 * `recent` = etapa B pe ultimele 7 zile, chiar ce promite ecranul Pro (pilotWeek): doar ziua de azi lăsa pe
 * dinafară pozele de ieri, aduse azi. `library` = pe toată galeria, după o confirmare cu cifrele ei.
 */
export async function decideRestIfAllowed(scope: 'recent' | 'library' = 'recent', confirmed = false): Promise<number> {
  const store = useStore.getState();
  if (deciding || readAutonomy() !== 'all' || store.premiumLocked) return 0;
  deciding = true;
  try {
    await harvestPilotCorrections();
    // Fără „Poze private” și fără arhivă: ce a ascuns omul nu apare nici în raport.
    const photos = visiblePhotos();
    const proven = await provenPicks(photos);
    const taken = new Set(proven.map(k => k.id));
    const from = last7();
    const pool = scope === 'library' ? photos : photos.filter(p => photoTime(p) >= from);
    const rules = pilotRules(), skip = readPilotSkip(), open = pool.filter(p => !taken.has(p.id));
    let unsure = [...planUnsure(unsureOf(open), rules, skip), ...planLife(mayKeep(open), photos, rules, skip)];
    if (scope === 'library' && unsure.length && !confirmed) {
      const what = planWords(pilotLibraryPlan(taken), (key, params) => t(store.locale, key, params));
      const ok = await store.askConfirm(t(store.locale, 'v39.pro.lib.ask', { what }), { confirmLabel: t(store.locale, 'v39.pro.lib.yes') });
      if (!ok) unsure = [];
    }
    return await useStore.getState().acceptDayPicks([...proven, ...unsure]);
  } finally { deciding = false; }
}

const CATCH_UP_DAYS = 14;
/**
 * De când se aduc singure pozele. După citirea întreagă, zilele sărite le aduce cititorul galeriei. Cine a
 * rămas la prima privire primea însă doar ziua de azi: după un weekend fără aplicație, pozele lui nu mai
 * apăreau nicăieri. Tot ce e mai nou decât prima privire e al lui de acum; ce e mai vechi, doar când cere.
 */
export function newSince(first: { ids: readonly string[]; left: number; at?: number } | null, photos: readonly { id: string; importedAt: number }[], now = Date.now()): number | undefined {
  if (!first || first.left <= 0) return undefined;
  const seen = new Set(first.ids);
  // Rezultatele de dinainte de 4.1 nu-și știau ora: ora la care au intrat pozele lor.
  const at = first.at ?? photos.reduce((m, p) => (seen.has(p.id) ? Math.max(m, p.importedAt) : m), 0);
  if (!at) return undefined;
  const from = Math.max(startOfDay(at), startOfDay(now) - CATCH_UP_DAYS * 86_400_000);
  return from < startOfDay(now) ? from : undefined;
}

/** Ce s-a adus din zilele sărite; `null` = nimic de spus în plus față de azi. */
export function summarizeCatchUp(photos: readonly PhotoView[], before: ReadonlySet<string>, day = startOfDay()): AutoSortResult | null {
  const fresh = photos.filter(p => !before.has(p.id) && !p.aside);
  if (!fresh.some(p => photoTime(p) < day)) return null;
  const waiting = fresh.filter(p => p.status !== 'selected' && p.status !== 'rejected');
  const kept = fresh.filter(p => p.status === 'selected');
  return { day, added: fresh.length, kept: kept.length, waiting: waiting.length, ids: (waiting.length ? waiting : kept).map(p => p.id) };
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
    const since = newSince(storedSampleResult(), useStore.getState().photos);
    const before = new Set(useStore.getState().photos.map(p => p.id));
    // Zilele sărite nu se compară la număr: o poză ștearsă din aplicație ar ține locul uneia noi. Lista spune exact.
    if (since === undefined) {
      const r = await countGalleryPhotosSince(day);
      const known = useStore.getState().photos.filter(p => photoTime(p) >= day).length;
      if (!r.granted || r.count <= known) return null;
    }
    const added = await useStore.getState().importToday(since);
    if (!added) return null;
    await (await import('./trainingGate')).holdUntilLearned().catch(() => 0);
    await decideRestIfAllowed();
    return summarizeCatchUp(visiblePhotos(), before) ?? summarizeToday(added);
  } catch {
    return null;
  } finally {
    running = false;
  }
}
