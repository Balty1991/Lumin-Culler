import { describe, expect, it } from 'vitest';
import { facesMayBeMissing, mergeFaceMesh, type NativeFaceMeshInsight, type NativeFaceMeshResult } from './nativeFaceMesh';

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
