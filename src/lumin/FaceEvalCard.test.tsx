// Cardul de evaluare a fețelor citește din baza reală (Dexie), deci testul
// rulează pe fake-indexeddb, ca backupService.test.ts. Cheile lx.faceEval.*
// au intrat în dicționare la integrarea valului 4 — testul caută textele
// reale randate, cu cifrele fixture-ului. Corectitudinea cifrelor în adânc
// e acoperită în core/faceEval.test.ts.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { db, type AnalysisRecord, type FaceInsight } from '../core/db';
import { FaceEvalCard } from './FaceEvalCard';

function face(overrides: Partial<FaceInsight>): FaceInsight {
  return {
    box: [0.1, 0.1, 0.2, 0.2], faceScore: 1, smile: 0,
    eyesOpen: { left: 1, right: 1 }, isBlinking: false,
    personId: null, personName: null, similarity: 0,
    ...overrides
  };
}

function analysis(photoId: string, faces: FaceInsight[]): AnalysisRecord {
  return {
    photoId, faces,
    faceCount: faces.length,
    knownFaceCount: faces.filter(f => f.personId).length,
    strangerCount: faces.filter(f => !f.personId).length,
    bestSmile: 0, allEyesOpen: true, sharpness: 1, exposure: 1,
    sceneType: 'portrait', aiScore: 0, analyzedAt: 1
  };
}

describe('FaceEvalCard', () => {
  beforeEach(async () => {
    await db.analyses.clear();
    await db.persons.clear();
  });
  afterEach(async () => {
    await db.analyses.clear();
    await db.persons.clear();
  });

  it('arată liniile pe persoană, totalul și intervalul, când sunt destule dovezi', async () => {
    await db.persons.put({ id: 'a1', name: 'Ada', embeddings: [], updatedAt: 1 });
    const named = Array.from({ length: 9 }, (_, i) =>
      analysis(`n${i}`, [face({ personId: 'a1', personName: 'Ada', similarity: 0.62 })]));
    const corrected = Array.from({ length: 3 }, (_, i) =>
      analysis(`c${i}`, [face({ personId: null, similarity: 0.62, notPersonIds: ['a1'] })]));
    await db.analyses.bulkPut([...named, ...corrected]);

    render(<FaceEvalCard />);

    expect(await screen.findByText('Recunoașterea fețelor')).toBeTruthy();
    expect(await screen.findByText('Ada — numiri automate: 9, corectate de tine: 3 (25% greșite)')).toBeTruthy();
    expect(screen.getByText('Total — numiri automate: 9, corectate: 3 (25% greșite)')).toBeTruthy();
    // Doar intervalul 0,50–0,70 are date, deci o singură linie de interval
    expect(screen.getAllByText(/Similaritate .* — numiri:/)).toHaveLength(1);
    expect(screen.getByText('Similaritate 0,50–0,70 — numiri: 9, corectate: 3 (25% greșite)')).toBeTruthy();
    expect(screen.queryByText(/Prea puține corecturi/)).toBeNull();
  });

  it('spune cinstit că nu sunt date destule, pe o bază goală', async () => {
    render(<FaceEvalCard />);
    expect(await screen.findByText(/Prea puține corecturi până acum/)).toBeTruthy();
    expect(screen.queryByText(/numiri automate:/)).toBeNull();
    expect(screen.queryByText(/Total — numiri automate:/)).toBeNull();
  });
});
