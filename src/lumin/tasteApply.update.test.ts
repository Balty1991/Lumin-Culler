import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { db } from '../core/db';
import { settledAt, noteSettled } from '../core/settled';
import { useStore, type PhotoView } from '../state/store';
import { forgetTaste, trainAndApplyTaste } from './tasteApply';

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

it('„Uită ce a învățat”: gustul nu se învață la loc din alegerile vechi, doar din cele de după', async () => {
  const learned = async () => (await run([photo('a', 500)]))[0];
  expect(await learned()).toBe('review');
  // Alegerile vechi, destule ca să se antreneze din ele.
  const old = Array.from({ length: 60 }, (_, i) => photo(`v${i}`, i * 86_400_000, { status: i % 2 ? 'selected' : 'rejected', aiDecided: false, tasteP: 0.9 }));
  await db.photos.bulkPut(old as never);
  await db.analyses.bulkPut(old.map((p, i) => ({ photoId: p.id, clipEmbedding: axis.map(x => (i % 2 ? x : -x)) })) as never);
  await db.corrections.clear();
  await db.corrections.bulkAdd(old.map(p => ({ photoId: p.id, ts: 1000 })) as never);
  useStore.setState({ photos: [...old, photo('nou', 500)] } as never);
  localStorage.setItem('cp.pairs.v1', JSON.stringify([{ w: 'v1', l: 'v0', t: 1 }]));
  forgetTaste(2000);
  expect(useStore.getState().photos.some(p => p.tasteP !== undefined)).toBe(false);
  expect([localStorage.getItem('cp.taste.model.v1'), localStorage.getItem('cp.pairs.v1')]).toEqual([null, null]);
  await trainAndApplyTaste();
  expect(localStorage.getItem('cp.taste.model.v1')).toBeNull();
  expect(useStore.getState().photos.find(p => p.id === 'nou')!.status).toBe('selected');
  await db.corrections.bulkAdd(old.map(p => ({ photoId: p.id, ts: 3000 })) as never);
  await trainAndApplyTaste();
  expect(localStorage.getItem('cp.taste.model.v1')).not.toBeNull();
});

it('nota coborâtă de o bifă lipsă nu scoate poza nici după ce bifele s-au schimbat', async () => {
  const cina = (o: Partial<PhotoView>) => photo(`cina${o.aiScore}${o.aiFactors ? 's' : ''}`, 500, { status: 'review', sceneTags: ['food'], ...o });
  expect(await run([cina({ aiScore: 2, aiFactors: [{ feature: 'said', contribution: -4 }] }), cina({ aiScore: 2 })])).toEqual(['review', 'rejected']);
});
