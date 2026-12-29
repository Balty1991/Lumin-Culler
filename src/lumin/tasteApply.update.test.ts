import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { db } from '../core/db';
import { settledAt, noteSettled } from '../core/settled';
import { useStore, type PhotoView } from '../state/store';
import { trainAndApplyTaste } from './tasteApply';

/** Actualizarea de la 4.0.3: modelul de gust e deja pe telefon, iar regula „sub mijloc te întreb” e nouă. Severitate relaxată: păstrată la 56. */
const DIM = 8, axis = Array.from({ length: DIM }, (_, i) => (i ? 0 : 1));
const photo = (id: string, importedAt: number, o: Partial<PhotoView> = {}) => ({
  id, fileName: `${id}.jpg`, status: 'selected', aiDecided: true, aiScore: 56, faceCount: 0, personNames: [], sceneTags: ['mountain'], importedAt, capturedAt: importedAt, sharpness: 80, exposure: 50, ...o
}) as unknown as PhotoView;

beforeEach(async () => {
  localStorage.clear();
  await Promise.all([db.photos.clear(), db.analyses.clear(), db.clipEmbeddings.clear()]);
});

async function run(photos: PhotoView[]): Promise<string[]> {
  localStorage.setItem('cp.taste.model.v1', JSON.stringify({ w: axis.map(x => -0.85 * x), b: 0, ca: 1, cb: 0, n: 200, accuracy: 0.9 }));
  await db.photos.bulkPut(photos as never);
  await db.analyses.bulkPut(photos.map(p => ({ photoId: p.id, clipEmbedding: axis })) as never);
  useStore.setState({ photos, collections: [] } as never);
  await trainAndApplyTaste();
  return useStore.getState().photos.map(p => p.status);
}

it('ce păstrase AI-ul înainte de actualizare rămâne păstrat; la pozele de după, te întreabă', async () => {
  noteSettled(true, 1000);
  noteSettled(true, 9999); // a doua pornire nu mută clipa
  expect(settledAt()).toBe(1000);
  expect(await run([photo('luca-munte', 500), photo('nou', 2000)])).toEqual(['selected', 'review']);
});

it('o instalare nouă nu are ce proteja', async () => {
  noteSettled(false, 1000);
  expect(settledAt()).toBe(0);
  expect(await run([photo('a', 500)])).toEqual(['review']);
});
