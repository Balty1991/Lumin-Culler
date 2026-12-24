/** Finalul primei priviri: ce așteaptă omul și ce se face după. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ faces: [] as (() => void)[], embed: vi.fn(), list: [] as { uri: string; name: string; capturedAt: number }[] }));
vi.mock('../core/nativeMediaLibrary', async orig => ({
  ...(await orig<typeof import('../core/nativeMediaLibrary')>()),
  isNativeMediaLibraryAvailable: () => true, allowGalleryPrompt: () => {}, getPhotosAccess: async () => 'full',
  listPhotosInRange: async () => ({ granted: true, photos: h.list }),
  readPhotoFiles: async (raw: { uri: string; name: string; capturedAt: number }[]) => raw.map(p => ({ ...p, file: new File(['x'], p.name) }))
}));
vi.mock('../core/workerPool', () => ({ analysisPool: { init: async () => {}, setGentle: () => {}, setBackground: () => {}, setFocus: () => {}, uiHeld: () => false } }));
vi.mock('./engines', () => ({ enginesReadyForGallery: async () => true }));
vi.mock('./faceIdentity', () => ({ canEmbedFaces: () => true, embedMissingFaces: () => { h.embed(); return new Promise<number>(() => {}); }, autoNameFaces: async () => 0 }));

import { useStore, type PhotoView } from '../state/store';
import { useLx } from './lxStore';
import { readWholeGallery, storedSampleResult, VERDICTS_MAX_MS } from './galleryReader';
import { readPct } from './readFindings';

const view = (uri: string): PhotoView => ({ id: `p${uri}`, mediaUri: uri, fileName: uri, status: 'selected', aiDecided: true, aiScore: 80, faceCount: 1, faces: [], personNames: [], sceneTags: [], aiFactors: [], allEyesOpen: true, bestSmile: 0, sharpness: 80, importedAt: 1 } as unknown as PhotoView);
let verdict: () => Promise<void> = async () => {};
let imported = 0;
let stopAfter = Infinity;

beforeEach(() => {
  localStorage.clear();
  h.embed.mockClear();
  h.list = Array.from({ length: 300 }, (_, i) => ({ uri: `u${i}`, name: `${i}.jpg`, capturedAt: 1e12 - i * 1000 }));
  verdict = async () => {};
  imported = 0; stopAfter = Infinity;
  useLx.setState({ reader: null, sampleResult: null, workMode: false });
  useStore.setState({
    photos: [], progress: null, supervisorImporting: false,
    applyMoments: async () => 0, softenAutoRejects: async () => 0, softenAutoKeeps: async () => 0, promoteAutoPicks: async () => 0,
    runImport: (async (_f: File[], _h: unknown, uris: string[], opts: { onVerdicts?: (p: Promise<void>) => void }) => {
      if (imported >= stopAfter) throw new Error('aplicația s-a închis');
      imported += uris.length;
      useStore.setState(s => ({ photos: [...s.photos, ...uris.map(view)] }));
      opts.onVerdicts?.(verdict());
    }) as never
  } as never);
});

describe('finalul primei priviri', () => {
  it('rezultatul apare fără să aștepte amprentele fețelor, iar bara nu ajunge la 100 și nu dă înapoi', async () => {
    const pcts: number[] = [];
    const off = useLx.subscribe(s => { if (s.reader) pcts.push(readPct(s.reader)); });
    await readWholeGallery(true);
    off();
    expect(h.embed).toHaveBeenCalledTimes(1);
    expect(useLx.getState().sampleResult?.ids).toHaveLength(150);
    expect(useLx.getState().found.ids.size).toBe(150);
    expect(Math.max(...pcts)).toBe(99);
    expect(pcts).toEqual([...pcts].sort((a, b) => a - b));
  }, 20_000);

  it('verdicte care nu mai vin: ecranul nu așteaptă la nesfârșit și nu le dă drept hotărâte', async () => {
    let n = 0;
    verdict = () => (n++ ? new Promise<void>(() => {}) : Promise.resolve());
    const start = Date.now();
    await readWholeGallery(true);
    expect(Date.now() - start).toBeLessThan(VERDICTS_MAX_MS + 4000);
    expect(useLx.getState().sampleResult?.ids).toHaveLength(150);
    expect(useLx.getState().found.ids.size).toBe(8);
  }, 20_000);

  it('aplicația închisă la mijloc: continuă până la 150, nu trece singură la toată galeria', async () => {
    stopAfter = 72;
    await readWholeGallery(true);
    const before = useStore.getState().photos.length;
    expect(before).toBeGreaterThan(50);
    expect(before).toBeLessThan(150);
    stopAfter = Infinity;
    await readWholeGallery();
    expect(useStore.getState().photos).toHaveLength(150);
    expect(storedSampleResult()?.ids).toHaveLength(150);
  }, 20_000);
});
