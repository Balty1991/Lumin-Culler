import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ photosAccess: vi.fn(async () => ({ access: 'full' })), photosInRange: vi.fn() }));
vi.mock('@capacitor/core', () => ({
  registerPlugin: () => native,
  Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true, convertFileSrc: (u: string) => u }
}));

import { isLazyFile, wholeFile } from './lazyFile';
import { LAZY_HEAD_BYTES, readPhotoFiles } from './nativeMediaLibrary';
import { createQuickScanAccumulator, quickDuplicateScan } from './quickDuplicateScan';
import { hashBatchSuspects } from './importHashBackfill';

const bytes = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + seed) & 255);
const disk = new Map<string, Uint8Array>();
let honest = true;
let calls: { uri: string; range?: string }[] = [];
const item = (uri: string, size = disk.get(uri)!.length, name = `${uri}.jpg`) => ({ uri, name, capturedAt: 1000, size, mime: 'image/jpeg' });

beforeEach(() => {
  disk.clear(); calls = []; honest = true;
  vi.stubGlobal('fetch', vi.fn(async (uri: string, init?: { headers?: { Range?: string } }) => {
    const range = init?.headers?.Range;
    calls.push({ uri, range });
    const all = disk.get(uri);
    if (!all) throw new Error('lipsă');
    const cut = range && honest ? all.slice(0, Number(range.split('-')[1]) + 1) : all;
    return { status: range ? 206 : 200, blob: async () => new Blob([cut as BlobPart], { type: 'image/jpeg' }) };
  }));
});
afterEach(() => vi.unstubAllGlobals());

const BIG = LAZY_HEAD_BYTES * 3;

describe('fișierul leneș al citirii galeriei', () => {
  it('aduce doar începutul, dar are mărimea, numele și data adevărate', async () => {
    disk.set('a', bytes(BIG, 1));
    const [{ file }] = await readPhotoFiles([item('a')], { lazy: true });
    expect(isLazyFile(file)).toBe(true);
    expect([file.size, file.name, file.lastModified, file.type]).toEqual([BIG, 'a.jpg', 1000, 'image/jpeg']);
    expect(new Uint8Array(await file.slice(0, LAZY_HEAD_BYTES).arrayBuffer())).toEqual(bytes(LAZY_HEAD_BYTES, 1));
    expect(calls).toEqual([{ uri: 'a', range: `bytes=0-${LAZY_HEAD_BYTES - 1}` }]);
  });

  it('la cerere, exact aceiași octeți ca fișierul întreg', async () => {
    disk.set('a', bytes(BIG, 1));
    const [{ file }] = await readPhotoFiles([item('a')], { lazy: true });
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(bytes(BIG, 1));
    const tail = file.slice(BIG - 100, BIG);
    expect(tail.size).toBe(100);
    expect(new Uint8Array(await tail.arrayBuffer())).toEqual(bytes(BIG, 1).slice(BIG - 100));
    const whole = await wholeFile(file);
    expect([isLazyFile(whole), whole.size, whole.name]).toEqual([false, BIG, 'a.jpg']);
  });

  it('un WebView care nu știe „Range”, o mărime veche, un APK vechi: citirea întreagă, ca până acum', async () => {
    disk.set('a', bytes(BIG, 1));
    honest = false;
    const [one] = await readPhotoFiles([item('a')], { lazy: true });
    expect([isLazyFile(one.file), one.file.size]).toEqual([false, BIG]);
    // MediaStore ține minte altă mărime decât fișierul.
    const [stale] = await readPhotoFiles([item('a', BIG + 5)], { lazy: true });
    expect([isLazyFile(stale.file), stale.file.size]).toEqual([false, BIG]);
    honest = true;
    const [old] = await readPhotoFiles([{ uri: 'a', name: 'a.jpg', capturedAt: 1000 }], { lazy: true });
    expect([isLazyFile(old.file), old.file.size]).toEqual([false, BIG]);
  });

  it('RAW, fișierele mici și celelalte drumuri citesc întreg', async () => {
    disk.set('r', bytes(BIG, 1)); disk.set('s', bytes(500, 2));
    const lazy = await readPhotoFiles([item('r', BIG, 'r.dng'), item('s')], { lazy: true });
    expect(lazy.map(p => isLazyFile(p.file))).toEqual([false, false]);
    expect(isLazyFile((await readPhotoFiles([item('r')]))[0].file)).toBe(false);
  });

  it('dublurile și amprenta întreagă ies la fel ca din fișiere întregi, iar cine e singur la mărimea lui nu se citește', async () => {
    disk.set('a', bytes(BIG, 1)); disk.set('b', bytes(BIG, 1)); disk.set('c', bytes(BIG, 9)); disk.set('d', bytes(BIG + 1, 1));
    const items = ['a', 'b', 'c', 'd'].map(u => item(u));
    const lazy = (await readPhotoFiles(items, { lazy: true })).map(p => p.file);
    const full = (await readPhotoFiles(items)).map(p => p.file);
    const scan = async (files: File[]) => { const acc = createQuickScanAccumulator(); await acc.add(files.slice(0, 1)); return acc.add(files.slice(1)); };
    calls = [];
    const got = await scan(lazy);
    expect(got).toEqual({ duplicates: 1, wastedBytes: BIG, groups: 1 });
    expect(got).toEqual(await scan(full));
    expect(calls.some(c => c.uri === 'd')).toBe(false);
    const pad = Array.from({ length: 10 }, (_, i) => new File([bytes(50 + i, i) as BlobPart], `p${i}`));
    expect(await quickDuplicateScan([...lazy, ...pad])).toEqual(await quickDuplicateScan([...full, ...pad]));
    const sha = (files: File[]) => hashBatchSuspects(files.map((file, i) => ({ id: String(i), file })));
    expect(await sha(lazy)).toEqual(await sha(full));
  });
});
