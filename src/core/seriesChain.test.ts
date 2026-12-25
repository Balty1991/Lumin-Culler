import { describe, expect, it } from 'vitest';
import fixture from './seriesChain.fixture.json';
import { HashCompareService, timeProvesNothing, type HashInput } from '../workers/hashCompare.worker';
import { splitSeries } from './seriesSplit';

/**
 * Seriile la o petrecere: scene diferite, cu aceiași oameni, la zeci de secunde una de alta. Amprentele sunt ale
 * unor poze adevărate; vectorii CLIP sunt simulați (aceeași scenă 0,84–0,96, scene diferite în aceeași familie
 * pe la 0,62), fiindcă modelul rulează doar pe telefon.
 */
const rows = (fixture as unknown as { rows: [string, string, string[], string, string][] }).rows
  .map(([id, hex, pal, scene, people]) => ({ id, hash: [...hex].map(c => parseInt(c, 16).toString(2).padStart(4, '0')).join(''), pal, scene, people }));
let seed = 11;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.28318 * rnd());
const unit = () => { const v = Array.from({ length: 256 }, gauss), l = Math.hypot(...v); return v.map(x => x / l); };
const mix = (parts: [number[], number][]) => { const v = parts[0][0].map((_, i) => parts.reduce((a, [u, w]) => a + u[i] * Math.sqrt(w), 0)), l = Math.hypot(...v); return v.map(x => x / l); };

async function measure(gapIn: number, gapOut: number) {
  seed = 11;
  const all = unit(), known = new Map<string, number[]>();
  const of = (k: string) => { if (!known.has(k)) known.set(k, unit()); return known.get(k)!; };
  let t = 1.7e12, last = '';
  const list = rows.map(o => {
    t += (o.scene === last ? gapIn : gapOut) * 1000 + 1; last = o.scene;
    const inner = .84 + rnd() * .12;
    const faces = [...o.people].map(p => mix([[of('om' + p), .75], [unit(), .25]]));
    return { ...o, clip: mix([[all, .62], [of(o.scene), inner - .62], [unit(), 1 - inner]]), input: { id: o.id, hash: o.hash, score: 70, capturedAt: t, capturedAtExact: true, dominantColors: o.pal, faceCount: faces.length, faceEmbeddings: faces, sharpness: 80, exposure: 50 } as HashInput };
  });
  const by = new Map(list.map(r => [r.id, r]));
  const score = (parts: string[][]) => {
    let good = 0, bad = 0, all2 = 0;
    for (const p of parts) for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (by.get(p[i])!.scene === by.get(p[j])!.scene) good++; else bad++;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (list[i].scene === list[j].scene) all2++;
    return { precision: good / Math.max(1, good + bad), recall: good / all2, biggest: Math.max(0, ...parts.map(p => p.length)) };
  };
  const groups = (await new HashCompareService().groupPhotos(list.map(r => r.input))).groups.map(g => g.memberIds);
  return { first: score(groups), afterClip: score(groups.flatMap(g => splitSeries(g.map(id => ({ id, hash: by.get(id)!.hash, clip: by.get(id)!.clip }))) ?? [g]).filter(p => p.length > 1)) };
}

describe('seriile nu se înlănțuie peste scene', () => {
  it('rafale la distanță: doar cadre din aceeași scenă', async () => {
    const m = await measure(4, 1800);
    expect(m.first.precision).toBe(1);
    expect(m.first.recall).toBeGreaterThan(.7);
  });
  it('scene la 10 și 40 s: fără serii uriașe, iar după CLIP nicio pereche străină', async () => {
    for (const gap of [10, 40]) {
      const m = await measure(4, gap);
      expect(m.first.biggest, `${gap} s`).toBeLessThanOrEqual(20);
      expect(m.first.precision, `${gap} s`).toBeGreaterThan(.35);
      expect(m.afterClip.precision).toBe(1);
    }
  });
});

describe('ora care nu dovedește nimic', () => {
  const alone = rows.filter(r => !r.id.includes('~') && !/^C30/.test(r.id));
  const at = (exact: boolean | undefined, faces: boolean) => alone.map(o => ({ id: o.id, hash: o.hash, score: 70, capturedAt: 1.7e12, capturedAtExact: exact, dominantColors: o.pal, sharpness: 80, exposure: 50,
    faceCount: o.people.length, faceEmbeddings: faces ? [...o.people].map(c => Array.from({ length: 30 }, (_, i) => (i === c.charCodeAt(0) - 65 ? 1 : .01))) : [] }) as HashInput);
  it('41 de poze diferite copiate în aceeași clipă: nicio serie (erau 8, cu patinoarul lângă tort)', async () => {
    for (const exact of [true, false, undefined]) for (const faces of [true, false]) {
      expect((await new HashCompareService().groupPhotos(at(exact, faces))).groups, `${exact} ${faces}`).toEqual([]);
    }
  });
  it('o rafală adevărată din același minut rămâne serie', async () => {
    const burst = rows.filter(r => r.scene === 'B14').map((r, i) => ({ id: r.id, hash: r.hash, score: 70, capturedAt: 1.7e12 + i * 900, capturedAtExact: true, faceCount: 0, sharpness: 80, exposure: 50 }) as HashInput);
    expect(timeProvesNothing(burst).size).toBe(0);
    expect((await new HashCompareService().groupPhotos(burst)).groups[0]?.memberIds.length).toBeGreaterThanOrEqual(3);
  });
});
