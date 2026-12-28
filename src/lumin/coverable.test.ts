import { describe, expect, it } from 'vitest';
import { coverable, offScreen, showable } from './coverable';

describe('coverable', () => {
  it('o poză obișnuită poate fi copertă', () => {
    expect(coverable({ fileName: 'IMG_20261112_181200.jpg', sceneTags: ['child'] })).toBe(true);
  });
  it('capturile, documentele și pozele cu mult text nu', () => {
    expect(coverable({ fileName: 'Screenshot_20250301-101010_Lumin.jpg' })).toBe(false);
    expect(coverable({ fileName: 'DCIM/Screenshots/Screenshot_1.png' })).toBe(false);
    expect(coverable({ fileName: 'x.jpg', sceneTags: ['screenshot'] })).toBe(false);
    expect(coverable({ fileName: 'x.jpg', textCoverage: 0.2 })).toBe(false);
    expect(coverable({ fileName: 'x.jpg', aside: 'document' })).toBe(false);
  });
});

describe('showable: ce poate sta pe tot ecranul la prima citire', () => {
  const p = { fileName: 'IMG_1.jpg', status: 'review', faceCount: 0, cameraMake: 'Xiaomi' };
  it('jocul cu păcănele primit pe chat și monitorul de la serviciu: niciodată', () => {
    expect(showable({ ...p, fileName: '1766.jpg', cameraMake: undefined, sceneTags: ['Plant', 'Flower'] })).toBe(false);
    expect(showable({ ...p, sceneTags: ['Games', 'Snow'] })).toBe(false);
    expect(showable({ ...p, faceCount: 1, sceneTags: ['Computer', 'Room'] })).toBe(false);
  });
  it('încă neclasată: nu se arată', () => {
    expect(showable({ ...p, facesPending: true, faceCount: 2 })).toBe(false);
    expect(showable(p)).toBe(false);
    expect(offScreen({ ...p, facesPending: true })).toBe(false);
  });
  it('oamenii și locurile fotografiate, da; cadrul negru, nu', () => {
    expect(showable({ ...p, faceCount: 2 })).toBe(true);
    expect(showable({ ...p, sceneTags: ['Mountain'] })).toBe(true);
    expect(showable({ ...p, faceCount: 1, exposure: 4 })).toBe(false);
  });
  it('câinele fotografiat de om, da; cel primit pe chat, nu', () => {
    expect(showable({ ...p, sceneTags: ['Dog'] })).toBe(true);
    expect(showable({ ...p, cameraMake: undefined, sceneTags: ['Dog'] })).toBe(false);
  });
});

describe('ownPhoto', () => {
  it('o poză mișcată nu e copertă, dar oamenii din ea rămân ai omului', async () => {
    const { ownPhoto } = await import('./coverable');
    const { steady } = await import('./beauty');
    const moved = { fileName: 'IMG_1.jpg', faceCount: 2, sharpness: 5, faceEdge: 0.05, faceEdgeFine: 0.05, frameEdge: 0.05 };
    expect(ownPhoto(moved)).toBe(true);
    expect(coverable(moved)).toBe(steady({ aiScore: 0, ...moved }));
    expect(ownPhoto({ ...moved, aside: 'screenshot' })).toBe(false);
  });
});
