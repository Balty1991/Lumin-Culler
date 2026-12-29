/**
 * lumin/resumeFaces.ts
 * Reia căutarea fețelor pentru pozele care au rămas doar cu prima citire.
 *
 * Analiza completă a pozelor singure merge după import, dintr-o listă ținută în memorie. Aplicația
 * închisă la mijloc pierdea lista: pozele rămâneau pentru totdeauna cu „0 fețe”, iar Creațiile, oamenii
 * și păstrările se bazau pe asta (măsurat, 24 dec.). Aici lista se reface din bază, la pornire.
 *
 * La fel, pozele la care prima privire a amânat căutarea fețelor mici sau postura (`deepPending`).
 *
 * O poză odată, doar cu aplicația pe ecran și fără import în curs; păstratele și cele recente întâi.
 */
import { db } from '../core/db';
import { corrected } from '../core/notSo';
import { blurry } from './beauty';
import { MEASURE_VERSION, facesNotMeasured, readLongAgo } from '../core/lightAnalysis';
import { analysisPool } from '../core/workerPool';
import { contextEngine } from '../core/learning/ContextEngine';
import { applyStrictness, deriveThresholds } from '../core/scoreThresholds';
import { readLibraryScores } from '../core/importPipeline';
import { readCullingStrictness } from '../state/cullingStrictness';
import { decidePhotoStatus } from '../core/photoVerdict';
import { waitForUserIdle } from '../core/userIdle';
import { lockedFromAutoDecision } from '../core/aiDecision';
import { toView, humanChoice, useStore, writeAuto, type PhotoView } from '../state/store';
import { t } from '../i18n';

let running = false;
/** Cât se reia într-o sesiune: restul la pornirea următoare, ca bateria să nu plece pe o galerie mare. */
export const RESUME_LIMIT = 400;

/** Ce e de reluat, în ordinea în care contează pentru om. */
export function pendingFaces(photos: readonly PhotoView[], limit = RESUME_LIMIT): string[] {
  return photos
    .filter(p => (p.facesPending || p.deepPending) && !p.aside && !!p.mediaUri)
    .sort((a, b) => Number(a.deepPending === 'pose') - Number(b.deepPending === 'pose')
      || Number(b.status === 'selected') - Number(a.status === 'selected')
      || (b.capturedAt ?? b.importedAt) - (a.capturedAt ?? a.importedAt))
    .slice(0, limit).map(p => p.id);
}

/** Pozele citite cu o versiune veche: păstratele întâi (ele ajung pe coperte și felicitări), apoi cele mai noi. */
export function oldReads(photos: readonly PhotoView[], limit: number): string[] {
  return photos.filter(p => p.oldRead && !p.aside && !!p.mediaUri && p.status !== 'rejected')
    .sort((a, b) => Number(b.status === 'selected') - Number(a.status === 'selected') || (b.capturedAt ?? b.importedAt) - (a.capturedAt ?? a.importedAt))
    .slice(0, limit).map(p => p.id);
}
/** Câte poze vechi se recitesc la o deschidere: mai multe doar la încărcat, deloc sub jumătate de baterie. */
export const REREAD_CHARGING = 400, REREAD_BATTERY = 60, REREAD_MIN_LEVEL = 0.5;

/** După o actualizare: pozele vechi primesc măsurătorile de azi, câte puțin, fără să se vadă și fără mesaje. */
export async function rereadOldPhotos(): Promise<number> {
  if (!useStore.getState().photos.some(p => p.oldRead)) return 0;
  const { batteryState } = await import('./galleryReader');
  const { charging, level } = await batteryState();
  if (!charging && level < REREAD_MIN_LEVEL) return 0;
  return run(oldReads(useStore.getState().photos, charging ? REREAD_CHARGING : REREAD_BATTERY), true);
}

/**
 * `onFound`: din câteva în câteva poze, fețele găsite se pot învăța deja. Înainte așteptau tot lotul, iar omul care umbla
 * prin aplicație le găsea neînvățate la Oameni (raportat cu două filmări).
 */
export async function resumePendingFaces(limit = RESUME_LIMIT, onFound?: () => void): Promise<number> {
  return run(pendingFaces(useStore.getState().photos, limit), false, onFound);
}

const LEARN_EVERY = 5;
/** Lotul mic de după prima privire: omul umblă prin aplicație, deci pauza lungă la fiecare poză l-ar ține minute întregi. */
const SMALL_LOT = 60, SMALL_WAIT = 1500;

async function run(ids: readonly string[], old4: boolean, onFound?: () => void): Promise<number> {
  if (running || !analysisPool.analyzesFromUri()) return 0;
  if (!ids.length) return 0;
  running = true;
  let done = 0;
  let failedInARow = 0;
  const gone: string[] = [];
  try {
    const thresholds = applyStrictness(deriveThresholds(await readLibraryScores()), readCullingStrictness());
    for (const id of ids) {
      await waitForUserIdle(!old4 && ids.length <= SMALL_LOT ? SMALL_WAIT : undefined);
      const progress = useStore.getState().progress;
      // Importul are lista lui; în fundal sistemul oricum ne oprește la mijloc.
      if (document.visibilityState !== 'visible' || (progress && progress.phase !== 'finalizat')) break;
      const [photo, old] = await Promise.all([db.photos.get(id), db.analyses.get(id)]);
      if (!photo?.mediaUri || !old || !(old4 ? readLongAgo(old) : facesNotMeasured(old) || old.tilesPending || old.posePending)) continue;
      try {
        const size = { width: photo.width, height: photo.height, close: () => undefined } as unknown as ImageBitmap;
        // Doar postura lipsește: doar ea se măsoară, nu încă o analiză întreagă.
        const fresh = old4 || facesNotMeasured(old) || old.tilesPending
          ? await analysisPool.analyze(id, size, photo.mediaUri)
          : await analysisPool.measureBody(photo.mediaUri);
        // Rândul de acum, nu cel de dinaintea analizei: CLIP sau descrierea au putut scrie între timp.
        const [now, latest] = await Promise.all([db.photos.get(id), db.analyses.get(id)]);
        if (!now || !latest) continue;
        const analysis = corrected({ ...latest, ...fresh, photoId: id, facesPending: false, tilesPending: undefined, posePending: undefined,
          // Etichetele curățate de CLIP și textul citit rămân: recitirea e pentru fețe și claritate.
          ...(old4 ? { sceneTags: latest.sceneTags, sceneSemantic: latest.sceneSemantic, measured: MEASURE_VERSION } : {}) });
        const prediction = await contextEngine.predict(analysis, now.genre);
        analysis.aiScore = prediction.score;
        analysis.aiFactors = prediction.topFactors;
        analysis.aiUncertainty = prediction.uncertainty;
        analysis.aiPersonalDelta = prediction.personalDelta;
        await db.analyses.put(analysis);
        // Ce a hotărât omul și verdictul seriilor rămân.
        // La recitire, galeria omului nu se resortează: o păstrată a AI-ului coboară la „de hotărât” doar dacă se vede mișcată.
        const status = lockedFromAutoDecision(now) || now.groupId || now.aside ? now.status
          : old4 ? (now.status === 'selected' && blurry(toView(now, analysis)) ? 'review' : now.status)
          : decidePhotoStatus(prediction.score, analysis, thresholds);
        if (status !== now.status) await writeAuto([[id, { status }]]);
        // Din bază: acolo fețele și-au păstrat numele date de om (core/faceKeep.ts).
        const view = toView({ ...now, status }, await db.analyses.get(id) ?? analysis);
        useStore.setState(s => ({ photos: s.photos.map(p => (p.id !== id ? p : humanChoice(p) ? { ...view, status: p.status, aiDecided: p.aiDecided } : view)) }));
        done++;
        if (done % LEARN_EVERY === 0) onFound?.();
        failedInARow = 0;
        // Motorul merge, deci pozele care au picat înainte chiar lipsesc din telefon: nu se mai încearcă la fiecare pornire.
        for (const f of gone.splice(0)) await db.analyses.update(f, { measured: MEASURE_VERSION }).catch(() => 0);
      } catch {
        // Poza ștearsă din galerie sau motorul oprit: rămâne în așteptare, nu blochează restul.
        if (old4) gone.push(id);
        if (++failedInARow < (old4 ? 25 : 5)) continue;
        if (!done && !old4) useStore.getState().setNotice(t(useStore.getState().locale, 'calitate.facesOff'));
        break;
      }
    }
  } finally { running = false; }
  return done;
}
