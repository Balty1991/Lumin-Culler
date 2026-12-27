// Amprentele, pe baza reală, cu un plugin de probă: ce se întâmplă cât se citește o față.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ calls: [] as string[], during: null as null | (() => Promise<void>), norm: 11 }));
vi.mock('@capacitor/core', async orig => {
  const real = await orig<typeof import('@capacitor/core')>();
  return {
    ...real,
    Capacitor: { ...real.Capacitor, isNativePlatform: () => true, isPluginAvailable: (n: string) => n === 'FaceEmbed' },
    registerPlugin: (name: string, ...rest: []) => name !== 'FaceEmbed' ? real.registerPlugin(name, ...rest) : {
      embedFaces: async ({ uri, boxes }: { uri: string; boxes: number[][] }) => {
        h.calls.push(uri);
        await h.during?.();
        return { embeddings: boxes.map(() => [1, 0]), aligned: boxes.map(() => true), quality: boxes.map(() => ({ px: 200, turn: 0, sharp: 90, norm: h.norm })) };
      }
    }
  };
});
import { db, type AnalysisRecord, type PhotoRecord } from '../core/db';
import { embedMissingFaces, hurryFaces, readSfaceFaces } from './faceIdentity';

const box = [.2, .2, .2, .2];
const put = async (faces: Record<string, unknown>[]) => {
  await db.photos.put({ id: 'p', fileName: 'p', importedAt: 1, mediaUri: 'content://p' } as unknown as PhotoRecord);
  await db.analyses.put({ photoId: 'p', faces, knownFaceCount: 0, strangerCount: faces.length } as unknown as AnalysisRecord);
};
const face = async () => (await db.analyses.get('p'))!.faces[0] as unknown as Record<string, unknown>;

describe('amprentele fețelor', () => {
  beforeEach(async () => { h.calls = []; h.during = null; h.norm = 11; await Promise.all([db.photos.clear(), db.analyses.clear(), db.persons.clear()]); hurryFaces(); });
  it('un nume pus chiar cât se citea fața nu se pierde', async () => {
    await put([{ box, personId: null }]);
    h.during = async () => { const a = (await db.analyses.get('p'))!; await db.analyses.put({ ...a, faces: [{ ...a.faces[0], personId: 'm', personName: 'Mia' }] }); };
    expect(await embedMissingFaces()).toBe(1);
    expect(await face()).toMatchObject({ personName: 'Mia', embedding: [1, 0], embeddingModel: 'sface2' });
  });
  it('fețele fără nume din 4.0.1 se mai citesc o dată, cele numite nu', async () => {
    const old = { box, embedding: [0, 1], embeddingModel: 'sface2', aligned: true, quality: { px: 200, turn: 0, sharp: 90 } };
    await put([{ ...old, personId: 'm', personName: 'Mia' }]);
    await embedMissingFaces();
    expect(h.calls).toHaveLength(0);
    h.norm = 7.4; // pisica din meme
    await put([{ ...old, box: [.6, .6, .2, .2], personId: null }]);
    await embedMissingFaces(); await embedMissingFaces();
    expect(h.calls).toHaveLength(1);
    expect((await readSfaceFaces()).unnamed).toHaveLength(0);
  });
  it('fețele găsite cât se lucra se iau la rând, fără să deschidă omul Oamenii', async () => {
    await put([{ box, personId: null }]);
    let asked: Promise<number> | undefined;
    h.during = async () => {
      h.during = null;
      await db.photos.put({ id: 'q', fileName: 'q', importedAt: 1, mediaUri: 'content://q' } as unknown as PhotoRecord);
      await db.analyses.put({ photoId: 'q', faces: [{ box, personId: null }], knownFaceCount: 0, strangerCount: 1 } as unknown as AnalysisRecord);
      asked = embedMissingFaces();
    };
    expect(await embedMissingFaces()).toBe(2);
    expect(await asked).toBe(2);
    expect(h.calls).toEqual(['content://p', 'content://q']);
  });
});
