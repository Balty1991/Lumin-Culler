import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, type AnalysisRecord, type PhotoRecord } from './db';
import { buildLibraryIndex } from './alreadyImported';
import { readLibraryScores } from './importPipeline';
import { beginLibrarySession, endLibrarySession, librarySnapshot, touchLibrarySession } from './librarySession';

const photo = (i: number, extra: Partial<PhotoRecord> = {}): PhotoRecord => ({
  id: `p${i}`, fileName: `IMG_${i}.jpg`, importedAt: 1, status: 'review', width: 10, height: 10,
  dHash: i % 7 === 0 ? '' : (i * 2654435761 >>> 0).toString(16).padStart(16, '0'), sizeBytes: 1000 + i,
  mediaUri: i % 5 === 0 ? undefined : `content://m/${i}`, groupId: '', ...extra
} as unknown as PhotoRecord);
const analysis = (i: number, score?: number): AnalysisRecord => ({
  photoId: `p${i}`, faces: [], faceCount: 0, sceneType: 'detail', sharpness: 50, exposure: 50, ...(score === undefined ? {} : { aiScore: score })
} as unknown as AnalysisRecord);

/** Ce citea importul direct din bază, per pachet (trecerile A, B, C). */
async function fromDb() {
  const photos = await db.photos.toArray();
  const index = buildLibraryIndex(photos);
  const hashes = ((await db.photos.orderBy('dHash').keys()) as string[]).filter(h => typeof h === 'string' && h.length > 0);
  return { uris: [...index.uris].sort(), names: [...index.namesAndSizes].sort(), scores: await readLibraryScores(), hashes: hashes.sort() };
}
async function fromSession() {
  const s = await librarySnapshot();
  expect(s).not.toBeNull();
  return { uris: [...s!.index.uris].sort(), names: [...s!.index.namesAndSizes].sort(), scores: s!.scores, hashes: [...s!.hashes].sort() };
}
async function addBatch(from: number, n: number) {
  const ps = Array.from({ length: n }, (_, k) => photo(from + k));
  await db.photos.bulkPut(ps);
  await db.analyses.bulkPut(ps.map((p, k) => analysis(from + k, k % 9 === 0 ? undefined : (from + k) % 100)));
  for (const p of ps) touchLibrarySession(p.id);
}

beforeEach(async () => {
  endLibrarySession();
  await db.open();
  await Promise.all([db.photos.clear(), db.analyses.clear()]);
});

describe('indexul de sesiune al bibliotecii (val 16, D)', () => {
  it('fără sesiune: null (importul citește baza ca înainte)', async () => {
    expect(await librarySnapshot()).toBeNull();
  });

  it('după fiecare pachet, indexul de sesiune ≡ citirea din bază', async () => {
    await addBatch(0, 120);
    beginLibrarySession();
    expect(await fromSession()).toEqual(await fromDb());
    for (let b = 0; b < 4; b++) {
      await addBatch(1000 + b * 40, 40);
      expect(await fromSession()).toEqual(await fromDb());
    }
  });

  it('scorul schimbat de analiza grea a unui pachet recent intră în praguri', async () => {
    beginLibrarySession();
    await librarySnapshot();
    await addBatch(0, 30);
    await librarySnapshot();
    await db.analyses.update('p3', { aiScore: 97 }); // analiza grea, după pachet
    await addBatch(100, 10);
    expect(await fromSession()).toEqual(await fromDb());
  });

  it('o ștergere în timpul citirii reconstruiește indexul din bază', async () => {
    await addBatch(0, 50);
    beginLibrarySession();
    await librarySnapshot();
    await db.photos.bulkDelete(['p1', 'p2']);
    await db.analyses.bulkDelete(['p1', 'p2']);
    expect(await fromSession()).toEqual(await fromDb());
  });

  it('indexul dat importului e o copie: fișierele lotului nu intră în sesiune înainte să fie scrise', async () => {
    await addBatch(0, 5);
    beginLibrarySession();
    const s = await librarySnapshot();
    s!.index.uris.add('content://nescris');
    expect((await librarySnapshot())!.index.uris.has('content://nescris')).toBe(false);
  });
});
