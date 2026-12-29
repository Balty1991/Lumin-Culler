/**
 * core/firstLookSeries.test.ts
 * Completarea din fundal de după prima privire nu are voie să pună la loc al doilea cadru al seriei.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 100, height: 80, close: () => {} }) as unknown as ImageBitmap));
const originalCreateElement = document.createElement.bind(document);
vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
  if (tag !== 'canvas') return originalCreateElement(tag);
  const canvas = originalCreateElement('canvas') as HTMLCanvasElement;
  Object.defineProperty(canvas, 'getContext', {
    value: () => ({ drawImage: () => {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(1, w * h) * 4) }) })
  });
  Object.defineProperty(canvas, 'toBlob', { value: (cb: (b: Blob | null) => void) => cb(new Blob(['x'], { type: 'image/jpeg' })) });
  Object.defineProperty(canvas, 'toDataURL', { value: () => 'data:image/jpeg;base64,AA' });
  return canvas;
});

let fullAnalysis: Record<string, unknown> = {};
let fromUri = false;
const defaultAnalyze = async (photoId: string): Promise<Record<string, unknown>> => ({
  photoId, faces: [], faceCount: 0, knownFaceCount: 0, strangerCount: 0, bestSmile: 0, allEyesOpen: true,
  sharpness: 5, exposure: 8, sceneType: 'landscape', aiScore: 0, analyzedAt: Date.now(), sceneTags: ['mountain'], ...fullAnalysis
});
const analyze = vi.fn(defaultAnalyze);
const pose = vi.fn(async (_uri: string) => true);
vi.mock('./workerPool', async () => {
  const actual = await vi.importActual<typeof import('./workerPool')>('./workerPool');
  return {
    ...actual,
    analysisPool: {
      waitWhileUiHeld: async () => undefined, size: 1, init: vi.fn(async () => {}), setKnownPersons: vi.fn(async () => {}),
      measureBody: async (uri: string) => ({ bodyCroppedAtEdge: await pose(uri), bodyWhole: false }), analyzesFromUri: () => fromUri, analyze: async (id: string, _b?: ImageBitmap, _uri?: string, o?: { skipPose?: boolean }) => { return { ...(await analyze(id)), ...(o?.skipPose ? { posePending: true } : {}) }; }
    }
  };
});
vi.mock('./learning/ContextEngine', () => ({
  contextEngine: {
    init: vi.fn(async () => {}),
    predict: vi.fn(async () => ({ score: 80, probability: 0.8, contextKey: 'k', confidence: 'cold', topFactors: [] })),
    learnedWeight: vi.fn(async () => 0)
  },
  landscapeSharpness: (n: number) => Math.pow(Math.max(0, n) / 100, 0.6)
}));
vi.mock('./hashComparePool', () => ({ groupPhotosByHash: vi.fn(async (hs: { id: string }[]) => ({ groups: hs.length > 1 ? [{ groupId: 'g-1', memberIds: hs.map(h => h.id), bestId: hs[0].id }] : [], totalGroups: 1 })) }));
vi.mock('./nativeFaceDetection', () => ({ isNativeFaceDetectionAvailable: () => false, detectFacesNative: vi.fn() }));

import { importFiles } from './importPipeline';
import { db } from './db';

const jpeg = (name: string) => new File(['bytes'], name, { type: 'image/jpeg' });

beforeEach(async () => {
  await Promise.all([db.photos.clear(), db.analyses.clear()]);
  analyze.mockClear();
  pose.mockClear();
  analyze.mockImplementation(defaultAnalyze);
  fullAnalysis = {};
  fromUri = false;
});


describe('seria la prima privire', () => {
  for (const firstLook of [false, true]) {
    it(`un singur cadru păstrat (firstLook=${firstLook})`, async () => {
      fromUri = true;
      fullAnalysis = { faceCount: 1, sharpness: 90, exposure: 50, bestSmile: .5, faces: [{ box: [0, 0, .5, .5], faceScore: 1, smile: .5, eyesOpen: { left: 1, right: 1 }, isBlinking: false }] };
      await importFiles([jpeg('a.jpg'), jpeg('b.jpg')], () => {}, () => {}, undefined, undefined, undefined, undefined, ['content://m/1', 'content://m/2'], undefined, { firstLook });
      const rows = await db.photos.toArray();
      expect(rows.every(r => r.groupId === 'g-1')).toBe(true);
      expect(rows.filter(r => r.status === 'selected')).toHaveLength(1);
      expect((await db.analyses.toArray()).every(a => a.facesPending === false)).toBe(true);
    });
  }
});

const faces = { faceCount: 1, sharpness: 90, exposure: 50, bestSmile: .5, faces: [{ box: [0, 0, .5, .5], faceScore: 1, smile: .5, eyesOpen: { left: 1, right: 1 }, isBlinking: false }] };
const twoShots = (options: Parameters<typeof importFiles>[9], onPhoto: Parameters<typeof importFiles>[2] = () => {}) =>
  importFiles([jpeg('a.jpg'), jpeg('b.jpg')], () => {}, onPhoto, undefined, undefined, undefined, undefined, ['content://m/1', 'content://m/2'], undefined, options);

describe('completarea din fundal a primei priviri', () => {
  it('postura se măsoară singură: o analiză completă pe poză, nu două', async () => {
    fromUri = true; fullAnalysis = faces;
    await twoShots({ firstLook: true });
    expect(analyze).toHaveBeenCalledTimes(2);
    expect(pose.mock.calls.map(c => c[0]).sort()).toEqual(['content://m/1', 'content://m/2']);
    const rows = await db.analyses.toArray();
    expect(rows.every(a => a.bodyCroppedAtEdge === true && !a.posePending && a.faceCount === 1)).toBe(true);
  });

  it('un model de postură care dă greș lasă analiza și verdictul cum erau', async () => {
    fromUri = true; fullAnalysis = faces;
    pose.mockRejectedValue(new Error('fără model'));
    await twoShots({ firstLook: true });
    pose.mockImplementation(async () => true);
    expect((await db.photos.toArray()).filter(r => r.status === 'selected')).toHaveLength(1);
    expect((await db.analyses.toArray()).every(a => a.faceCount === 1 && a.bodyCroppedAtEdge === undefined)).toBe(true);
  });

  it('când anunță verdictele, ecranul a primit deja seria hotărâtă', async () => {
    fromUri = true; fullAnalysis = faces;
    const seen = new Map<string, string>();
    let atReady: string[] = [];
    await twoShots({ firstLook: true, onVerdicts: r => { void r.then(() => { atReady = [...seen.values()].sort(); }); } }, item => { seen.set(item.photo.id, item.photo.status); });
    expect(atReady.filter(s => s === 'selected')).toHaveLength(1);
  });
});

it('gruparea nu scrie peste ce a ales omul între timp', async () => {
  fromUri = true; fullAnalysis = faces;
  const read = db.photos.bulkGet.bind(db.photos);
  let chosen = '';
  const spy = vi.spyOn(db.photos, 'bulkGet').mockImplementation((async (ids: string[]) => {
    const out = await read(ids);
    // Omul alege al doilea cadru după ce gruparea a citit rândurile, înainte să scrie.
    if (!chosen && ids.length === 2) { chosen = ids[1]; await db.photos.update(chosen, { status: 'selected', aiDecided: false, rating: 5 }); }
    return out;
  }) as never);
  await twoShots({});
  spy.mockRestore();
  expect(chosen).not.toBe('');
  expect(await db.photos.get(chosen)).toMatchObject({ status: 'selected', aiDecided: false, rating: 5, groupId: 'g-1' });
});
