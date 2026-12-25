import { autoNameFaces, embedMissingFaces, hurryFaces } from './faceIdentity';
import { useLx } from './lxStore';

/**
 * lumin/learnFaces.ts
 * Amprentele lipsă, apoi numele recunoscute, apoi ecranele. Se cheamă după orice citire care a găsit
 * fețe noi și când omul deschide Oamenii: `now` = nu mai așteaptă până stă telefonul.
 */
export async function learnFaces(now = false): Promise<number> {
  const calm = now ? hurryFaces() : null;
  try {
    const made = await embedMissingFaces((done, total) => useLx.getState().setFaceProgress({ done, total }));
    useLx.getState().setFaceProgress(null);
    const named = await autoNameFaces().catch(() => 0);
    if (made || named) useLx.getState().bumpFaces();
    return named;
  } catch {
    useLx.getState().setFaceProgress(null);
    return 0;
  } finally { calm?.(); }
}
