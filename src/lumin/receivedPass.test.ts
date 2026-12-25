import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { db } from '../core/db';
import { useStore, type PhotoView } from '../state/store';
import { receivedPass } from './receivedPass';
import { personalWhyFull } from './why';
import { t } from '../i18n';

const read = vi.hoisted(() => ({ asked: [] as string[] }));
vi.mock('../core/nativeTextRecognition', () => ({
  isNativeTextRecognitionAvailable: () => true,
  detectTextNative: async ({ uri }: { uri: string }) => {
    read.asked.push(uri);
    return { textCoverage: 0, blocks: /card/.test(uri) ? [{ text: 'Crăciun\nFericit!', box: { left: 100, top: 400, width: 760, height: 300 } }] : [] };
  }
}));

const add = async (id: string, extra: Partial<PhotoView> = {}, analysis: object = {}) => {
  const photo = { id, fileName: `${id}.jpg`, mediaUri: `content://${id}`, width: 960, height: 1280, status: 'selected', aiDecided: true, importedAt: 1, ...extra };
  await db.photos.put(photo as never);
  await db.analyses.put({ photoId: id, faceCount: 0, faces: [], ...analysis } as never);
  return { ...photo, faceCount: 0, personNames: [], ...analysis } as unknown as PhotoView;
};
beforeEach(async () => { read.asked = []; await db.photos.clear(); await db.analyses.clear(); });

it('felicitarea primită trece deoparte; poza ta și ce ai hotărât tu rămân pe loc; nimic nu se citește de două ori', async () => {
  useStore.setState({ photos: [await add('card'), await add('lac'), await add('card-ales', { aiDecided: false }), await add('card-aparat', {}, { cameraMake: 'Xiaomi' })] });
  expect(await receivedPass()).toBe(1);
  const by = (id: string) => useStore.getState().photos.find(p => p.id === id)!;
  expect([by('card').aside, by('lac').aside, by('card-ales').aside, by('card-aparat').aside]).toEqual(['received', undefined, undefined, undefined]);
  expect((await db.photos.get('card'))).toMatchObject({ aside: 'received', status: 'review' });
  expect(read.asked.sort()).toEqual(['content://card', 'content://lac']);
  await receivedPass();
  expect(read.asked).toHaveLength(2);
  // Nu e o captură de ecran și nici nu se spune așa.
  expect(personalWhyFull(by('card') as never, { loved: [], subjects: [] } as never, (k, v) => t('ro', k, v)).sentence).toBe('Am pus-o deoparte: e o felicitare sau o glumă primită, nu o poză făcută de tine.');
});
