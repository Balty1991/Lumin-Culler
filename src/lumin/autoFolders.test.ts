import { describe, it, expect } from 'vitest';
import { autoFolders } from './autoFolders';
import type { PhotoView } from '../state/store';

/**
 * Dosarele automate din „Puse deoparte”. Pragul de afișare e separat de
 * clasificare: „Acte” apare de la primul act (actele sunt rare și sensibile),
 * celelalte dosare de la două elemente, ca înainte.
 */
const p = (partial: Partial<PhotoView>): PhotoView =>
  ({ fileName: 'IMG.jpg', importedAt: 0, personNames: [], faceCount: 0, ...partial } as PhotoView);

// Cazurile reale din testele existente (textSearch.test.ts): un act și un bon.
const act = p({ id: 'ci', aside: 'document', ocrText: 'CARTE DE IDENTITATE Seria RX Nume Popescu' });
const bon = p({ id: 'bon', aside: 'document', ocrText: 'TOTAL 23 LEI', capturedAt: Date.UTC(2026, 3, 2) });

describe('autoFolders — dosarul „Acte” de la primul act', () => {
  it('un singur act detectat → dosarul „Acte” e în lista de afișat', () => {
    const out = autoFolders([act]);
    expect(out).toEqual([{ id: 'auto:ids', key: 'ids', ids: ['ci'] }]);
  });

  it('zero acte → dosarul „Acte” lipsește', () => {
    const out = autoFolders([bon, { ...bon, id: 'bon2' }]);
    expect(out.some(f => f.key === 'ids')).toBe(false);
  });

  it('clasificarea nu s-a lărgit: un document-bon nu devine act, nici cu un act alături', () => {
    const out = autoFolders([act, bon]);
    expect(out.find(f => f.key === 'ids')?.ids).toEqual(['ci']);
  });

  it('clasificarea nu s-a lărgit: text de act într-o captură de ecran nu intră în „Acte”', () => {
    const shot = p({ id: 's1', aside: 'screenshot', ocrText: 'Poza buletinului meu' });
    const out = autoFolders([shot]);
    expect(out.some(f => f.key === 'ids')).toBe(false);
  });

  it('pragul celorlalte dosare rămâne 2: un singur bon nu face dosar, două da', () => {
    expect(autoFolders([bon]).some(f => f.key === 'receipts')).toBe(false);
    const out = autoFolders([bon, { ...bon, id: 'bon2' }]);
    expect(out.find(f => f.key === 'receipts')?.ids).toEqual(['bon', 'bon2']);
  });
});
