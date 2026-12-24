import { postponedToday } from './postponed';
import { hasLife } from '../core/life';
import { db } from '../core/db';
import { useStore, type PhotoView } from '../state/store';

/**
 * lumin/trainingGate.ts
 * Înainte să decidă singur pe o galerie mare, AI-ul cere destule exemple.
 *
 * Raportat: „a sortat toată galeria doar din 3/4 decizii — trebuia să ceară mult
 * mai mult”. 295 de poze ajunseseră la „Nu azi” după patru lecții. Acum, sub
 * MIN_LESSONS alegeri ale omului, ce ar arunca AI-ul la citirea galeriei rămâne
 * „de văzut” (nimic nu pleacă), iar pe Azi apare antrenamentul: un pachet
 * variat de poze din galerie, de sortat cu degetul. La prag, AI-ul reia
 * deciziile pe toată biblioteca, cu ce a învățat.
 */
export const MIN_LESSONS = 30;
const REDECIDED_KEY = 'lumin-training-redecided';

export async function countLessons(): Promise<number> {
  try { return await db.corrections.count(); } catch { return 0; }
}

export async function trainedEnough(): Promise<boolean> {
  return (await countLessons()) >= MIN_LESSONS;
}

/** Refuzurile AI-ului din pozele noi devin „de văzut”, cât timp nu e antrenat. */
export async function holdRejectsUntilTrained(ids: string[]): Promise<number> {
  if (!ids.length || await trainedEnough()) return 0;
  // Doar pozele cu oameni sau animale așteaptă antrenamentul. Cele fără nimeni (ecran pozat, bon,
  // cadru mișcat fără subiect) pleacă la „Nu păstrez” de la început — raportat: „nu a avut curaj
  // să respingă nimic”, 24 „de ales” și 0 scoase. Tot nu se șterge nimic fără om.
  const byId = new Map(useStore.getState().photos.map(p => [p.id, p]));
  const living = ids.filter(id => { const p = byId.get(id); return !p || hasLife(p); });
  return living.length ? useStore.getState().softenAutoRejects(living) : 0;
}


/**
 * Din ce se poate învăța acum: pozele nehotărâte și cele scoase de AI, fără ce ai hotărât deja tu și fără
 * cele amânate azi (antrenamentul întreba din nou „Ai pus-o la Nu păstrez”). Dacă nu ajung, se
 * completează cu păstrate de AI, cele mai puțin sigure întâi: și un „da” al tău îl învață.
 */
export function trainable(photos: readonly PhotoView[], n = 20): PhotoView[] {
  const later = postponedToday();
  const open = photos.filter(p => !p.aside && p.status !== 'selected' && !(p.status === 'rejected' && p.aiDecided === false) && !later.has(p.id));
  if (open.length >= n) return open;
  const kept = photos.filter(p => !p.aside && p.status === 'selected' && p.aiDecided === true).sort((a, b) => a.aiScore - b.aiScore);
  return [...open, ...kept.slice(0, n - open.length)];
}

/**
 * Pozele pentru antrenament: variate, nu doar cele mai bune — de pe tot
 * intervalul de scor (sus, mijloc, jos) și din zile diferite, ca fiecare
 * alegere să învețe ceva nou. Fără documente și fără cele deja decise de om.
 */
export function trainingSample(photos: readonly PhotoView[], n = 20): string[] {
  const pool = trainable(photos, n);
  if (pool.length <= n) return pool.map(p => p.id);
  const byScore = [...pool].sort((a, b) => a.aiScore - b.aiScore);
  const out: PhotoView[] = [];
  const seenDays = new Set<number>();
  // Pași egali pe scor; la fiecare pas, o zi încă nefolosită dacă se poate.
  for (let k = 0; k < n; k++) {
    const at = Math.floor(((k + 0.5) / n) * byScore.length);
    const near = byScore.slice(Math.max(0, at - 6), at + 6).filter(p => !out.includes(p));
    const day = (p: PhotoView) => Math.floor((p.capturedAt ?? p.importedAt) / 86_400_000);
    const pick = near.find(p => !seenDays.has(day(p))) ?? near[0];
    if (!pick) continue;
    out.push(pick);
    seenDays.add(day(pick));
  }
  // Amestecat, ca omul să nu vadă întâi toate slabe, apoi toate bune.
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out.map(p => p.id);
}

/**
 * Antrenamentul cu poze tipice (TypiClust pe amprenta CLIP): câte una din fiecare „fel” de
 * poză din galerie, ca 20 de alegeri să acopere toată galeria. Fără destule amprente,
 * alegerea veche (pe scor și zile).
 */
export async function typicalTrainingSample(photos: readonly PhotoView[], n = 20): Promise<string[]> {
  const pool = trainable(photos, n);
  if (pool.length <= n) return pool.map(p => p.id);
  try {
    // Cel mult 1500 de poze în calcul (pe telefon rămâne sub o secundă).
    const step = Math.max(1, Math.ceil(pool.length / 1500));
    const probe = pool.filter((_, i) => i % step === 0);
    const { db } = await import('../core/db');
    const rows = await db.analyses.bulkGet(probe.map(p => p.id));
    const have = probe.map((p, i) => ({ p, e: rows[i]?.clipEmbedding })).filter((x): x is { p: PhotoView; e: number[] } => !!x.e && x.e.length > 0);
    if (have.length < n * 3) return trainingSample(photos, n);
    const { typicalPicks } = await import('../core/learning/typiclust');
    const picks = typicalPicks(have.map(x => x.e), n, have.length);
    const out = picks.map(i => have[i].p.id);
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  } catch {
    return trainingSample(photos, n);
  }
}

/** La prag: o singură dată, AI-ul reia deciziile pe toată biblioteca. */
export async function redecideIfJustTrained(): Promise<boolean> {
  try { if (localStorage.getItem(REDECIDED_KEY) === '1') return false; } catch { return false; }
  if (!(await trainedEnough())) return false;
  try { localStorage.setItem(REDECIDED_KEY, '1'); } catch { /* fără stocare */ }
  await useStore.getState().rescorePhotos();
  await holdUntilLearned();
  await protectNamedPeople();
  await keepBestOfDays();
  return true;
}

/**
 * Ce fel de poză e, pentru gustul omului. Oamenii și animalele se păstrează singure;
 * mâncarea, locurile și obiectele abia după ce omul a arătat că le păstrează
 * (raportat: cafea, pizza, un dulap și peisaje păstrate de la prima citire —
 * „ar trebui puse în verificare până învață preferințele”).
 */
export type TasteKind = 'people' | 'pet' | 'food' | 'place' | 'thing';
const PET = /^(cat|kitten|dog|puppy|pet|animal|bird|horse|rabbit|hamster|fish)$/i;
const FOOD = /^(food|dish|meal|cuisine|pizza|cake|dessert|coffee|latte|cappuccino|espresso|tea|drink|beverage|cup|mug|breakfast|lunch|dinner|fruit|vegetable|bread|pancake|salad|soup|burger|pasta|sushi|wine|beer|cocktail|baked goods|snack|plate|tableware|cookie|ice cream|chocolate)$/i;
const PLACE = /^(landscape|mountain|lake|sea|beach|ocean|sky|sunset|sunrise|nature|forest|tree|river|waterfall|field|park|garden|city|street|building|architecture|town|road|bridge|church|castle|tower|snow|cloud|hill|desert|valley|skyline|alley|house)$/i;

export function tasteKind(p: Pick<PhotoView, 'faceCount' | 'sceneTags'> & { personNames?: readonly string[] }): TasteKind {
  if ((p.faceCount ?? 0) > 0 || (p.personNames?.length ?? 0) > 0) return 'people';
  const tags = p.sceneTags ?? [];
  if (tags.some(t => PET.test(t))) return 'pet';
  if (tags.some(t => FOOD.test(t))) return 'food';
  if (tags.some(t => PLACE.test(t))) return 'place';
  return 'thing';
}

/** Felurile pe care omul le-a păstrat singur de cel puțin 3 ori, mai des decât le-a scos. */
export function learnedKinds(photos: readonly PhotoView[]): Set<TasteKind> {
  const kept = new Map<TasteKind, number>();
  const dropped = new Map<TasteKind, number>();
  for (const p of photos) {
    if (p.aiDecided !== false || p.aside) continue;
    const k = tasteKind(p);
    if (p.status === 'selected') kept.set(k, (kept.get(k) ?? 0) + 1);
    else if (p.status === 'rejected') dropped.set(k, (dropped.get(k) ?? 0) + 1);
  }
  const out = new Set<TasteKind>(['people', 'pet']);
  for (const k of ['food', 'place', 'thing'] as const) {
    const y = kept.get(k) ?? 0, n = dropped.get(k) ?? 0;
    if (y >= 3 && y >= n) out.add(k);
  }
  return out;
}

/** Păstrările AI-ului pentru felurile încă neînvățate devin „de văzut”. Nimic nu se șterge. */
export async function holdUntilLearned(ids?: string[]): Promise<number> {
  // „Decide tot” (Pro): omul a cerut decizii, nu „de văzut” — altfel le-ar scoate pe toate.
  if ((await import('./twin')).readAutonomy() === 'all') return 0;
  const photos = useStore.getState().photos;
  const learned = learnedKinds(photos);
  // Poza fără fețe căutate (facesPending) pare „obiect”: la repornire, păstrările cu oameni treceau la „de văzut” (38 → 3, măsurat).
  const only = ids ? new Set(ids) : null;
  const hold = photos.filter(p => (!only || only.has(p.id)) && p.status === 'selected' && p.aiDecided === true && !p.aside && !p.facesPending && !learned.has(tasteKind(p))).map(p => p.id);
  if (!hold.length) return 0;
  return useStore.getState().softenAutoKeeps(hold);
}

/**
 * Plasa de siguranță pentru pozele cu oameni (raportat 13 nov., cu capturi: toate cele 24 de poze
 * din octombrie cu fetița, clare și zâmbitoare, ajunseseră la „Nu păstrez” — „nu iese în evidență”).
 * O copie a ta nu aruncă singură o poză cu cei dragi. AI-ul are voie să scoată o poză cu oameni
 * doar dacă (a) e cadrul mai slab dintr-o serie în care altul, aproape la fel, e păstrat, sau
 * (b) e cu adevărat ratată (foarte mișcată). Restul se întoarce la „De ales”. Ce a scos omul rămâne.
 */
export const SEVERE_BLUR = 27;
export async function protectNamedPeople(): Promise<number> {
  const photos = useStore.getState().photos;
  const keptInGroup = new Set(photos.filter(p => p.groupId && p.status === 'selected').map(p => p.groupId));
  const ids = photos.filter(p => p.status === 'rejected' && p.aiDecided === true && !p.aside
    && ((p.personNames ?? []).length > 0 || (p.faceCount ?? 0) > 0)
    && !(p.groupId && keptInGroup.has(p.groupId))
    && !((p.sharpness ?? 100) < SEVERE_BLUR)).map(p => p.id);
  if (!ids.length) return 0;
  return useStore.getState().softenAutoRejects(ids);
}

/**
 * „Ziua nu rămâne goală” (cerut: „îmbunătățește selecția”, după o lună cu fetița fără nicio poză
 * păstrată): o zi cu poze cu oameni are măcar cele mai bune păstrate — 1 la 3–9 poze, 2 la 10–24,
 * 3 de la 25 — din serii diferite, cu ochii deschiși și clare. Doar unde omul n-a hotărât nimic în
 * ziua aceea (altfel alegerea lui contează) și doar pozele încă nehotărâte de el.
 */
export function bestOfDayPicks(photos: readonly PhotoView[]): string[] {
  const byDay = new Map<number, PhotoView[]>();
  for (const p of photos) {
    if (p.aside || !((p.faceCount ?? 0) > 0)) continue;
    const t = p.capturedAt ?? p.importedAt;
    const d = new Date(t); d.setHours(0, 0, 0, 0);
    const k = d.getTime();
    const list = byDay.get(k); if (list) list.push(p); else byDay.set(k, [p]);
  }
  const out: string[] = [];
  for (const list of byDay.values()) {
    if (list.length < 3) continue;
    if (list.some(p => p.status === 'selected' || p.aiDecided === false)) continue;
    let want = list.length >= 25 ? 3 : list.length >= 10 ? 2 : 1;
    const ok = list.filter(p => p.allEyesOpen !== false && (p.sharpness ?? 0) >= SEVERE_BLUR);
    const ranked = [...ok].sort((a, b) => (b.aiScore + (b.bestSmile ?? 0) * 8) - (a.aiScore + (a.bestSmile ?? 0) * 8));
    const groups = new Set<string>();
    for (const p of ranked) {
      if (p.groupId && groups.has(p.groupId)) continue;
      if (p.groupId) groups.add(p.groupId);
      out.push(p.id);
      if (--want <= 0) break;
    }
  }
  return out;
}

export async function keepBestOfDays(): Promise<number> {
  if ((await import('./twin')).readAutonomy() === 'suggest') return 0;
  const ids = bestOfDayPicks(useStore.getState().photos);
  return ids.length ? useStore.getState().promoteAutoPicks(ids) : 0;
}
