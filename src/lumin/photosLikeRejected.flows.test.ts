/**
 * lumin/photosLikeRejected.flows.test.ts (val 4, agent G3)
 * „Nu e X" pe o poză întreagă: pozele numite de APLICAȚIE care seamănă cu cea
 * respinsă pleacă odată cu ea (photosLikeRejected).
 *
 * Funcția asta nu avea niciun test — doar o santinelă în regressionGuards
 * care verifică faptul că PersonPage o APELEAZĂ, nu și ce întoarce. Funcția
 * pură din spate (alsoRejected) e testată în faceIdentity.test.ts; ce lipsea
 * e colectarea din baza de date: care fețe devin „respinse", care „candidați"
 * (doar cele puse de aplicație) și care „repere" (cele numite de om nu pleacă
 * niciodată pe drumul ăsta). Tiparul de mock e cel din faceIdentity.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  analyses: [] as { photoId: string; faces: Record<string, unknown>[] }[],
  persons: [] as { id: string; name: string }[]
}));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => ({}), Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.mock('../core/db', () => ({
  db: {
    analyses: {
      each: async (cb: (a: { photoId: string; faces: Record<string, unknown>[] }) => void) => { for (const a of h.analyses) cb(a); }
    }
  }
}));
// Ajutoarele de citire în pagini (core/photoVectors.ts) peste aceeași bază simulată.
vi.mock('../core/photoVectors', () => ({
  eachAnalysis: async (cb: (a: { photoId: string; faces: Record<string, unknown>[] }) => void) => { for (const a of h.analyses) cb(a); },
  filterAnalyses: async (pred: (a: { photoId: string; faces: Record<string, unknown>[] }) => boolean) => h.analyses.filter(pred)
}));
vi.mock('../state/store', () => ({ useStore: { getState: () => ({ persons: h.persons, photos: [] }) } }));

import { photosLikeRejected } from './faceIdentity';

const M = 'sface2'; // embeddingModel: fără el, fețele nu intră deloc în calcul
const face = (over: Record<string, unknown>) => ({
  box: [0, 0, 0.2, 0.2], personId: 'ami', personName: 'Ami', embeddingModel: M, ...over
});

beforeEach(() => {
  h.persons = [{ id: 'ami', name: 'Ami' }];
  h.analyses = [
    // Reperul: fața numită de OM — rămâne, orice ar fi.
    { photoId: 'reper', faces: [face({ embedding: [1, 0, 0] })] },
    // Poza respinsă de om prin „Nu e Ami": fața ei devine măsura „celălalt copil".
    { photoId: 'respinsa', faces: [face({ embedding: [0, 1, 0], autoNamed: true })] },
    // Candidat care seamănă clar cu respinsa, nu cu reperul → pleacă și el.
    { photoId: 'asemanatoare', faces: [face({ embedding: [0.05, 0.98, 0], autoNamed: true })] },
    // Candidat care seamănă cu reperul (Ami adevărată) → rămâne.
    { photoId: 'adevarata', faces: [face({ embedding: [0.99, 0.05, 0], similarity: 0.9 })] },
    // Candidat între cei doi, fără câștigător clar → rămâne (prudență).
    { photoId: 'nehotarata', faces: [face({ embedding: [0.7, 0.7, 0], autoNamed: true })] }
  ];
});

describe('photosLikeRejected', () => {
  it('scoate doar pozele puse de aplicație care seamănă cu cea respinsă', async () => {
    await expect(photosLikeRejected('Ami', ['respinsa'])).resolves.toEqual(['asemanatoare']);
  });

  it('fără poze respinse nu scoate nimic', async () => {
    await expect(photosLikeRejected('Ami', [])).resolves.toEqual([]);
  });

  it('o persoană inexistentă nu scoate nimic', async () => {
    await expect(photosLikeRejected('Necunoscut', ['respinsa'])).resolves.toEqual([]);
  });

  it('fețele fără amprenta modelului curent nu intră în calcul', async () => {
    h.analyses.push({ photoId: 'model-vechi', faces: [face({ embedding: [0.05, 0.98, 0], autoNamed: true, embeddingModel: 'sface' })] });
    await expect(photosLikeRejected('Ami', ['respinsa'])).resolves.toEqual(['asemanatoare']);
  });

  it('un reper numit de om care seamănă cu respinsa protejează candidatul: numele omului câștigă', async () => {
    // Dacă omul a numit „Ami" o față aproape identică cu cea respinsă, fețele
    // puse de aplicație care seamănă cu AMÂNDOUĂ nu mai au un câștigător clar —
    // funcția nu le scoate (reperul numit de om definește persoana).
    h.analyses.push({ photoId: 'numita-de-om', faces: [face({ embedding: [0.02, 0.99, 0] })] });
    await expect(photosLikeRejected('Ami', ['respinsa'])).resolves.toEqual([]);
  });
});
