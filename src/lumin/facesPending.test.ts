import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { facesNotMeasured, lightAnalysis } from '../core/lightAnalysis';
import { displayScore } from '../core/learning/ContextEngine';
import { useStore, type PhotoView } from '../state/store';
import { libraryUnsureIds } from './autoSort';
import { holdUntilLearned } from './trainingGate';
import { pendingFaces } from './resumeFaces';

const view = (id: string, over: Partial<PhotoView> = {}) => ({ id, status: 'selected', aiDecided: true, faceCount: 0, sceneTags: [], personNames: [], importedAt: 1, mediaUri: `content://${id}`, ...over }) as unknown as PhotoView;

describe('pozele cu fețe încă nemăsurate', () => {
  it('prima citire e marcată, iar rândurile vechi se recunosc', () => {
    const light = lightAnalysis('p', { sharpness: 80, exposure: 50 });
    expect(facesNotMeasured(light)).toBe(true);
    expect(facesNotMeasured({ faceCount: 0, sceneTags: [] })).toBe(true);
    expect(facesNotMeasured({ faceCount: 0, sceneTags: [], facesPending: false })).toBe(false);
    expect(facesNotMeasured({ faceCount: 0, sceneTags: ['mountain'] })).toBe(false);
    expect(facesNotMeasured({ faceCount: 2, sceneTags: [] })).toBe(false);
  });

  it('la repornire nu pierd păstrarea: „obiect” se spune doar despre poze analizate', async () => {
    const asked: string[][] = [];
    useStore.setState({
      photos: [view('nemasurata', { facesPending: true }), view('obiect')],
      softenAutoKeeps: async (ids: string[]) => { asked.push(ids); return ids.length; }
    });
    await holdUntilLearned();
    expect(asked).toEqual([['obiect']]);
  });

  it('se reiau păstratele și cele recente întâi, fără documente și fără poze fără fișier', () => {
    expect(pendingFaces([
      view('veche', { facesPending: true, capturedAt: 10 }), view('noua', { facesPending: true, capturedAt: 20 }),
      view('nehotarata', { facesPending: true, status: 'review', capturedAt: 99 }), view('gata'),
      view('act', { facesPending: true, aside: 'document' }), view('web', { facesPending: true, mediaUri: undefined })
    ])).toEqual(['noua', 'veche', 'nehotarata']);
  });
});

describe('hotărârea în lot', () => {
  it('sare peste pozele la care nu s-au căutat încă fețe', () => {
    expect(libraryUnsureIds([view('necitita', { status: 'review', facesPending: true }), view('obiect', { status: 'review' })])).toEqual(['obiect']);
  });
});

describe('nota arătată', () => {
  it('ține ordinea și nu mai e 100 la aproape orice poză bună', () => {
    const at = (z: number) => displayScore(1 / (1 + Math.exp(-z)), z);
    const row = [-2, 0, 1, 1.7, 2, 3, 5, 8].map(at);
    expect([...row].sort((a, b) => a - b)).toEqual(row);
    expect(at(0)).toBe(50);
    expect(at(3)).toBeLessThan(at(6));
    expect(at(50)).toBeLessThanOrEqual(99);
  });
});
