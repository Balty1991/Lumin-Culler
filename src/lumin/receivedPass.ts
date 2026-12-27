import { lockedFromAutoDecision } from '../core/aiDecision';
import { db } from '../core/db';
import { mayBeReceived, maybePoster, posterText, receivedGraphicText } from '../core/received';
import { waitForUserIdle } from '../core/userIdle';
import { useStore } from '../state/store';
import { useLx } from './lxStore';

/**
 * lumin/receivedPass.ts
 * După citirea galeriei, felicitările și meme-urile primite trec la „Capturi și documente” (core/received.ts). Textul
 * se citește doar pe pozele care pot fi așa ceva, fiecare o singură dată, cele mai noi întâi; nimic nu se șterge.
 */
const PER_RUN = 300;
let running = false;

export async function receivedPass(limit = PER_RUN): Promise<number> {
  const ocr = await import('../core/nativeTextRecognition');
  if (running || !ocr.isNativeTextRecognitionAvailable()) return 0;
  running = true;
  let moved = 0;
  try {
    const todo = useStore.getState().photos
      .filter(p => !p.aside && !!p.mediaUri && !p.facesPending && (p.poster === 'maybe' || p.poster !== 'yes' && !p.receivedChecked && p.aiDecided !== false && !p.personNames.length && mayBeReceived(p)))
      .sort((a, b) => (b.capturedAt ?? b.importedAt) - (a.capturedAt ?? a.importedAt)).slice(0, limit);
    for (const { id } of todo) {
      await waitForUserIdle();
      if (useLx.getState().reader || document.visibilityState !== 'visible') break;
      const photo = await db.photos.get(id);
      if (!photo?.mediaUri || photo.aside) continue;
      let hit: boolean, poster: boolean | undefined;
      try {
        const r = await ocr.detectTextNative({ uri: photo.mediaUri, maxSide: OCR_SIDE });
        const analysis = await db.analyses.get(id);
        if (!analysis) continue;
        const k = Math.min(1, OCR_SIDE / Math.max(photo.width, photo.height, 1));
        hit = receivedGraphicText(analysis, r.blocks, photo.width * k, photo.height * k);
        if (maybePoster(analysis, photo.width, photo.height)) { poster = posterText(r.blocks, photo.width * k, photo.height * k); }
      } catch { continue; } // reîncercată data viitoare
      await db.analyses.update(id, { receivedChecked: true, ...(poster === undefined ? {} : { posterText: poster }) });
      // Între timp omul poate s-o fi hotărât.
      const now = await db.photos.get(id);
      const move = hit && !!now && !now.aside && !lockedFromAutoDecision(now);
      if (move) { await db.photos.update(id, { aside: 'received', status: 'review' }); moved++; }
      useStore.setState(s => ({ photos: s.photos.map(p => (p.id === id ? { ...p, receivedChecked: true, ...(poster === undefined ? {} : { poster: poster ? 'yes' as const : undefined }), ...(move ? { aside: 'received' as const, status: 'review' as const } : {}) } : p)) }));
    }
  } finally { running = false; }
  return moved;
}
const OCR_SIDE = 1280;
