/**
 * core/importSafety.test.ts
 * Treapta ușoară a importului (poza fără vecini) nu scoate singură o poză: „neclară” sau
 * „întunecată” de pe miniatură trimite poza la analiza completă, care hotărăște cu plasa de
 * siguranță întreagă (oameni, animale, CLIP). Găsit la QA: un portret singur, întunecat,
 * ajungea la „Nu păstrez” fără să se fi căutat vreo față.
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
const seenUris: (string | undefined)[] = [];
const defaultAnalyze = async (photoId: string): Promise<Record<string, unknown>> => ({
  photoId, faces: [], faceCount: 0, knownFaceCount: 0, strangerCount: 0, bestSmile: 0, allEyesOpen: true,
  sharpness: 5, exposure: 8, sceneType: 'landscape', aiScore: 0, analyzedAt: Date.now(), sceneTags: ['mountain'], ...fullAnalysis
});
const analyze = vi.fn(defaultAnalyze);
vi.mock('./workerPool', async () => {
  const actual = await vi.importActual<typeof import('./workerPool')>('./workerPool');
  return {
    ...actual,
    analysisPool: {
      waitWhileUiHeld: async () => undefined, size: 1, init: vi.fn(async () => {}), setKnownPersons: vi.fn(async () => {}),
      analyzesFromUri: () => fromUri, analyze: (id: string, bitmap?: ImageBitmap, uri?: string) => { seenUris.push(uri); return analyze(id); }
    }
  };
});
vi.mock('./learning/ContextEngine', () => ({
  contextEngine: {
    init: vi.fn(async () => {}),
    predict: vi.fn(async () => ({ score: 8, probability: 0.1, contextKey: 'k', confidence: 'cold', topFactors: [] })),
    learnedWeight: vi.fn(async () => 0)
  },
  landscapeSharpness: (n: number) => Math.pow(Math.max(0, n) / 100, 0.6)
}));
vi.mock('./hashComparePool', () => ({ groupPhotosByHash: vi.fn(async () => ({ groups: [], totalGroups: 0 })) }));
vi.mock('./nativeFaceDetection', () => ({ isNativeFaceDetectionAvailable: () => false, detectFacesNative: vi.fn() }));

import { importFiles } from './importPipeline';
import { db } from './db';

const jpeg = (name: string) => new File(['bytes'], name, { type: 'image/jpeg' });

beforeEach(async () => {
  await Promise.all([db.photos.clear(), db.analyses.clear()]);
  analyze.mockClear();
  analyze.mockImplementation(defaultAnalyze);
  fullAnalysis = {};
  fromUri = false;
  seenUris.length = 0;
});

describe('poza singură, „ratată” pe miniatură', () => {
  it('cu un om găsit de analiza completă rămâne „de decis”, nu „Nu păstrez”', async () => {
    fullAnalysis = { faceCount: 1, faces: [{ box: [0, 0, 1, 1] }] };
    const seen: string[] = [];
    await importFiles([jpeg('portret.jpg')], () => {}, item => seen.push(item.photo.status));
    expect(analyze).toHaveBeenCalledTimes(1);
    expect(seen).not.toContain('rejected');
    expect((await db.photos.toArray())[0].status).toBe('review');
  });

  it('analiza completă din fundal nu rescrie ce a hotărât omul între timp', async () => {
    fullAnalysis = { sharpness: 90, exposure: 50, faceCount: 1, faces: [{ box: [0, 0, 1, 1] }] };
    let first = true;
    analyze.mockImplementation(async (photoId: string) => {
      // Omul apasă „Nu păstrez” pe prima poză cât rulează analiza ei completă.
      if (first) { first = false; await db.photos.update(photoId, { status: 'rejected', aiDecided: false }); }
      return defaultAnalyze(photoId);
    });
    await importFiles([jpeg('a.jpg'), jpeg('b.jpg')], () => {}, () => {});
    const rows = await db.photos.toArray();
    expect(rows.filter(r => r.aiDecided === false)).toHaveLength(1);
    expect(rows.find(r => r.aiDecided === false)?.status).toBe('rejected');
  });

  it('fără oameni și cu nota foarte mică (aici 8): „Nu păstrez” (nu se șterge), după analiza completă', async () => {
    await importFiles([jpeg('cer.jpg')], () => {}, () => {});
    expect(analyze).toHaveBeenCalledTimes(1);
    expect((await db.photos.toArray())[0].status).toBe('rejected');
  });

  it('fără oameni, dar cu un om după etichete (din spate): rămâne „de decis”', async () => {
    fullAnalysis = { sceneTags: ['child'] };
    await importFiles([jpeg('copil.jpg')], () => {}, () => {});
    expect((await db.photos.toArray())[0].status).toBe('review');
  });
});

describe('data pozei fără EXIF', () => {
  it('o captură aleasă acum ia data din nume, nu momentul alegerii', async () => {
    const shot = new File(['bytes'], 'Screenshot_20261125-100000.png', { type: 'image/png', lastModified: Date.now() });
    await importFiles([shot], () => {}, () => {});
    const row = (await db.photos.toArray())[0];
    expect(row.capturedAt).toBe(new Date(2026, 10, 25, 10, 0, 0).getTime());
    expect(row.capturedAtExact).toBe(false);
  });
});

describe('analiza completă pe telefon', () => {
  it('nu mai decodează fișierul în pagină când analiza nativă citește poza din galerie', async () => {
    const decodeCalls = vi.mocked(createImageBitmap);
    fullAnalysis = { faceCount: 1, faces: [{ box: [0, 0, 1, 1] }] };
    decodeCalls.mockClear();
    await importFiles([jpeg('a.jpg')], () => {}, () => {}, undefined, undefined, undefined, undefined, ['content://media/1']);
    const withDecode = decodeCalls.mock.calls.length;
    await Promise.all([db.photos.clear(), db.analyses.clear()]);
    fromUri = true;
    decodeCalls.mockClear();
    await importFiles([jpeg('b.jpg')], () => {}, () => {}, undefined, undefined, undefined, undefined, ['content://media/2']);
    expect(analyze).toHaveBeenCalledTimes(2);
    expect(decodeCalls.mock.calls.length).toBeLessThan(withDecode);
    expect(seenUris).toEqual(['content://media/1', 'content://media/2']);
    // Plasa rămâne: poza cu un om tot „de decis”, nu „Nu păstrez”.
    expect((await db.photos.toArray())[0].status).toBe('review');
  });
});
