import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { db, type AnalysisRecord, type PhotoRecord } from '../core/db';
import { useStore } from './store';

const photo = { id: 'r1', projectId: 'p', fileName: 'a.jpg', status: 'review', aiDecided: true, importedAt: 1, capturedAt: 1, width: 10, height: 10, groupId: '', dHash: '' } as unknown as PhotoRecord;
const analysis = { photoId: 'r1', faces: [], faceCount: 0, sharpness: 80, exposure: 50, aiScore: 60, aiFactors: [], sceneTags: [] } as unknown as AnalysisRecord;

beforeEach(async () => {
  await db.photos.put(photo); await db.analyses.put(analysis);
  useStore.setState({ locale: 'ro', photos: [photo as never], notice: null });
});

it('recalcularea din fundal nu spune nimic', async () => {
  expect((await useStore.getState().rescorePhotos()).total).toBe(1);
  expect(useStore.getState().notice).toBeNull();
});
it('cerută de om, răspunde pe înțeles', async () => {
  await useStore.getState().rescorePhotos({ asked: true });
  expect(useStore.getState().notice).toBeTruthy();
  expect(useStore.getState().notice).not.toMatch(/starea|\{/);
});
