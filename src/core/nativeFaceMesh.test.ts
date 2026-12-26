import { beforeEach, describe, expect, it, vi } from 'vitest';

const plugin = vi.hoisted(() => ({ analyzeFaceMesh: vi.fn(), findFaces: vi.fn() }));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => plugin, Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true } }));
import { facesMayBeMissing, findAllFaces, mergeFaceMesh, type NativeFaceMeshInsight, type NativeFaceMeshResult } from './nativeFaceMesh';

const face = (left: number, top: number, width: number): NativeFaceMeshInsight =>
  ({ boundingBox: { left, top, width, height: width } }) as NativeFaceMeshInsight;
const res = (w: number, ...faces: NativeFaceMeshInsight[]): NativeFaceMeshResult => ({ faces, imageWidth: w, imageHeight: w });

describe('fețele nevăzute de căutarea pe poza întreagă', () => {
  it('adaugă doar fețele noi, în pixelii primei căutări', () => {
    const out = mergeFaceMesh(res(1000, face(100, 100, 150)), res(2000, face(210, 205, 290), face(1000, 1000, 200)));
    expect(out.faces).toHaveLength(2);
    expect(out.faces[1].boundingBox).toEqual({ left: 500, top: 500, width: 100, height: 100 });
  });
  it('fără nicio față la început, ia tot ce au găsit bucățile', () => {
    expect(mergeFaceMesh(res(1000), res(2000, face(10, 10, 50))).imageWidth).toBe(2000);
  });
  it('caută mai departe doar lângă fețe mici', () => {
    expect(facesMayBeMissing(res(1000, face(0, 0, 170)))).toBe(true);
    expect(facesMayBeMissing(res(1000, face(0, 0, 170), face(300, 0, 450)))).toBe(false);
    expect(facesMayBeMissing(res(1000))).toBe(false);
  });
});

describe('„Trimite protejat”: căutarea cu prioritate', () => {
  beforeEach(() => { plugin.analyzeFaceMesh.mockReset(); plugin.findFaces.mockReset(); });

  it('poza întreagă și 2×2 într-un singur apel, cu adresa pozei; 3×3 vine după, fără să țină butonul', async () => {
    const order: string[] = [];
    plugin.findFaces.mockImplementation(async (o: { grid: number }) => { order.push(`grid${o.grid}`); return o.grid === 2 ? res(1000, face(100, 100, 100)) : res(1000, face(700, 700, 50)); });
    const out = await findAllFaces({ uri: 'content://x' }, l => order.push(`gata ${l.length}`));
    expect(out).toEqual([[0.1, 0.1, 0.1, 0.1], [0.7, 0.7, 0.05, 0.05]]);
    expect(order).toEqual(['grid2', 'gata 1', 'grid3']);
    expect(plugin.findFaces.mock.calls[0][0]).toEqual({ imageUri: 'content://x', whole: true, grid: 2, last: false, sharp: true });
    expect(plugin.analyzeFaceMesh).not.toHaveBeenCalled();
  });
  it('ce a căutat deja analiza nu se mai caută', async () => {
    plugin.findFaces.mockResolvedValue(res(1000));
    await findAllFaces({ uri: 'content://x' }, undefined, 2);
    expect(plugin.findFaces.mock.calls.map(c => [c[0].grid, !!c[0].sharp, c[0].last])).toEqual([[0, true, false], [3, false, true]]);
    await findAllFaces({ uri: 'content://x' }, undefined, 3);
    // Fețele din profil se caută mereu, oricât a căutat analiza.
    expect(plugin.findFaces).toHaveBeenCalledTimes(3);
    expect(plugin.findFaces.mock.calls[2][0]).toMatchObject({ sharp: true, last: true, whole: false });
  });
  it('o parte care pică nu aruncă fețele deja găsite; dacă pică tot, nu spune „gata”', async () => {
    plugin.findFaces.mockRejectedValue(new Error('metodă lipsă'));
    plugin.analyzeFaceMesh.mockResolvedValueOnce(res(1000, face(100, 100, 100))).mockRejectedValue(new Error('memorie'));
    const first = vi.fn();
    expect(await findAllFaces({ uri: 'content://x' }, first)).toEqual([[0.1, 0.1, 0.1, 0.1]]);
    expect(first).toHaveBeenCalledTimes(1);
    plugin.analyzeFaceMesh.mockReset().mockRejectedValue(new Error('memorie'));
    first.mockClear();
    await expect(findAllFaces({ uri: 'content://x' }, first)).rejects.toThrow();
    expect(first).not.toHaveBeenCalled();
  });
});
