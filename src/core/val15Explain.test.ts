// Muse val 15, partea A: explicațiile nu spun ce semnalele nu țin.
import { describe, expect, it } from 'vitest';
import { asideOf } from './singletonVerdict';
import { contentNotesOf, type NoteInput } from './contentNotes';
import { reasonsFor } from '../lumin/reasons';

describe('P1-1: text mult nu face singur un act', () => {
  const base = { fileName: 'IMG_1.jpg', faceCount: 0 };
  it('meme / ecran / joc, cu hârtia măsurată mică: nu e „document”', () => {
    expect(asideOf({ ...base, width: 1080, height: 1080, textCoverage: 0.35, paperScore: 0.2 })).toBeUndefined();
    expect(asideOf({ ...base, width: 1920, height: 1080, textCoverage: 0.5, paperScore: 0.1 })).toBe('screenshot');
  });
  it('acte adevărate rămân acte; fără măsurătoare de hârtie, regula veche', () => {
    expect(asideOf({ ...base, textCoverage: 0.5, paperScore: 0.8 })).toBe('document');
    expect(asideOf({ ...base, width: 1000, height: 1300, textCoverage: 0.5, paperScore: 0.2, sceneTags: ['paper'] })).toBe('document');
    expect(asideOf({ ...base, textCoverage: 0.5 })).toBe('document');
  });
});

describe('P1-5: bebelușul care doarme nu „nu privește spre aparat”', () => {
  const face = (o: Record<string, unknown>) => ({ box: [0.3, 0.3, 0.3, 0.3], personId: null, eyeContact: 0, ...o });
  it('ochi închiși (doarme): fără lookingAway', () => {
    const a = { faceCount: 1, bestSmile: 0, faces: [face({ isBlinking: true, eyesOpen: { left: 0.05, right: 0.05 } })] } as unknown as NoteInput;
    expect(contentNotesOf(a)).not.toContain('lookingAway');
  });
  it('adult treaz care privește în altă parte: lookingAway rămâne', () => {
    const a = { faceCount: 1, bestSmile: 0.3, faces: [face({ eyeContact: 0.2, eyesOpen: { left: 0.9, right: 0.9 } })] } as unknown as NoteInput;
    expect(contentNotesOf(a)).toContain('lookingAway');
  });
});

describe('P1-3: „clară” nu stă lângă „prea întunecată”', () => {
  const p = { faceCount: 0, allEyesOpen: true, bestSmile: 0 };
  it('întunecată, claritate brută 55: fără motivul „clară”', () => {
    const keys = reasonsFor({ ...p, sharpness: 55, exposure: 22 }).map(r => r.key);
    expect(keys).toContain('lx.reason.dark');
    expect(keys).not.toContain('lx.reason.sharp');
  });
});

describe('fetița cu pisica (raportat de Alin): fără „niciun zâmbet” la un zâmbet blând', async () => {
  const { explainWhy } = await import('../lumin/whyText');
  const { t } = await import('../i18n');
  const tr = (k: string, p?: Record<string, string | number>) => t('ro', k, p);
  const base = {
    sharpness: 70, exposure: 50, faceCount: 1, allEyesOpen: true, status: 'review', aiScore: 45, aiDecided: true,
    personNames: [], sceneTags: ['child', 'cat'], aiFactors: []
  };
  it('zâmbet blând (0,4) + pisică, scor 45: înclină spre păstrare și spune ce vede', () => {
    const r = explainWhy({ ...base, bestSmile: 0.4, joy: 0.5, contentNotes: [] } as never, { loved: [] } as never, tr);
    expect(r.sentence).not.toMatch(/niciun zâmbet|nicio privire/);
    expect(r.sentence).toMatch(/^Cred că ai păstra-o/);
    expect(r.sentence).toContain('zâmbește');
    expect(r.sentence).toContain('animalul');
  });
  it('fără zâmbet și privire măsurate, spune asta; altfel nu', () => {
    const r = explainWhy({ ...base, bestSmile: 0.05, sceneTags: ['child'], contentNotes: ['noSmile', 'lookingAway'] } as never, { loved: [] } as never, tr);
    expect(r.sentence).toMatch(/^Cred că n-ai păstra-o: nu zâmbește și nu privește spre aparat/);
    const r2 = explainWhy({ ...base, bestSmile: 0.2, sceneTags: ['child'], contentNotes: [] } as never, { loved: [] } as never, tr);
    expect(r2.sentence).not.toMatch(/niciun zâmbet|nicio privire/);
  });
});
