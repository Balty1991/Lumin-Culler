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
import { facesNotMeasured } from '../core/lightAnalysis';
import { analysisPool } from '../core/workerPool';
import { contextEngine } from '../core/learning/ContextEngine';
import { applyStrictness, deriveThresholds } from '../core/scoreThresholds';
import { readLibraryScores } from '../core/importPipeline';
import { readCullingStrictness } from '../state/cullingStrictness';
import { decidePhotoStatus } from '../core/photoVerdict';
import { waitForUserIdle } from '../core/userIdle';
import { lockedFromAutoDecision } from '../core/aiDecision';
import { toView, useStore, type PhotoView } from '../state/store';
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

export async function resumePendingFaces(limit = RESUME_LIMIT): Promise<number> {
  if (running || !analysisPool.analyzesFromUri()) return 0;
  const ids = pendingFaces(useStore.getState().photos, limit);
  if (!ids.length) return 0;
  running = true;
  let done = 0;
  let failedInARow = 0;
  try {
    const thresholds = applyStrictness(deriveThresholds(await readLibraryScores()), readCullingStrictness());
    for (const id of ids) {
      await waitForUserIdle();
      const progress = useStore.getState().progress;
      // Importul are lista lui; în fundal sistemul oricum ne oprește la mijloc.
      if (document.visibilityState !== 'visible' || (progress && progress.phase !== 'finalizat')) break;
      const [photo, old] = await Promise.all([db.photos.get(id), db.analyses.get(id)]);
      if (!photo?.mediaUri || !old || !(facesNotMeasured(old) || old.tilesPending || old.posePending)) continue;
      try {
        const size = { width: photo.width, height: photo.height, close: () => undefined } as unknown as ImageBitmap;
        // Doar postura lipsește: doar ea se măsoară, nu încă o analiză întreagă.
        const fresh = facesNotMeasured(old) || old.tilesPending
          ? await analysisPool.analyze(id, size, photo.mediaUri)
          : await analysisPool.measureBody(photo.mediaUri);
        // Rândul de acum, nu cel de dinaintea analizei: CLIP sau descrierea au putut scrie între timp.
        const [now, latest] = await Promise.all([db.photos.get(id), db.analyses.get(id)]);
        if (!now || !latest) continue;
        const analysis = corrected({ ...latest, ...fresh, photoId: id, facesPending: false, tilesPending: undefined, posePending: undefined });
        const prediction = await contextEngine.predict(analysis, now.genre);
        analysis.aiScore = prediction.score;
        analysis.aiFactors = prediction.topFactors;
        analysis.aiUncertainty = prediction.uncertainty;
        analysis.aiPersonalDelta = prediction.personalDelta;
        await db.analyses.put(analysis);
        // Ce a hotărât omul și verdictul seriilor rămân.
        const status = lockedFromAutoDecision(now) || now.groupId || now.aside ? now.status : decidePhotoStatus(prediction.score, analysis, thresholds);
        if (status !== now.status) await db.photos.update(id, { status });
        const view = toView({ ...now, status }, analysis);
        useStore.setState(s => ({ photos: s.photos.map(p => (p.id === id ? view : p)) }));
        done++;
        failedInARow = 0;
      } catch {
        // Poza ștearsă din galerie sau motorul oprit: rămâne în așteptare, nu blochează restul.
        if (++failedInARow < 5) continue;
        if (!done) useStore.getState().setNotice(t(useStore.getState().locale, 'calitate.facesOff'));
        break;
      }
    }
  } finally { running = false; }
  return done;
}
