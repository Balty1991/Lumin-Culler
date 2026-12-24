/**
 * core/importFiles.test.ts
 * Bucla de import in sine (importFiles/processOne) — pana la acest audit avea
 * ZERO acoperire: importPipeline.test.ts testeaza doar functiile pure din jur
 * (decidePhotoStatus/toHashInput), iar prioritizeFacesFirst.test.ts doar
 * pre-scanarea. Aici mock-uim tot ce atinge platforma (canvas, Dexie, worker
 * pool, ContextEngine, gruparea dHash) si verificam contabilitatea buclei:
 * ce se intampla cand o poza esueaza, ce raman in urma ei, si ce se raporteaza.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ── platforma (jsdom nu are nimic din astea) ────────────────────────────────
const failingDecodeNames = new Set<string>();
vi.stubGlobal('createImageBitmap', vi.fn(async (src: unknown) => {
  const name = src instanceof File ? src.name : '';
  if (failingDecodeNames.has(name)) throw new Error('decode esuata (test)');
  return { width: 100, height: 80, close: () => {} } as unknown as ImageBitmap;
}));

const originalCreateElement = document.createElement.bind(document);
vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
  if (tag !== 'canvas') return originalCreateElement(tag);
  const canvas = originalCreateElement('canvas') as HTMLCanvasElement;
  Object.defineProperty(canvas, 'getContext', {
    value: () => ({
      drawImage: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(9 * 8 * 4) })
    })
  });
  Object.defineProperty(canvas, 'toBlob', {
    value: (cb: (b: Blob | null) => void) => cb(new Blob(['x'], { type: 'image/jpeg' }))
  });
  Object.defineProperty(canvas, 'toDataURL', { value: () => 'data:image/jpeg;base64,AA' });
  return canvas;
});

// ── Dexie ───────────────────────────────────────────────────────────────────
const putCalls: string[] = [];
/** Ce e deja in biblioteca — citit de importFiles ca sa nu reimporte acelasi fisier. */
const existingPhotos: { fileName: string; sizeBytes?: number; mediaUri?: string }[] = [];
vi.mock('./db', () => {
  const table = (name: string) => ({
    each: vi.fn(async (cb: (row: unknown) => void) => {
      if (name === 'photos') existingPhotos.forEach(cb);
    }),
    put: vi.fn(async () => { putCalls.push(name); }),
    get: vi.fn(async () => undefined),
    delete: vi.fn(async () => {}),
    bulkGet: vi.fn(async (ids: string[]) => ids.map(() => undefined)),
    bulkPut: vi.fn(async () => {}),
    toArray: vi.fn(async () => []),
    where: () => ({ equals: () => ({ toArray: async () => [] }) }),
    orderBy: () => ({ keys: async () => [] })
  });
  return {
    db: {
      photos: table('photos'), thumbnails: table('thumbnails'), previews: table('previews'),
      analyses: table('analyses'), fileHandles: table('fileHandles'),
      originals: table('originals'), persons: table('persons'),
      transaction: async (_mode: string, _tables: unknown, fn: () => Promise<void>) => fn()
    }
  };
});

// ── analiza AI ──────────────────────────────────────────────────────────────
const failingAnalysisNames = new Set<string>();
let analyzedCount = 0;
vi.mock('./workerPool', async () => {
  const actual = await vi.importActual<typeof import('./workerPool')>('./workerPool');
  return {
    ...actual,
    analysisPool: {
      waitWhileUiHeld: async () => undefined,
      size: 1,
      init: vi.fn(async () => {}),
      setKnownPersons: vi.fn(async () => {}),
      analyzesFromUri: () => false,
      analyze: vi.fn(async (photoId: string) => {
        analyzedCount++;
        if (failingAnalysisNames.has(photoId)) throw new Error('analiza esuata (test)');
        return {
          photoId, faces: [], faceCount: 1, knownFaceCount: 0, strangerCount: 1,
          bestSmile: 0.5, allEyesOpen: true, sharpness: 80, exposure: 50,
          sceneType: 'portrait', aiScore: 0, analyzedAt: Date.now(), sceneTags: ['dog']
        };
      })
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

vi.mock('./hashComparePool', () => ({
  groupPhotosByHash: vi.fn(async () => ({ groups: [], totalGroups: 0 }))
}));

vi.mock('./nativeFaceDetection', () => ({
  isNativeFaceDetectionAvailable: () => false,
  detectFacesNative: vi.fn()
}));

import { importFiles, originalFiles, originalHandles, createCancelToken, type ImportProgress } from './importPipeline';
import type { FileSystemFileHandleLike } from './filePicker';

function jpeg(name: string): File {
  return new File(['bytes'], name, { type: 'image/jpeg' });
}

/** Analiza mock-uita e cheita pe photoId (UUID generat in processOne) — o legam de nume prin ordinea de apel. */
function failAnalysisForNthAnalyzed(): void { /* vezi testele care folosesc failingDecodeNames in schimb */ }

describe('importFiles — contabilitate si curatenie', () => {
  beforeEach(() => {
    failingDecodeNames.clear();
    failingAnalysisNames.clear();
    existingPhotos.length = 0;
    putCalls.length = 0;
    analyzedCount = 0;
    originalFiles.clear();
    originalHandles.clear();
    failAnalysisForNthAnalyzed();
  });

  it('motorul de fețe nu pornește: omul află, iar nicio poză nu rămâne aprobată', async () => {
    const { analysisPool } = await import('./workerPool');
    const analyze = vi.mocked(analysisPool.analyze);
    const works = analyze.getMockImplementation()!;
    analyze.mockImplementation(async () => { throw new Error('motorul nu a pornit'); });
    try {
      const last = new Map<string, string>();
      const off = vi.fn();
      const files = ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'].map(jpeg);
      await importFiles(files, () => {}, item => { last.set(item.photo.fileName, item.photo.status); }, undefined, undefined, undefined, undefined, undefined, undefined, { onFacesOff: off });
      expect([...last.values()]).toEqual(['review', 'review', 'review', 'review']);
      expect(off).toHaveBeenCalledTimes(1);
      const ok = vi.fn();
      analyze.mockImplementation(works);
      await importFiles([jpeg('e.jpg')], () => {}, () => {}, undefined, undefined, undefined, undefined, undefined, undefined, { onFacesOff: ok });
      expect(ok).not.toHaveBeenCalled();
    } finally { analyze.mockImplementation(works); }
  });

  it('importa pozele valide si le raporteaza prin onPhoto', async () => {
    const progress: ImportProgress[] = [];
    const photos: string[] = [];
    await importFiles([jpeg('a.jpg'), jpeg('b.jpg')], p => progress.push(p), item => photos.push(item.photo.fileName));

    // O a doua emisie a primei poze e upgrade-ul, când a doua cadru o face rafală.
    expect([...new Set(photos)].sort()).toEqual(['a.jpg', 'b.jpg']);
    expect(progress[progress.length - 1].phase).toBe('finalizat');
    expect(progress[progress.length - 1].warning).toBeUndefined();
    expect(originalFiles.size).toBe(2);
  });

  /**
   * Bug real gasit de auditul QA (scurgere de memorie) — vezi comentariul de
   * la finalul lui processOne in importPipeline.ts. Inainte, `originalFiles`
   * era populat INAINTE de decodare/analiza/scriere, deci fiecare poza esuata
   * lasa in urma un File cu un UUID pe care nicio inregistrare din DB nu-l
   * referentiaza — adica pe care nici clearSession, nici syncOriginal, nici
   * stergerea pozelor respinse nu-l mai puteau curata vreodata.
   */
  it('NU lasa in urma File-uri "fantoma" pentru pozele care esueaza la decodare', async () => {
    failingDecodeNames.add('corupta.jpg');
    const photos: string[] = [];
    const progress: ImportProgress[] = [];
    await importFiles([jpeg('corupta.jpg'), jpeg('buna.jpg')], p => progress.push(p), i => photos.push(i.photo.fileName));

    expect(photos).toEqual(['buna.jpg']);
    expect(originalFiles.size).toBe(1);
    expect([...originalFiles.values()].map(f => f.name)).toEqual(['buna.jpg']);
  });

  it('NU lasa in urma handle-uri "fantoma" pentru pozele care esueaza', async () => {
    failingDecodeNames.add('corupta.jpg');
    const handle = {} as FileSystemFileHandleLike;
    await importFiles(
      [jpeg('corupta.jpg'), jpeg('buna.jpg')], () => {}, () => {},
      undefined, undefined, undefined, [handle, handle]
    );

    expect(originalHandles.size).toBe(1);
  });

  it('raporteaza cate poze au esuat, cu motivul real, fara sa opreasca restul lotului', async () => {
    failingDecodeNames.add('c1.jpg');
    failingDecodeNames.add('c2.jpg');
    const progress: ImportProgress[] = [];
    await importFiles([jpeg('c1.jpg'), jpeg('c2.jpg'), jpeg('ok.jpg')], p => progress.push(p), () => {});

    const final = progress[progress.length - 1];
    expect(final.phase).toBe('finalizat');
    expect(final.warning).toEqual({ key: 'import.warn.someFailed.reason', params: expect.objectContaining({ count: 2, total: 3 }) });
    expect(final.warning?.params?.reasons).toContain('decode esuata (test)');
  });

  it('semnaleaza explicit cand niciun fisier ales nu are format suportat', async () => {
    const progress: ImportProgress[] = [];
    const groups = await importFiles([new File(['x'], 'clip.mp4', { type: 'video/mp4' })], p => progress.push(p), () => {});

    expect(groups.size).toBe(0);
    expect(progress[progress.length - 1].warning?.key).toBe('import.warn.noSupportedFormat');
    expect(originalFiles.size).toBe(0);
  });

  it('semnaleaza fisierele sarite dintr-o selectie MIXTA, fara sa le confunde cu esecuri', async () => {
    const progress: ImportProgress[] = [];
    await importFiles(
      [jpeg('a.jpg'), new File(['x'], 'clip.mp4', { type: 'video/mp4' })],
      p => progress.push(p), () => {}
    );

    const final = progress[progress.length - 1];
    expect(final.total).toBe(1); // totalul e al pozelor REALE, nu al fisierelor alese
    expect(final.warning?.key).toBe('import.warn.skipped.one');
  });

  it('opreste lotul la anulare si raporteaza cate poze apucasera sa fie procesate', async () => {
    const token = createCancelToken();
    const progress: ImportProgress[] = [];
    const files = Array.from({ length: 8 }, (_, i) => jpeg(`p${i}.jpg`));

    await importFiles(files, p => {
      progress.push(p);
      if (p.phase === 'analiza' && p.done >= 2) token.cancelled = true;
    }, () => {}, token);

    const final = progress[progress.length - 1];
    expect(final.warning?.key).toBe('import.warn.cancelled');
    expect(analyzedCount).toBeLessThan(files.length);
    // Bug raportat: notificarea spunea 6 cand pe ecran erau 9. Cifra din mesaj
    // trebuie sa fie exact ultimul `done` raportat prin progres, nu cel de la
    // momentul in care primul fir a observat anularea.
    const analysisTicks = progress.filter(p => p.phase === 'analiza');
    const lastAnalysisDone = analysisTicks[analysisTicks.length - 1]?.done;
    expect(final.warning?.params?.done).toBe(lastAnalysisDone);
    expect(final.outcome?.total).toBe(lastAnalysisDone);
  });

  /**
   * Anularea apasata cat timp se incarca modelele AI (~105 s la prima pornire).
   * Pana la runda asta, `cancelled` se citea DOAR in bucla de analiza: omul
   * apasa si nu se intampla nimic pana cand modelele terminau oricum. Aici
   * token-ul e deja anulat inainte de apel — echivalentul unei apasari in prima
   * secunda — si nicio poza nu are voie sa mai fie analizata.
   */
  it('anularea din faza de incarcare opreste importul inainte de analiza', async () => {
    const token = createCancelToken();
    token.cancelled = true;
    const progress: ImportProgress[] = [];
    const files = Array.from({ length: 5 }, (_, i) => jpeg(`p${i}.jpg`));

    const groups = await importFiles(files, p => progress.push(p), () => {}, token);

    expect(analyzedCount).toBe(0);
    expect(groups.size).toBe(0);
    const final = progress[progress.length - 1];
    expect(final.phase).toBe('finalizat');
    expect(final.warning?.key).toBe('import.warn.cancelled');
  });

  /**
   * Bug reprodus la audit: 20 de poze, anulare la a 9-a, aceleasi 20 alese din
   * nou -> 29 de poze in biblioteca. Scanarea rapida compara lotul doar cu el
   * insusi; biblioteca n-o citea nimeni.
   */
  it('sare peste fisierele pe care biblioteca le are deja', async () => {
    const a = jpeg('a.jpg');
    existingPhotos.push({ fileName: 'a.jpg', sizeBytes: a.size });
    const photos: string[] = [];
    const progress: ImportProgress[] = [];

    await importFiles([a, jpeg('b.jpg')], p => progress.push(p), i => photos.push(i.photo.fileName));

    expect(photos).toEqual(['b.jpg']);
    const final = progress[progress.length - 1];
    expect(final.warning?.key).toBe('import.warn.alreadyInLibrary.one');
    expect(final.outcome?.skipped).toBe(1);
  });

  it('cu tot lotul deja importat nu porneste nici macar analiza', async () => {
    const a = jpeg('a.jpg');
    existingPhotos.push({ fileName: 'a.jpg', sizeBytes: a.size });
    const progress: ImportProgress[] = [];

    const groups = await importFiles([a], p => progress.push(p), () => {});

    expect(analyzedCount).toBe(0);
    expect(groups.size).toBe(0);
    expect(progress[progress.length - 1].warning?.key).toBe('import.warn.allAlreadyInLibrary');
  });

  it('scrie toate tabelele unei poze in aceeasi tranzactie (photo + miniatura + preview + analiza)', async () => {
    await importFiles([jpeg('a.jpg')], () => {}, () => {});
    expect(putCalls).toEqual(expect.arrayContaining(['photos', 'thumbnails', 'previews', 'analyses']));
  });

  it('o poza SINGURA primeste si ea analiza completa, in trecerea amanata de dupa import (T4)', async () => {
    // O singura poza in lot = fara perechi, fara serie: inainte de T4 ramanea
    // doar cu analiza usoara (analyzedCount 0). In modul de test trecerea
    // amanata e asteptata, deci la intoarcere analiza completa a rulat.
    await importFiles([jpeg('singura.jpg')], () => {}, () => {});
    expect(analyzedCount).toBe(1);
  });
});
